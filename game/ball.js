// Ball flight, passes, charged shots, posts, and goal-line crossing.
import { PITCH, awardGoalAndRestart, handleBallOutOfPlay } from './match.js';

export const BALL_R = 6;
export const PLAYER_R = 14;
const GRAVITY = 700;
const BOUNCE = 0.42;
const GROUND_FRICTION = 85;
const AIR_DRAG = 0.12;
const POST_RESTITUTION = 0.65;
const CROSSBAR_Z = 64;
const PASS_SPEED = 440;
const LOFT_SPEED = 340;
const LOFT_VZ = 220;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }

export function kickTravelingPass(state, passer, tx, ty, loft) {
  const ball = state.ball;
  const dx = tx - ball.x; const dy = ty - ball.y;
  const d = Math.max(1, Math.hypot(dx, dy));
  const speed = loft ? LOFT_SPEED : PASS_SPEED;
  ball.owner = null;
  ball.vx = (dx / d) * speed; ball.vy = (dy / d) * speed;
  ball.vz = loft ? LOFT_VZ : 0;
  ball.lastTouch = passer.team;
  ball.noOwn = 0.18;
  ball.shotTeam = null; ball.curve = 0; ball.curveTime = 0;
  ball.trail.length = 0;
  ball.lastPasser = passer;
  ball.passTx = tx; ball.passTy = ty;
  // The intended receiver starts his run at once — not on his next AI tick —
  // chasing a point ahead of the ball so he is moving with it on arrival and
  // the trap gate (relative speed <= 260) holds.
  let receiver = null; let bd = Infinity;
  for (const q of state.players) {
    if (q.team !== passer.team || q === passer || q.role === 'gk') continue;
    const d = dist(q.x, q.y, tx, ty);
    if (d < bd) { bd = d; receiver = q; }
  }
  if (receiver) {
    const bs = Math.hypot(ball.vx, ball.vy);
    if (bs > 100) {
      receiver.tx = clamp(ball.x + ball.vx * 0.5, PITCH.x + 20, PITCH.right - 20);
      receiver.ty = clamp(ball.y + ball.vy * 0.5, PITCH.y + 20, PITCH.bottom - 20);
      receiver.wantSprint = true;
    }
  }
  state.stats.passes += 1;
  state.stats.streak = 0;
  passer.restTimer = 0;
}

export function releaseChargedShot(state, shooter, charge, aimX, aimY) {
  const ball = state.ball;
  const t = clamp(charge / 0.55, 0, 1);
  const dx = aimX - ball.x; const dy = aimY - ball.y;
  const d = Math.max(1, Math.hypot(dx, dy));
  const speed = 460 + t * 220;
  ball.owner = null;
  ball.vx = (dx / d) * speed; ball.vy = (dy / d) * speed;
  ball.vz = 90 + t * 100;
  ball.lastTouch = shooter.team;
  ball.noOwn = 0.18;
  ball.shotTeam = shooter.team;
  ball.shotId = (ball.shotId || 0) + 1;
  ball.lastPasser = null;
  const sideX = -dy / d; const sideY = dx / d;
  const lateral = shooter.vx * sideX + shooter.vy * sideY;
  ball.curve = clamp(lateral * 0.25, -55, 55);
  ball.curveTime = 0.9;
  ball.trail.length = 0;
  state.lastShooter = shooter;
  state.stats.shots += 1;
  shooter.restTimer = 0;
}

export function tryTakePossession(state, player) {
  const ball = state.ball;
  if (ball.owner || ball.noOwn > 0 || ball.z > 12) return false;
  const d = dist(player.x, player.y, ball.x, ball.y);
  if (d > 22) return false;
  const rel = Math.hypot(ball.vx - player.vx, ball.vy - player.vy);
  if (rel > 260) return false;
  ball.owner = player;
  ball.vx = 0; ball.vy = 0; ball.vz = 0; ball.z = 0;
  ball.trail.length = 0;
  ball.passTx = null; ball.passTy = null;
  if (ball.shotTeam && player.role === 'gk') {
    state.stats.shotsOnTarget += 1;
    ball.shotTeam = null;
  }
  if (ball.lastPasser && ball.lastPasser !== player && ball.lastPasser.team === player.team) {
    // A completed pass: a teammate received it.
    state.stats.passesOk += 1;
    state.stats.streak += 1;
    if (state.stats.streak > state.stats.bestStreak) state.stats.bestStreak = state.stats.streak;
    ball.lastPasser = null;
  }
  ball.lastTouch = player.team;
  return true;
}

export function detectGoalLineCrossing(state, prevX) {
  const ball = state.ball;
  if (ball.z >= CROSSBAR_Z - BALL_R) return false;
  const inMouth = ball.y > PITCH.goalTop + BALL_R && ball.y < PITCH.goalBottom - BALL_R;
  if (!inMouth) return false;
  if (prevX < PITCH.right + BALL_R && ball.x >= PITCH.right + BALL_R) {
    awardGoalAndRestart(state, 'bara');
    return true;
  }
  if (prevX > PITCH.x - BALL_R && ball.x <= PITCH.x - BALL_R) {
    awardGoalAndRestart(state, 'arus');
    return true;
  }
  return false;
}

function bounceOffPosts(state) {
  const ball = state.ball;
  if (ball.z >= CROSSBAR_Z + 4) return;
  const posts = [
    [PITCH.x, PITCH.goalTop], [PITCH.x, PITCH.goalBottom],
    [PITCH.right, PITCH.goalTop], [PITCH.right, PITCH.goalBottom],
  ];
  for (const [px, py] of posts) {
    const dx = ball.x - px; const dy = ball.y - py;
    const d = Math.hypot(dx, dy);
    if (d < BALL_R + 4 && d > 0.001) {
      const nx = dx / d; const ny = dy / d;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx = (ball.vx - 2 * dot * nx) * POST_RESTITUTION;
        ball.vy = (ball.vy - 2 * dot * ny) * POST_RESTITUTION;
        ball.x = px + nx * (BALL_R + 4);
        ball.y = py + ny * (BALL_R + 4);
      }
    }
  }
  if (ball.z > CROSSBAR_Z - 8 && ball.z < CROSSBAR_Z + 8 && ball.vz > 0) {
    const nearLine = Math.abs(ball.x - PITCH.x) < 10 || Math.abs(ball.x - PITCH.right) < 10;
    if (nearLine && ball.y > PITCH.goalTop && ball.y < PITCH.goalBottom) {
      ball.vz = -ball.vz * POST_RESTITUTION;
      ball.z = CROSSBAR_Z - 8;
    }
  }
}

export function simulateBallFlight(state, dt) {
  const ball = state.ball;
  ball.noOwn = Math.max(0, ball.noOwn - dt);
  if (ball.owner) {
    const o = ball.owner;
    const fx = Math.cos(o.facing); const fy = Math.sin(o.facing);
    const tx = o.x + fx * 19; const ty = o.y + fy * 19;
    const k = Math.min(1, 14 * dt);
    ball.x += (tx - ball.x) * k;
    ball.y += (ty - ball.y) * k;
    ball.z = 0; ball.vx = o.vx; ball.vy = o.vy; ball.vz = 0;
    ball.lastTouch = o.team;
    return;
  }
  const prevX = ball.x;
  if (ball.curveTime > 0) {
    ball.curveTime -= dt;
    const d = Math.max(1, Math.hypot(ball.vx, ball.vy));
    ball.vx += (-ball.vy / d) * ball.curve * dt;
    ball.vy += (ball.vx / d) * ball.curve * dt;
    ball.curve *= Math.max(0, 1 - dt * 1.4);
  }
  ball.vz -= GRAVITY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.z <= 0) {
    ball.z = 0;
    if (ball.vz < -40) ball.vz = -ball.vz * BOUNCE;
    else ball.vz = 0;
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > 0) {
      const ns = Math.max(0, sp - GROUND_FRICTION * dt);
      ball.vx *= ns / sp; ball.vy *= ns / sp;
    }
  } else {
    const drag = Math.max(0, 1 - AIR_DRAG * dt);
    ball.vx *= drag; ball.vy *= drag;
  }
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 300 || ball.z > 8) {
    ball.trail.push({ x: ball.x, y: ball.y });
    if (ball.trail.length > 4) ball.trail.shift();
  } else if (ball.trail.length > 0) ball.trail.shift();
  bounceOffPosts(state);
  if (detectGoalLineCrossing(state, prevX)) return;
  if (ball.x < PITCH.x - PITCH.goalDepth - 6 || ball.x > PITCH.right + PITCH.goalDepth + 6) {
    handleBallOutOfPlay(state, ball.x < PITCH.cx ? 'left' : 'right');
    return;
  }
  if (ball.y < PITCH.y - 6) { handleBallOutOfPlay(state, 'top'); return; }
  if (ball.y > PITCH.bottom + 6) { handleBallOutOfPlay(state, 'bottom'); return; }
  for (const p of state.players) {
    if (tryTakePossession(state, p)) break;
  }
}
