// Boot and the one loop: fixed 1/60 s steps, screens, input, paint, shot mode.
import { STEP, PITCH, createSoccerMatch, resetKickoff, advanceMatchClock } from './match.js';
import { simulateBallFlight } from './ball.js';
import { updateTeamShapeAndPressing, updateGoalkeeperSaves } from './teams.js';
import { createMatchControls, readKeyboardAndMouseControls } from './controls.js';
import {
  drawCompleteSoccerPitch, drawPlayersAndAirborneBall, drawScoreboardAndClock,
  drawFullTimeResults, drawTitleScreen, drawPausedScreen, drawGoalBanner,
} from './render.js';
import {
  unlockSynthesizedMatchAudio, setMatchAudioMuted, playKickSound,
  playGoalCrowdReaction, playWhistleSound, playLoftSound,
} from './audio.js';
import {
  createSeededRandom, playDeterministicScreenshotSequence, signalScreenshotReadyAfterPaints,
} from './scenes.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 17;

export function advanceFixedStep(state, controls, dt) {
  state.step += 1;
  const prevOwner = state.ball.owner;
  const prevPhase = state.phase;
  const actions = readKeyboardAndMouseControls(state, controls, dt);
  if (state.phase === 'paused' || state.phase === 'title' || state.phase === 'over') {
    // Frozen screens: only input is processed; nothing moves, and a loose
    // ball cannot roll out of play while paused.
    return actions;
  }
  updateTeamShapeAndPressing(state, dt);
  updateGoalkeeperSaves(state, dt);
  simulateBallFlight(state, dt);
  advanceMatchClock(state, dt);
  // Sound hooks on real transitions.
  if (prevOwner && !state.ball.owner && Math.hypot(state.ball.vx, state.ball.vy) > 100) {
    if (state.ball.vz > 50) playLoftSound();
    else playKickSound(Math.min(1, Math.hypot(state.ball.vx, state.ball.vy) / 680));
  }
  if (prevPhase !== 'celebrate' && state.phase === 'celebrate') playGoalCrowdReaction();
  if (prevPhase !== 'over' && state.phase === 'over') playWhistleSound(true);
  return actions;
}

export function startSoccerGame(canvas, status) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = 1280 * dpr;
  canvas.height = 720 * dpr;
  const ctx = canvas.getContext('2d');
  const state = createSoccerMatch(seed);
  const controls = createMatchControls(canvas);
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    if (status) status.textContent = message;
  }

  function paint() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawCompleteSoccerPitch(ctx, state);
    drawPlayersAndAirborneBall(ctx, state);
    drawScoreboardAndClock(ctx, state);
    if (state.phase === 'celebrate') drawGoalBanner(ctx, state);
    if (state.phase === 'title') drawTitleScreen(ctx, state);
    else if (state.phase === 'paused') drawPausedScreen(ctx, state);
    else if (state.phase === 'over') drawFullTimeResults(ctx, state);
  }

  function startMatch() {
    resetKickoff(state, 'bara');
    state.time = 0; state.extra = false; state.extraTime = 0;
    state.score.bara = 0; state.score.arus = 0;
    state.stats = { shots: 0, shotsOnTarget: 0, passes: 0, passesOk: 0, streak: 0, bestStreak: 0 };
    state.result = null; state.winner = null; state.scorer = null;
    state.phase = 'play';
    playWhistleSound(false);
    announce('Pertandingan dimulai. Bara menyerang ke kanan.');
  }

  function pauseGame() {
    if (state.phase !== 'play' && state.phase !== 'restart' && state.phase !== 'celebrate') return;
    state.prevPhase = state.phase;
    state.phase = 'paused';
    announce('Jeda.');
  }

  function resumeGame() {
    if (state.phase !== 'paused') return;
    state.phase = state.prevPhase || 'play';
    announce('Lanjut.');
  }

  function handleActions(actions) {
    if (actions.mute) {
      state.muted = !state.muted;
      setMatchAudioMuted(state.muted);
    }
    if (actions.pause) {
      if (state.phase === 'play' || state.phase === 'restart' || state.phase === 'celebrate') pauseGame();
      else if (state.phase === 'paused') resumeGame();
    }
    if (actions.confirm) {
      unlockSynthesizedMatchAudio();
      if (state.phase === 'title' || state.phase === 'over') startMatch();
      else if (state.phase === 'paused') resumeGame();
    }
    if (actions.restart) {
      if (state.phase === 'paused' || state.phase === 'over') startMatch();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    if (controls.blurred) {
      controls.blurred = false;
      if (state.phase === 'play') pauseGame();
    }
    let actions = { pause: false, confirm: false, restart: false, mute: false };
    // Merge edge actions across steps: a slow frame runs several steps, and
    // a key pressed on an early step must not be lost.
    const mergeActions = (a) => {
      actions.pause = actions.pause || a.pause;
      actions.confirm = actions.confirm || a.confirm;
      actions.restart = actions.restart || a.restart;
      actions.mute = actions.mute || a.mute;
    };
    // Every phase steps the world: play advances the clock, celebrate and
    // restart tick their timers, title/over sit still, paused is frozen above.
    while (accumulator >= STEP) {
      mergeActions(advanceFixedStep(state, controls, STEP));
      accumulator -= STEP;
    }
    handleActions(actions);
    paint();
  }

  canvas.addEventListener('click', (e) => {
    unlockSynthesizedMatchAudio();
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 1280;
    const y = ((e.clientY - r.top) / r.height) * 720;
    const ui = state.ui || {};
    const inside = (b) => b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    if (inside(ui.main) && state.phase === 'title') startMatch();
    else if (inside(ui.resume) && state.phase === 'paused') resumeGame();
    else if (inside(ui.again) && state.phase === 'over') startMatch();
    else if (inside(ui.pause)) {
      if (state.phase === 'play') pauseGame();
      else if (state.phase === 'paused') resumeGame();
    } else if (inside(ui.sound)) {
      state.muted = !state.muted;
      setMatchAudioMuted(state.muted);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.phase === 'play') pauseGame();
  });

  announce('PENDAR: Jalur Ketiga. Tekan Enter atau klik Main.');
  requestAnimationFrame(frame);
  return state;
}

function runShotMode(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = 1280 * dpr;
  canvas.height = 720 * dpr;
  const ctx = canvas.getContext('2d');
  const state = createSoccerMatch(seed);
  window.__pendar = state;
  const stepFn = (s, scriptControls) => advanceFixedStep(s, scriptControls, STEP);
  playDeterministicScreenshotSequence(shot, state, stepFn);
  state.phase = state.phase === 'celebrate' ? 'celebrate' : state.phase;
  if (shot === 'fulltime') state.phase = 'over';
  function paint() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawCompleteSoccerPitch(ctx, state);
    drawPlayersAndAirborneBall(ctx, state);
    drawScoreboardAndClock(ctx, state);
    if (state.phase === 'celebrate') drawGoalBanner(ctx, state);
    else if (state.phase === 'over') drawFullTimeResults(ctx, state);
  }
  signalScreenshotReadyAfterPaints(paint);
}

const canvas = document.getElementById('game');
const status = document.getElementById('status');
if (shot) runShotMode(canvas);
else window.__pendar = startSoccerGame(canvas, status);

