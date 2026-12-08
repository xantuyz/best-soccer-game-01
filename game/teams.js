// Players: movement, stamina, Jalur Ketiga runs, pressing, AI, goalkeepers.
import { PITCH } from './match.js';
import { kickTravelingPass, releaseChargedShot } from './ball.js';

const NORMAL_SPEED = 155;
const SPRINT_SPEED = 215;
const CARRY_SLOW = 0.92;
const ACCEL = 900;
const DECEL = 1100;
const TACKLE_RANGE = 29;
const TACKLE_COOLDOWN = 0.65;
const GK_SPEED = 170;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function len(x, y) { return Math.hypot(x, y); }

export function steerPlayerToward(p, tx, ty, speed, dt, sprint) {
  const dx = tx - p.x; const dy = ty - p.y;
  const d = len(dx, dy);
  if (d < 2) { slowPlayerDown(p, dt); return; }
  const wantX = (dx / d) * speed; const wantY = (dy / d) * speed;
  const ax = wantX - p.vx; const ay = wantY - p.vy;
  const a = len(ax, ay);
  const maxA = (a > 0 && (ax * p.vx + ay * p.vy) < 0 ? DECEL : ACCEL) * dt;
  const s = a > maxA && a > 0.001 ? maxA / a : 1;
  p.vx += ax * s; p.vy += ay * s;
  p.facing = Math.atan2(p.vy, p.vx);
  p.sprinting = !!sprint && a > 1;
}

export function slowPlayerDown(p, dt) {
  const sp = len(p.vx, p.vy);
  if (sp <= 0) return;
  const ns = Math.max(0, sp - DECEL * dt);
  p.vx *= ns / sp; p.vy *= ns / sp;
  p.sprinting = false;
}

export function integratePlayer(p, dt) {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  const minX = p.role === 'gk' ? PITCH.x - 20 : PITCH.x - 24;
  const maxX = p.role === 'gk' ? PITCH.right + 20 : PITCH.right + 24;
  p.x = clamp(p.x, minX, maxX);
  p.y = clamp(p.y, PITCH.y - 24, PITCH.bottom + 24);
}

/** Stamina rates per second. */
export function updatePlayerStamina(state, p, dt) {
  if (p.role === 'gk') { p.stamina = 100; return; }
  p.restTimer += dt;
  if (p.sprinting) { p.stamina -= 24 * dt; p.restTimer = 0; }
  else if (p.press > 0) { p.stamina -= 18 * dt; p.restTimer = 0; }
  else if (p.restTimer > 0.6) {
    const moving = len(p.vx, p.vy) > 20;
    p.stamina += (moving ? 13 : 18) * dt;
  }
  p.stamina = clamp(p.stamina, 0, 100);
}

function teamHasBall(state, team) {
  return state.ball.owner && state.ball.owner.team === team;
}
function ballCarrier(state) { return state.ball.owner; }
function opponentGoalX(team) { return team === 'bara' ? PITCH.right : PITCH.x; }
function ownGoalX(team) { return team === 'bara' ? PITCH.x : PITCH.right; }

export function commandThirdPlayerRun(state, team) {
  const carrier = ballCarrier(state);
  if (!carrier || carrier.team !== team) return false;
  for (const p of state.players) {
    if (p.team === team && p.runCooldown <= 0 && p.run <= 0 && p !== carrier && p.role !== 'gk') {
      const fwd = team === 'bara' ? 1 : -1;
      if ((p.x - carrier.x) * fwd < -10) continue;
      // Run diagonally away from the nearest defender.
      let near = null; let bd = Infinity;
      for (const q of state.players) {
        if (q.team === team) continue;
        const d = len(q.x - p.x, q.y - p.y);
        if (d < bd) { bd = d; near = q; }
      }
      let rx = p.x + fwd * 260;
      let ry = p.y + (near && near.y > p.y ? -170 : 170);
      rx = clamp(rx, PITCH.x + 40, PITCH.right - 40);
      ry = clamp(ry, PITCH.y + 40, PITCH.bottom - 40);
      p.run = 1.8; p.runX = rx; p.runY = ry; p.runCooldown = 2.5;
      return true;
    }
  }
  return false;
}

export function attemptStandingTackle(state, tackler) {
  if (tackler.tackleCooldown > 0 || tackler.slow > 0) return false;
  tackler.tackleCooldown = TACKLE_COOLDOWN;
  const carrier = ballCarrier(state);
  if (!carrier || carrier.team === tackler.team) { tackler.slow = 0.25; return false; }
  const d = len(carrier.x - tackler.x, carrier.y - tackler.y);
  const ang = Math.atan2(carrier.y - tackler.y, carrier.x - tackler.x);
  let diff = Math.abs(ang - tackler.facing);
  if (diff > Math.PI) diff = 2 * Math.PI - diff;
  if (d <= TACKLE_RANGE && diff <= (55 * Math.PI) / 180 && state.ball.z <= 12) {
    const ball = state.ball;
    const bx = ball.x - tackler.x; const by = ball.y - tackler.y;
    const bd = Math.max(1, len(bx, by));
    ball.owner = null;
    ball.vx = (bx / bd) * 260; ball.vy = (by / bd) * 260; ball.vz = 0;
    ball.noOwn = 0.3; ball.shotTeam = null; ball.lastPasser = null;
    ball.passTx = null; ball.passTy = null;
    tackler.stamina = Math.max(0, tackler.stamina - 10);
    return true;
  }
  tackler.slow = 0.25;
  tackler.stamina = Math.max(0, tackler.stamina - 10);
  return false;
}

export function passLaneIsOpen(state, team, x, y, tx, ty) {
  for (const q of state.players) {
    if (q.team === team) continue;
    const dx = tx - x; const dy = ty - y;
    const dd = dx * dx + dy * dy;
    if (dd < 1) continue;
    let t = ((q.x - x) * dx + (q.y - y) * dy) / dd;
    t = clamp(t, 0, 1);
    const px = x + dx * t; const py = y + dy * t;
    if (len(q.x - px, q.y - py) < 34) return false;
  }
  return true;
}

function nearestOpponent(state, team, x, y) {
  let best = null; let bd = Infinity;
  for (const q of state.players) {
    if (q.team === team) continue;
    const d = len(q.x - x, q.y - y);
    if (d < bd) { bd = d; best = q; }
  }
  return { player: best, dist: bd };
}

function chooseAiPassTarget(state, carrier) {
  let best = null; let bestScore = -Infinity;
  for (const p of state.players) {
    if (p.team !== carrier.team || p === carrier || p.role === 'gk') continue;
    const fwd = carrier.team === 'bara' ? 1 : -1;
    const progress = (p.x - carrier.x) * fwd;
    if (progress < -40) continue;
    const open = passLaneIsOpen(state, carrier.team, carrier.x, carrier.y, p.x, p.y) ? 60 : 0;
    const score = open + progress * 0.2 - len(p.x - carrier.x, p.y - carrier.y) * 0.05;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return bestScore > 0 ? best : null;
}

export function decideAiActions(state, dt) {
  const ball = state.ball;
  for (const p of state.players) {
    p.aiTimer -= dt;
    if (p.aiTimer > 0) continue;
    p.aiTimer = 0.15;
    if (p.role === 'gk') continue;
    const isControlled = state.players[state.controlled] === p && p.team === 'bara';
    if (isControlled && state.phase === 'play') continue;
    const hasBall = ball.owner === p;
    const myTeamHas = teamHasBall(state, p.team);
    const gx = opponentGoalX(p.team);
    if (hasBall) {
      const goalDist = len(gx - p.x, PITCH.cy - p.y);
      const near = nearestOpponent(state, p.team, p.x, p.y);
      const blocked = !passLaneIsOpen(state, p.team, p.x, p.y, gx, PITCH.cy);
      if (goalDist < 250 && !blocked && p.x !== gx) {
        const aimY = PITCH.cy + (p.y > PITCH.cy ? -38 : 38);
        releaseChargedShot(state, p, 0.45, gx, aimY);
        p.tx = p.x; p.ty = p.y;
      } else if (near.dist < 85) {
        const target = chooseAiPassTarget(state, p);
        if (target) kickTravelingPass(state, p, target.x, target.y, false);
        else { p.tx = gx; p.ty = PITCH.cy; p.wantSprint = false; }
      } else {
        let ty = PITCH.cy;
        if (near.player && Math.abs(near.player.y - p.y) < 60) {
          ty = near.player.y > p.y ? p.y - 90 : p.y + 90;
        }
        p.tx = gx; p.ty = clamp(ty, PITCH.y + 30, PITCH.bottom - 30);
        p.wantSprint = near.dist < 130 && p.stamina > 30;
      }
      continue;
    }
    if (myTeamHas) {
      const carrier = ballCarrier(state);
      const fwd = p.team === 'bara' ? 1 : -1;
      if (p.run > 0) { p.tx = p.runX; p.ty = p.runY; p.wantSprint = p.stamina > 25; continue; }
      const slot = p.index % 3;
      if (slot === 0) { p.tx = carrier.x - fwd * 90; p.ty = clamp(carrier.y - 110, PITCH.y + 30, PITCH.bottom - 30); }
      else if (slot === 1) { p.tx = carrier.x + fwd * 70; p.ty = carrier.y > PITCH.cy ? PITCH.y + 60 : PITCH.bottom - 60; }
      else { p.tx = clamp(carrier.x + fwd * 190, PITCH.x + 40, PITCH.right - 40); p.ty = clamp(PITCH.cy + (p.index % 2 === 0 ? -120 : 120), PITCH.y + 30, PITCH.bottom - 30); }
      p.wantSprint = false;
      continue;
    }
    const carrier = ballCarrier(state);
    if (!carrier) {
      // Loose ball: a player mid-run keeps running to meet it.
      if (p.run > 0) { p.tx = p.runX; p.ty = p.runY; p.wantSprint = p.stamina > 25; continue; }
      const mates = state.players.filter((q) => q.team === p.team && q.role !== 'gk');
      const ballSpeed = Math.hypot(ball.vx, ball.vy);
      if (ball.lastPasser && ball.lastPasser.team === p.team && ballSpeed > 100) {
        // A teammate's pass is in flight: the player nearest the pass target
        // runs WITH the ball, so the relative speed at the catch stays under 260.
        const ux = ball.vx / ballSpeed; const uy = ball.vy / ballSpeed;
        const tx = ball.x + ball.vx * 0.5; const ty = ball.y + ball.vy * 0.5;
        const aimX = ball.passTx ?? ball.x; const aimY = ball.passTy ?? ball.y;
        const sorted = [...mates].sort((a, b) => len(a.x - aimX, a.y - aimY) - len(b.x - aimX, b.y - aimY));
        const controlled = state.players[state.controlled];
        const receiver = sorted.find((q) => q !== controlled) || sorted[0];
        if (p === receiver) {
          p.tx = clamp(tx, PITCH.x + 20, PITCH.right - 20);
          p.ty = clamp(ty, PITCH.y + 20, PITCH.bottom - 20);
          p.wantSprint = p.stamina > 25;
        } else {
          p.tx = p.hx + (ball.x - PITCH.cx) * 0.25;
          p.ty = p.hy + (ball.y - PITCH.cy) * 0.25;
          p.wantSprint = false;
        }
        continue;
      }
      // No teammate pass: nearest outfielder chases the ball, others hold.
      // Slow ball: wait at the intercept point and trap it. Fast ball: chase
      // a point ahead of it so it is caught from behind.
      const sorted = [...mates].sort((a, b) => len(a.x - ball.x, a.y - ball.y) - len(b.x - ball.x, b.y - ball.y));
      const rank = sorted.indexOf(p);
      if (rank === 0) {
        const lead = ballSpeed < 240 ? 0.3 : 0.5;
        p.tx = clamp(ball.x + ball.vx * lead, PITCH.x + 20, PITCH.right - 20);
        p.ty = clamp(ball.y + ball.vy * lead, PITCH.y + 20, PITCH.bottom - 20);
        p.wantSprint = len(ball.x - p.x, ball.y - p.y) > 60 && p.stamina > 25;
      } else {
        p.tx = p.hx + (ball.x - PITCH.cx) * 0.25;
        p.ty = p.hy + (ball.y - PITCH.cy) * 0.25;
        p.wantSprint = false;
      }
      continue;
    }
    const mates = state.players.filter((q) => q.team === p.team && q.role !== 'gk');
    const sorted = [...mates].sort((a, b) => len(a.x - carrier.x, a.y - carrier.y) - len(b.x - carrier.x, b.y - carrier.y));
    const rank = sorted.indexOf(p);
    if (rank === 0) {
      p.tx = carrier.x; p.ty = carrier.y;
      p.wantSprint = len(carrier.x - p.x, carrier.y - p.y) < 220 && p.stamina > 25;
      if (len(carrier.x - p.x, carrier.y - p.y) < TACKLE_RANGE + 6 && p.tackleCooldown <= 0) {
        attemptStandingTackle(state, p);
      }
    } else if (rank === 1) {
      const gx2 = opponentGoalX(carrier.team);
      p.tx = (carrier.x + gx2) / 2; p.ty = clamp((carrier.y + PITCH.cy) / 2, PITCH.y + 30, PITCH.bottom - 30);
      p.wantSprint = false;
    } else {
      p.tx = p.hx + (ball.x - PITCH.cx) * 0.25;
      p.ty = p.hy + (ball.y - PITCH.cy) * 0.25;
      p.wantSprint = false;
    }
  }
}

export function updateGoalkeeperSaves(state, dt) {
  const ball = state.ball;
  for (const gk of state.players) {
    if (gk.role !== 'gk') continue;
    gk.react = Math.max(0, gk.react - dt);
    gk.dive = Math.max(0, gk.dive - dt);
    const gx = ownGoalX(gk.team);
    const lineX = gk.team === 'bara' ? PITCH.x + 22 : PITCH.right - 22;
    if (ball.owner) {
      const t = clamp(0.5 + (ball.y - PITCH.cy) / 500, 0.15, 0.85);
      const ty = PITCH.goalTop + (PITCH.goalBottom - PITCH.goalTop) * t;
      const out = clamp((gx === PITCH.x ? ball.x - PITCH.x : PITCH.right - ball.x) < 200 ? 26 : 8, 0, 58);
      const tx = gk.team === 'bara' ? PITCH.x + out : PITCH.right - out;
      steerPlayerToward(gk, tx, ty, GK_SPEED, dt, false);
      continue;
    }
    let arriveY = ball.y; let arriveZ = ball.z;
    if (Math.abs(ball.vx) > 40) {
      const tHit = (gx - ball.x) / ball.vx;
      if (tHit > 0 && tHit < 1.2) {
        arriveY = ball.y + ball.vy * tHit;
        arriveZ = ball.z + ball.vz * tHit - 350 * tHit * tHit;
      }
    }
    const towardGoal = (gk.team === 'bara' ? ball.vx < -60 : ball.vx > 60)
      && arriveY > PITCH.goalTop - 20 && arriveY < PITCH.goalBottom + 20;
    if (ball.shotTeam && gk.seenShot !== ball.shotId) {
      // A new shot: 0.18 s reaction delay before the keeper moves.
      gk.seenShot = ball.shotId;
      gk.react = 0.18;
    }
    if (towardGoal && gk.react <= 0 && gk.dive <= 0) {
      gk.dive = 0.35;
      gk.diveX = lineX;
      gk.diveY = clamp(arriveY, PITCH.goalTop + 10, PITCH.goalBottom - 10);
    }
    if (gk.react > 0 && ball.shotTeam) {
      // Still reacting: hold position.
      slowPlayerDown(gk, dt);
    } else if (gk.dive > 0) {
      steerPlayerToward(gk, gk.diveX, gk.diveY, GK_SPEED, dt, false);
    } else {
      const ty = clamp(arriveY, PITCH.goalTop + 16, PITCH.goalBottom - 16);
      const tx = gk.team === 'bara' ? PITCH.x + 22 : PITCH.right - 22;
      steerPlayerToward(gk, tx, ty, GK_SPEED, dt, false);
    }
    if (!ball.owner && ball.z <= 48) {
      const d = len(gk.x - ball.x, gk.y - ball.y);
      if (d <= 23) {
        const speed = Math.hypot(ball.vx, ball.vy);
        if (ball.shotTeam) state.stats.shotsOnTarget += 1;
        if (speed > 500) {
          ball.vx = -ball.vx * 0.55; ball.vy = -ball.vy * 0.55 + (gk.y > ball.y ? -90 : 90);
          ball.vz = 120; ball.shotTeam = null; ball.noOwn = 0.25;
          gk.savedAt = state.time;
        } else {
          ball.owner = gk; ball.vx = 0; ball.vy = 0; ball.vz = 0; ball.z = 0;
          ball.shotTeam = null; ball.lastPasser = null; ball.passTx = null; ball.passTy = null;
          gk.savedAt = state.time; gk.shotAt = state.time;
        }
      }
    }
    if (ball.owner === gk && state.time - gk.shotAt > 0.8) {
      let bestMate = null; let bestScore = -Infinity;
      for (const m of state.players) {
        if (m.team !== gk.team || m.role === 'gk') continue;
        const open = passLaneIsOpen(state, gk.team, gk.x, gk.y, m.x, m.y) ? 50 : 0;
        const score = open - len(m.x - gk.x, m.y - gk.y) * 0.05;
        if (score > bestScore) { bestScore = score; bestMate = m; }
      }
      if (bestMate) kickTravelingPass(state, gk, bestMate.x, bestMate.y, false);
    }
  }
}

export function updateTeamShapeAndPressing(state, dt) {
  decideAiActions(state, dt);
  const ball = state.ball;
  for (const p of state.players) {
    p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    p.runCooldown = Math.max(0, p.runCooldown - dt);
    p.pressCooldown = Math.max(0, p.pressCooldown - dt);
    p.slow = Math.max(0, p.slow - dt);
    if (p.run > 0) p.run -= dt;
    if (p.press > 0) p.press -= dt;
    const isControlled = state.players[state.controlled] === p && p.team === 'bara';
    if (isControlled && state.phase === 'play') continue; // controls.js moves this one
    if (state.phase === 'celebrate') {
      if (state.scorer && p.team === state.scorer.team && p !== state.scorer && p.role !== 'gk') {
        steerPlayerToward(p, state.scorer.x, state.scorer.y, 60, dt, false);
      } else slowPlayerDown(p, dt);
      integratePlayer(p, dt);
      continue;
    }
    if (state.phase !== 'play') { slowPlayerDown(p, dt); integratePlayer(p, dt); continue; }
    if (p.role === 'gk') {
      // Keeper movement lives in updateGoalkeeperSaves; just integrate here.
      slowPlayerDown(p, dt);
      updatePlayerStamina(state, p, dt);
      integratePlayer(p, dt);
      continue;
    }
    if (p.press > 0 && ball.owner && ball.owner.team !== p.team) {
      steerPlayerToward(p, ball.owner.x, ball.owner.y, SPRINT_SPEED, dt, true);
      if (len(ball.owner.x - p.x, ball.owner.y - p.y) < TACKLE_RANGE + 6 && p.tackleCooldown <= 0) {
        attemptStandingTackle(state, p);
      }
    } else if (ball.owner === p) {
      steerPlayerToward(p, p.tx, p.ty, topSpeedFor(state, p), dt, p.wantSprint && p.stamina >= 15);
    } else if (p.role === 'gk') {
    } else {
      steerPlayerToward(p, p.tx, p.ty, topSpeedFor(state, p), dt, p.wantSprint && p.stamina >= 15);
    }
    if (p.slow > 0) { p.vx *= 0.45; p.vy *= 0.45; }
    updatePlayerStamina(state, p, dt);
    integratePlayer(p, dt);
  }
}

export function topSpeedFor(state, p) {
  let speed = p.sprinting && p.stamina >= 15 ? SPRINT_SPEED : NORMAL_SPEED;
  if (state.ball.owner === p) speed *= CARRY_SLOW;
  if (state.charging && state.players[state.controlled] === p) speed *= 0.65;
  return speed;
}

