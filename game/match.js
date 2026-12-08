// Jam, skor, kickoff, bola keluar, dan akhir pertandingan PENDAR.
import { createSeededRandom } from './scenes.js';

export const STEP = 1 / 60;
export const PITCH = {
  x: 104, y: 168, w: 1072, h: 424, right: 1176, bottom: 592,
  cx: 640, cy: 380, goalTop: 326, goalBottom: 434, boxDepth: 142,
  boxHalf: 118, centerR: 57, goalDepth: 30, crossbar: 64,
};
export const MATCH_SECONDS = 90;
export const GOLDEN_SECONDS = 20;
export const CELEBRATE_SECONDS = 1.5;
export const RESTART_SECONDS = 0.7;

const FORM_BARA = [
  [140, 380], [310, 380], [470, 290], [470, 470], [628, 380],
];
const FORM_ARUS = [
  [1140, 380], [970, 380], [810, 290], [810, 470], [745, 380],
];

function makePlayer(team, role, index, x, y) {
  return {
    team, role, index, num: index + 1, x, y, vx: 0, vy: 0,
    hx: x, hy: y, stamina: 100, facing: team === 'bara' ? 0 : Math.PI,
    run: 0, runX: 0, runY: 0, runCooldown: 0,
    press: 0, pressCooldown: 0, tackleCooldown: 0, slow: 0,
    restTimer: 0, sprinting: false, dive: 0, diveX: 0, diveY: 0,
    react: 0, aiTimer: 0, tx: x, ty: y, wantSprint: false,
    shotAt: -99, savedAt: -99,
  };
}

export function createSoccerMatch(seed) {
  const players = [];
  const roles = ['gk', 'df', 'mf', 'mf', 'fw'];
  for (let i = 0; i < 5; i += 1) players.push(makePlayer('bara', roles[i], i, FORM_BARA[i][0], FORM_BARA[i][1]));
  for (let i = 0; i < 5; i += 1) players.push(makePlayer('arus', roles[i], i, FORM_ARUS[i][0], FORM_ARUS[i][1]));
  const state = {
    seed, rng: createSeededRandom(seed), step: 0,
    phase: 'title', prevPhase: 'title',
    time: 0, extra: false, extraTime: 0,
    score: { bara: 0, arus: 0 },
    ball: {
      x: PITCH.cx, y: PITCH.cy, z: 0, vx: 0, vy: 0, vz: 0,
      owner: players[4], lastTouch: 'bara', noOwn: 0, trail: [],
      shotTeam: null, shotId: 0, lastPasser: null, passTx: null, passTy: null, curve: 0, curveTime: 0,
    },
    players, controlled: 4,
    aim: { x: 910, y: 310 }, aimSource: 'mouse',
    charge: 0, charging: false,
    stats: { shots: 0, shotsOnTarget: 0, passes: 0, passesOk: 0, streak: 0, bestStreak: 0 },
    celebrate: 0, restartTimer: 0, restartKind: null, restartTeam: null,
    goalFlash: 0, netShake: 0, scorer: null, crowdWave: 0,
    result: null, winner: null, shotName: null,
    muted: false, audioOn: false,
    best: readBest(),
  };
  return state;
}

function readBest() {
  try {
    const raw = window.localStorage.getItem('pendar-best');
    if (!raw) return { wins: 0, streak: 0 };
    const parsed = JSON.parse(raw);
    return { wins: parsed.wins | 0, streak: parsed.streak | 0 };
  } catch {
    return { wins: 0, streak: 0 };
  }
}

function saveBest(best) {
  try {
    window.localStorage.setItem('pendar-best', JSON.stringify(best));
  } catch {
    // Storage can be off: the best score then lasts this visit.
  }
}

export function resetKickoff(state, team) {
  const forms = { bara: FORM_BARA, arus: FORM_ARUS };
  for (const p of state.players) {
    const spot = forms[p.team][p.index];
    p.x = spot[0]; p.y = spot[1]; p.vx = 0; p.vy = 0;
    p.hx = spot[0]; p.hy = spot[1]; p.tx = spot[0]; p.ty = spot[1];
    p.run = 0; p.press = 0; p.dive = 0; p.react = 0; p.slow = 0;
    p.facing = p.team === 'bara' ? 0 : Math.PI;
  }
  const kicker = team === 'bara' ? state.players[4] : state.players[9];
  const ball = state.ball;
  ball.x = PITCH.cx; ball.y = PITCH.cy; ball.z = 0;
  ball.vx = 0; ball.vy = 0; ball.vz = 0; ball.owner = kicker;
  ball.lastTouch = team; ball.noOwn = 0; ball.trail.length = 0;
  ball.shotTeam = null; ball.curve = 0; ball.curveTime = 0; ball.lastPasser = null;
  ball.passTx = null; ball.passTy = null;
  if (team === 'bara') state.controlled = 4;
  state.aim.x = team === 'bara' ? 910 : 370;
  state.aim.y = 310;
}

export function awardGoalAndRestart(state, team) {
  state.score[team] += 1;
  state.lastScorerTeam = team;
  state.phase = 'celebrate';
  state.celebrate = CELEBRATE_SECONDS;
  state.goalFlash = 1.5;
  state.netShake = 0.8;
  state.crowdWave = 0.8;
  state.scorer = state.lastShooter || null;
  if (state.ball.shotTeam) {
    state.stats.shotsOnTarget += 1;
    state.ball.shotTeam = null;
  }
  state.ball.owner = null;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.vz = 0;
}

export function advanceMatchClock(state, dt) {
  if (state.phase === 'celebrate') {
    state.celebrate -= dt;
    state.goalFlash = Math.max(0, state.goalFlash - dt);
    state.netShake = Math.max(0, state.netShake - dt);
    state.crowdWave = Math.max(0, state.crowdWave - dt);
    if (state.celebrate <= 0) {
      if (state.extra) { finishMatch(state); return; }
      // The team that conceded the goal takes the kickoff.
      const conceding = state.lastScorerTeam === 'bara' ? 'arus' : 'bara';
      resetKickoff(state, conceding);
      state.phase = 'restart';
      state.restartTimer = RESTART_SECONDS;
      state.restartKind = 'kickoff';
    }
    return;
  }
  if (state.phase === 'restart') {
    state.restartTimer -= dt;
    if (state.restartTimer <= 0) state.phase = 'play';
    return;
  }
  if (state.phase !== 'play') return;
  if (state.extra) {
    state.extraTime += dt;
    if (state.extraTime >= GOLDEN_SECONDS) { finishMatch(state); return; }
  } else {
    state.time += dt;
    if (state.time >= MATCH_SECONDS) {
      if (state.score.bara === state.score.arus) {
        state.extra = true; state.extraTime = 0;
      } else finishMatch(state);
    }
  }
}

export function finishMatch(state) {
  state.phase = 'over';
  const b = state.score.bara; const a = state.score.arus;
  state.result = b > a ? 'MENANG' : b < a ? 'KALAH' : 'SERI';
  state.winner = b > a ? 'bara' : b < a ? 'arus' : null;
  if (b > a) {
    state.best.wins += 1;
    state.best.streak = Math.max(state.best.streak, state.stats.bestStreak);
    saveBest(state.best);
  }
}

export function formatMatchClock(state) {
  if (state.extra) {
    const s = Math.min(40, Math.floor(state.extraTime * 2));
    return `+${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }
  const s = Math.min(180, Math.floor(state.time * 2));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function handleBallOutOfPlay(state, side) {
  const ball = state.ball;
  const last = ball.lastTouch;
  let kind; let team; let x; let y;
  if (side === 'left' || side === 'right') {
    const attacking = side === 'right' ? 'bara' : 'arus';
    const defending = side === 'right' ? 'arus' : 'bara';
    if (last === attacking) { kind = 'goal-kick'; team = defending; }
    else { kind = 'corner'; team = attacking; }
    if (kind === 'goal-kick') {
      x = side === 'right' ? 1110 : 170; y = PITCH.cy;
    } else {
      x = side === 'right' ? 1150 : 130;
      y = ball.y < PITCH.cy ? 190 : 570;
    }
  } else {
    kind = 'throw-in'; team = last === 'bara' ? 'arus' : 'bara';
    x = Math.max(140, Math.min(1140, ball.x));
    y = side === 'top' ? PITCH.y + 24 : PITCH.bottom - 24;
  }
  let taker = null; let best = Infinity;
  for (const p of state.players) {
    if (p.team !== team || p.role === 'gk') continue;
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < best) { best = d; taker = p; }
  }
  if (!taker) taker = state.players[team === 'bara' ? 4 : 9];
  taker.x = x; taker.y = y; taker.vx = 0; taker.vy = 0;
  ball.x = x; ball.y = y; ball.z = 0; ball.vx = 0; ball.vy = 0; ball.vz = 0;
  ball.owner = taker; ball.lastTouch = team; ball.noOwn = 0.25; ball.trail.length = 0;
  ball.shotTeam = null;
  state.phase = 'restart';
  state.restartTimer = RESTART_SECONDS;
  state.restartKind = kind;
  state.restartTeam = team;
  if (team === 'bara') state.controlled = taker.index;
}
