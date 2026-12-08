// Keyboard + mouse: movement, aim, pass, tackle, charged shots, switching.
import { PITCH } from './match.js';
import { kickTravelingPass, releaseChargedShot } from './ball.js';
import {
  steerPlayerToward, slowPlayerDown, integratePlayer,
  updatePlayerStamina, topSpeedFor, commandThirdPlayerRun,
  attemptStandingTackle,
} from './teams.js';

const PASS_CONE = (18 * Math.PI) / 180;

export function createMatchControls(canvas) {
  const controls = {
    keys: new Set(), mouse: { x: 640, y: 380, inside: false },
    passPressed: false, loftPressed: false, switchPressed: false,
    runPressed: false, confirmPressed: false, pausePressed: false,
    restartPressed: false, mutePressed: false,
    shootDown: false, shootUp: false, blurred: false, eHeld: false,
    arrowAim: false,
  };
  const toLogical = (clientX, clientY) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * 1280, y: ((clientY - r.top) / r.height) * 720 };
  };
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    controls.keys.add(e.code);
    if (e.code === 'KeyJ') controls.passPressed = true;
    if (e.code === 'KeyL') controls.loftPressed = true;
    if (e.code === 'KeyQ') controls.switchPressed = true;
    if (e.code === 'KeyE') { controls.runPressed = true; controls.eHeld = true; }
    if (e.code === 'KeyK') controls.shootDown = true;
    if (e.code === 'Enter' || e.code === 'Space') controls.confirmPressed = true;
    if (e.code === 'Escape' || e.code === 'KeyP') controls.pausePressed = true;
    if (e.code === 'KeyR') controls.restartPressed = true;
    if (e.code === 'KeyM') controls.mutePressed = true;
    if (e.code.startsWith('Arrow')) controls.arrowAim = true;
  });
  window.addEventListener('keyup', (e) => {
    controls.keys.delete(e.code);
    if (e.code === 'KeyE') controls.eHeld = false;
    if (e.code === 'KeyK') controls.shootUp = true;
  });
  canvas.addEventListener('mousemove', (e) => {
    const p = toLogical(e.clientX, e.clientY);
    controls.mouse.x = p.x; controls.mouse.y = p.y; controls.mouse.inside = true;
    controls.arrowAim = false;
  });
  canvas.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const p = toLogical(e.clientX, e.clientY);
    controls.mouse.x = p.x; controls.mouse.y = p.y;
    if (e.button === 0) controls.passPressed = true;
    if (e.button === 2) controls.shootDown = true;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 2) controls.shootUp = true;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('blur', () => {
    controls.keys.clear();
    controls.eHeld = false;
    controls.blurred = true;
    controls.shootDown = false; controls.shootUp = true;
  });
  return controls;
}

export function choosePassReceiver(state, from, aimX, aimY) {
  const dx = aimX - from.x; const dy = aimY - from.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return null;
  const aimAng = Math.atan2(dy, dx);
  let best = null; let bestScore = Infinity;
  for (const p of state.players) {
    if (p.team !== from.team || p === from || p.role === 'gk') continue;
    const px = p.x - from.x; const py = p.y - from.y;
    const pd = Math.hypot(px, py);
    if (pd < 1) continue;
    let diff = Math.abs(Math.atan2(py, px) - aimAng);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    if (diff > PASS_CONE) continue;
    const score = diff * 400 + pd;
    if (score < bestScore) { bestScore = score; best = p; }
  }
  return best;
}

export function switchControlledPlayer(state) {
  const ball = state.ball;
  if (ball.owner && ball.owner.team === 'bara') { state.controlled = ball.owner.index; return; }
  let best = null; let bestTime = Infinity;
  for (const p of state.players) {
    if (p.team !== 'bara' || p.role === 'gk') continue;
    const d = Math.hypot(ball.x - p.x, ball.y - p.y);
    const speed = p.stamina >= 15 ? 215 : 155;
    const t = d / speed;
    if (t < bestTime) { bestTime = t; best = p; }
  }
  if (best) state.controlled = best.index;
}

export function readKeyboardAndMouseControls(state, controls, dt) {
  const out = { pause: false, confirm: false, restart: false, mute: false };
  if (controls.pausePressed) { out.pause = true; controls.pausePressed = false; }
  if (controls.confirmPressed) { out.confirm = true; controls.confirmPressed = false; }
  if (controls.restartPressed) { out.restart = true; controls.restartPressed = false; }
  if (controls.mutePressed) { out.mute = true; controls.mutePressed = false; }
  if (state.phase !== 'play') {
    controls.passPressed = false; controls.loftPressed = false;
    controls.shootDown = false; controls.shootUp = false;
    controls.switchPressed = false; controls.runPressed = false;
    state.charging = false; state.charge = 0;
    return out;
  }
  const p = state.players[state.controlled];
  const keys = controls.keys;
  let mx = 0; let my = 0;
  if (keys.has('KeyA')) mx -= 1;
  if (keys.has('KeyD')) mx += 1;
  if (keys.has('KeyW')) my -= 1;
  if (keys.has('KeyS')) my += 1;
  // Arrow keys steer the aim, not the player.
  if (controls.arrowAim) {
    const step = 420 * dt;
    if (keys.has('ArrowLeft')) state.aim.x -= step;
    if (keys.has('ArrowRight')) state.aim.x += step;
    if (keys.has('ArrowUp')) state.aim.y -= step;
    if (keys.has('ArrowDown')) state.aim.y += step;
    state.aim.x = Math.max(PITCH.x - 30, Math.min(PITCH.right + 30, state.aim.x));
    state.aim.y = Math.max(PITCH.y - 30, Math.min(PITCH.bottom + 30, state.aim.y));
  } else if (controls.mouse.inside) {
    state.aim.x = controls.mouse.x;
    state.aim.y = controls.mouse.y;
  }
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const hasBall = state.ball.owner === p;
  if (mx !== 0 || my !== 0) {
    const d = Math.hypot(mx, my);
    const speed = topSpeedFor(state, p);
    const wantSprint = sprint && p.stamina >= 15;
    steerPlayerToward(p, p.x + (mx / d) * 40, p.y + (my / d) * 40, wantSprint ? 215 : speed, dt, wantSprint);
    if (!hasBall) p.facing = Math.atan2(my, mx);
  } else {
    slowPlayerDown(p, dt);
    if (hasBall) p.facing = Math.atan2(state.aim.y - p.y, state.aim.x - p.x);
  }
  if (p.slow > 0) { p.vx *= 0.45; p.vy *= 0.45; }
  updatePlayerStamina(state, p, dt);
  integratePlayer(p, dt);

  const myTeamHasBall = state.ball.owner && state.ball.owner.team === 'bara';
  if (controls.runPressed) {
    controls.runPressed = false;
    if (myTeamHasBall) commandThirdPlayerRun(state, 'bara');
  }
  // Hold E on defence: call one teammate to press.
  if (controls.eHeld && !myTeamHasBall && state.ball.owner) {
    let presser = null; let bd = Infinity;
    for (const q of state.players) {
      if (q.team !== 'bara' || q.role === 'gk' || q === p || q.pressCooldown > 0 || q.press > 0) continue;
      const d = Math.hypot(q.x - state.ball.owner.x, q.y - state.ball.owner.y);
      if (d < bd) { bd = d; presser = q; }
    }
    if (presser && !state.players.some((q) => q.team === 'bara' && q.press > 0)) {
      presser.press = 1.5; presser.pressCooldown = 2;
    }
  }
  if (controls.switchPressed) { controls.switchPressed = false; switchControlledPlayer(state); }
  if (controls.passPressed) {
    controls.passPressed = false;
    if (state.ball.owner === p) {
      const target = choosePassReceiver(state, p, state.aim.x, state.aim.y);
      if (target) kickTravelingPass(state, p, target.x, target.y, false);
      else kickTravelingPass(state, p, state.aim.x, state.aim.y, false);
    } else if (!myTeamHasBall) {
      attemptStandingTackle(state, p);
    }
  }
  if (controls.loftPressed) {
    controls.loftPressed = false;
    if (state.ball.owner === p) {
      const target = choosePassReceiver(state, p, state.aim.x, state.aim.y);
      if (target) kickTravelingPass(state, p, target.x, target.y, true);
      else kickTravelingPass(state, p, state.aim.x, state.aim.y, true);
    }
  }
  if (controls.shootDown) {
    controls.shootDown = false;
    if (state.ball.owner === p) { state.charging = true; state.charge = 0; }
  }
  if (state.charging) {
    state.charge = Math.min(0.55, state.charge + dt);
    if (state.ball.owner !== p) { state.charging = false; state.charge = 0; }
  }
  if (controls.shootUp) {
    controls.shootUp = false;
    if (state.charging && state.ball.owner === p) {
      releaseChargedShot(state, p, state.charge, state.aim.x, state.aim.y);
    }
    state.charging = false; state.charge = 0;
  }
  return out;
}
