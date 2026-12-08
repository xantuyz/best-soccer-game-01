// Seeded RNG and the deterministic screenshot scenes (?shot= + ?seed=).
import { createSoccerMatch } from './match.js';
import { kickTravelingPass } from './ball.js';
import { choosePassReceiver } from './controls.js';

export function createSeededRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function freshScriptControls() {
  return {
    keys: new Set(), mouse: { x: 640, y: 380, inside: true },
    passPressed: false, loftPressed: false, switchPressed: false,
    runPressed: false, confirmPressed: false, pausePressed: false,
    restartPressed: false, mutePressed: false,
    shootDown: false, shootUp: false, blurred: false, eHeld: false,
    arrowAim: false,
  };
}

function place(state, team, index, x, y) {
  const p = state.players[team === 'bara' ? index : 5 + index];
  p.x = x; p.y = y; p.vx = 0; p.vy = 0; p.tx = x; p.ty = y;
  p.hx = x; p.hy = y;
  return p;
}

function stageCoverBase(state, stepFn) {
  state.score.bara = 1; state.score.arus = 1;
  state.time = 67; // displays as 02:14
  state.phase = 'play';
  place(state, 'bara', 0, 150, 380);
  place(state, 'bara', 1, 560, 470);
  const runner = place(state, 'bara', 2, 860, 330);
  place(state, 'bara', 3, 640, 480);
  const carrier = place(state, 'bara', 4, 730, 410);
  place(state, 'arus', 0, 1140, 380);
  place(state, 'arus', 1, 790, 415);
  place(state, 'arus', 2, 965, 440);
  place(state, 'arus', 3, 830, 470);
  place(state, 'arus', 4, 700, 520);
  state.ball.owner = carrier;
  state.ball.x = carrier.x + 19; state.ball.y = carrier.y;
  state.ball.lastTouch = 'bara';
  state.controlled = 4;
  state.aim.x = 910; state.aim.y = 310;
  // Third-man run under way: diagonal, chevron visible.
  runner.run = 1.8; runner.runX = 910; runner.runY = 310; runner.runCooldown = 2.5;
  const c = freshScriptControls();
  c.keys.add('KeyD');
  c.mouse.x = 910; c.mouse.y = 310;
  for (let i = 0; i < 12; i += 1) stepFn(state, c);
  return { carrier, runner };
}

/** Pass to the runner, carry to (995,320), shoot at the far post. */
function stageShotSequence(state, stepFn) {
  const { carrier, runner } = stageCoverBase(state, stepFn);
  // Extend the run along the pass line to (1020,236): the 440 pass catches
  // him from behind (relative speed under 260) and he traps it mid-flight.
  runner.runX = 1020; runner.runY = 236; runner.run = 1.8;
  // Flat pass at the runner's original run target (910,310).
  kickTravelingPass(state, carrier, 910, 310, false);
  let guard = 0;
  while (state.ball.owner !== runner && guard < 120) { stepFn(state, freshScriptControls()); guard += 1; }
  // Runner is now controlled; trap the ball dead, then carry him north-east
  // to (1050,220), away from the second defender closing from the south.
  state.controlled = runner.index;
  runner.vx = 0; runner.vy = 0;
  runner.facing = Math.atan2(220 - runner.y, 1050 - runner.x);
  guard = 0;
  while (Math.hypot(runner.x - 1050, runner.y - 220) > 30 && guard < 120) {
    // Steer toward the target each step: a fixed diagonal would slide past it.
    const c = freshScriptControls();
    if (runner.x < 1045) c.keys.add('KeyD');
    if (runner.x > 1055) c.keys.add('KeyA');
    if (runner.y < 215) c.keys.add('KeyS');
    if (runner.y > 225) c.keys.add('KeyW');
    c.keys.add('ShiftLeft'); // Sprint the carry: the presser cannot close in.
    c.mouse.x = 1050; c.mouse.y = 220;
    stepFn(state, c);
    guard += 1;
  }
  // Charge while moving south-east, then release toward the upper far post
  // (1176,355): inside the mouth, clear of the keeper, faster than 0.18 s.
  const shoot = freshScriptControls();
  shoot.keys.add('KeyD');
  shoot.keys.add('KeyS');
  shoot.keys.add('ShiftLeft'); // Sprint while charging: the presser cannot close in.
  shoot.mouse.x = 1176; shoot.mouse.y = 355;
  shoot.shootDown = true;
  stepFn(state, shoot);
  for (let i = 0; i < 33; i += 1) stepFn(state, shoot);
  const release = freshScriptControls();
  release.mouse.x = 1176; release.mouse.y = 355;
  release.shootUp = true;
  stepFn(state, release);
  return runner;
}

export function playDeterministicScreenshotSequence(name, state, stepFn) {
  state.shotName = name;
  if (name === 'cover') {
    stageCoverBase(state, stepFn);
    return;
  }
  if (name === 'shot') {
    stageShotSequence(state, stepFn);
    // Freeze 8 steps after the release: ball mid-flight toward the far post.
    // (Flight 0.14 s, shorter than the keeper's 0.18 s reaction, so no dive
    // is visible yet — the keeper is set, ball and trail are.)
    for (let i = 0; i < 8; i += 1) stepFn(state, freshScriptControls());
    return;
  }
  if (name === 'goal') {
    stageShotSequence(state, stepFn);
    let guard = 0;
    while (state.phase !== 'celebrate' && guard < 120) { stepFn(state, freshScriptControls()); guard += 1; }
    return;
  }
  if (name === 'fulltime') {
    stageShotSequence(state, stepFn);
    let guard = 0;
    while (state.phase !== 'celebrate' && guard < 120) { stepFn(state, freshScriptControls()); guard += 1; }
    // Play through celebration and restart, then run the clock out.
    guard = 0;
    while (state.phase !== 'play' && guard < 400) { stepFn(state, freshScriptControls()); guard += 1; }
    state.time = 89.2;
    guard = 0;
    while (state.phase !== 'over' && guard < 1500) { stepFn(state, freshScriptControls()); guard += 1; }
    return;
  }
  stageCoverBase(state, stepFn);
}

export function signalScreenshotReadyAfterPaints(paint) {
  let painted = 0;
  function frame() {
    paint();
    painted += 1;
    if (painted < 2) requestAnimationFrame(frame);
    else window.__shotReady = true;
  }
  requestAnimationFrame(frame);
}

