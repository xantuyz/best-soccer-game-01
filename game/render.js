// All drawing: pitch, stands, players, airborne ball, HUD, overlays.
import { PITCH, formatMatchClock } from './match.js';
import { passLaneIsOpen } from './teams.js';

const NIGHT = '#101D2B';
const STAND = '#243649';
const STAND_DARK = '#1B2C3E';
const GRASS = '#176B58';
const GRASS2 = '#1D7661';
const MARK = '#E9EFDB';
const BARA = '#FF914D';
const BARA_PANTS = '#38283B';
const ARUS = '#6DD8FF';
const ARUS_PANTS = '#153B70';
const GK_BARA = '#F6D66F';
const GK_ARUS = '#D3A4EF';
const BALL_C = '#FFF5D9';
const DETAIL = '#172331';
const DANGER = '#FF6577';
const TAU = Math.PI * 2;

function crowdHash(i) {
  let t = (i * 2654435761) >>> 0;
  t ^= t >>> 15; t = Math.imul(t, 2246822519); t ^= t >>> 13;
  return (t >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawStands(ctx, state) {
  ctx.fillStyle = NIGHT;
  ctx.fillRect(0, 0, 1280, 720);
  for (const band of [{ y: 0, h: 168 }, { y: 592, h: 128 }]) {
    ctx.fillStyle = STAND;
    ctx.fillRect(0, band.y, 1280, band.h);
    ctx.fillStyle = STAND_DARK;
    for (let x = 0; x < 1280; x += 64) {
      ctx.fillRect(x, band.y, 32, band.h);
    }
    ctx.fillStyle = 'rgba(233,239,219,0.16)';
    for (let x = 0; x < 1280; x += 32) {
      ctx.fillRect(x, band.y + band.h - 6, 16, 3);
    }
    const rows = 3;
    for (let r = 0; r < rows; r += 1) {
      for (let i = 0; i < 64; i += 1) {
        const cx = 10 + i * 20 + crowdHash(i * 7 + r * 91) * 8;
        const cy = band.y + 22 + r * 42;
        const standing = state.crowdWave > 0 && crowdHash(i * 13 + r) > 0.45;
        const colors = ['#FF914D', '#6DD8FF', '#F6D66F', '#E9EFDB', '#FF6577'];
        ctx.fillStyle = colors[Math.floor(crowdHash(i + r * 31) * colors.length)];
        ctx.beginPath();
        ctx.arc(cx, cy - (standing ? 10 : 0), standing ? 7 : 5, 0, TAU);
        ctx.fill();
        ctx.fillRect(cx - 4, cy - (standing ? 10 : 0) + 4, 8, standing ? 12 : 8);
      }
    }
    if (state.crowdWave > 0) {
      const a = 0.25 * state.crowdWave;
      ctx.fillStyle = `rgba(246,214,111,${a.toFixed(3)})`;
      ctx.fillRect(0, band.y, 1280, band.h);
    }
  }
  ctx.fillStyle = STAND;
  ctx.fillRect(0, 168, 104, 424);
  ctx.fillRect(1176, 168, 104, 424);
  ctx.fillStyle = STAND_DARK;
  ctx.fillRect(0, 168, 104, 16);
  ctx.fillRect(1176, 168, 104, 16);
  ctx.fillRect(0, 576, 104, 16);
  ctx.fillRect(1176, 576, 104, 16);
}

/** The full pitch: strips, lines, boxes, centre circle, goals and nets. */
export function drawCompleteSoccerPitch(ctx, state) {
  drawStands(ctx, state);
  for (let i = 0; i < 8; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? GRASS : GRASS2;
    ctx.fillRect(PITCH.x + i * (PITCH.w / 8), PITCH.y, PITCH.w / 8 + 1, PITCH.h);
  }
  ctx.strokeStyle = MARK;
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  ctx.beginPath();
  ctx.moveTo(PITCH.cx, PITCH.y);
  ctx.lineTo(PITCH.cx, PITCH.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, PITCH.centerR, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = MARK;
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, 4, 0, TAU);
  ctx.fill();
  for (const left of [true, false]) {
    const bx = left ? PITCH.x : PITCH.right - PITCH.boxDepth;
    ctx.strokeRect(bx, PITCH.cy - PITCH.boxHalf, PITCH.boxDepth, PITCH.boxHalf * 2);
    const sx = left ? PITCH.x + 96 : PITCH.right - 96;
    ctx.beginPath();
    ctx.arc(sx, PITCH.cy, 4, 0, TAU);
    ctx.fill();
  }
  for (const [cx, cy, a0] of [
    [PITCH.x, PITCH.y, 0], [PITCH.right, PITCH.y, Math.PI / 2],
    [PITCH.right, PITCH.bottom, Math.PI], [PITCH.x, PITCH.bottom, -Math.PI / 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 12, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
  drawGoal(ctx, state, true);
  drawGoal(ctx, state, false);
}

function drawGoal(ctx, state, left) {
  const gx = left ? PITCH.x : PITCH.right;
  const dir = left ? -1 : 1;
  const shake = state.netShake > 0 ? Math.sin(state.step * 0.9) * 3 * state.netShake : 0;
  ctx.fillStyle = 'rgba(233,239,219,0.10)';
  ctx.fillRect(Math.min(gx, gx + dir * 30), PITCH.goalTop, 30, PITCH.goalBottom - PITCH.goalTop);
  ctx.strokeStyle = 'rgba(233,239,219,0.55)';
  ctx.lineWidth = 1;
  for (let y = PITCH.goalTop; y <= PITCH.goalBottom; y += 12) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx + dir * 30 + shake, y);
    ctx.stroke();
  }
  for (let i = 0; i <= 3; i += 1) {
    const x = gx + dir * (i * 10) + shake * (i / 3);
    ctx.beginPath();
    ctx.moveTo(x, PITCH.goalTop);
    ctx.lineTo(x, PITCH.goalBottom);
    ctx.stroke();
  }
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(gx, PITCH.goalTop);
  ctx.lineTo(gx, PITCH.goalBottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(gx, PITCH.goalTop);
  ctx.lineTo(gx + dir * 30, PITCH.goalTop);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(gx, PITCH.goalBottom);
  ctx.lineTo(gx + dir * 30, PITCH.goalBottom);
  ctx.stroke();
}

function drawPlayer(ctx, state, p) {
  const controlled = state.players[state.controlled] === p && p.team === 'bara';
  ctx.fillStyle = 'rgba(16,29,43,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 13, 15, 5, 0, 0, TAU);
  ctx.fill();
  if (controlled) {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 20, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 30);
    ctx.lineTo(p.x - 6, p.y - 22);
    ctx.lineTo(p.x + 6, p.y - 22);
    ctx.closePath();
    ctx.fill();
  }
  const jersey = p.role === 'gk' ? (p.team === 'bara' ? GK_BARA : GK_ARUS) : (p.team === 'bara' ? BARA : ARUS);
  const pants = p.team === 'bara' ? BARA_PANTS : ARUS_PANTS;
  ctx.fillStyle = pants;
  ctx.beginPath();
  ctx.arc(p.x, p.y + 7, 10, 0, TAU);
  ctx.fill();
  ctx.fillStyle = jersey;
  ctx.beginPath();
  ctx.arc(p.x, p.y - 1, 13, 0, TAU);
  ctx.fill();
  if (p.team === 'bara' && p.role !== 'gk') {
    ctx.strokeStyle = '#FFE9C9';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(p.x - 9, p.y - 8);
    ctx.lineTo(p.x + 9, p.y + 4);
    ctx.stroke();
  }
  if (p.team === 'arus' && p.role !== 'gk') {
    ctx.fillStyle = '#153B70';
    ctx.fillRect(p.x - 10, p.y - 12, 20, 6);
  }
  ctx.fillStyle = '#E8B98A';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 13, 6, 0, TAU);
  ctx.fill();
  if (state.phase === 'celebrate' && state.scorer === p) {
    ctx.strokeStyle = jersey;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(p.x - 10, p.y - 6);
    ctx.lineTo(p.x - 16, p.y - 26);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x + 10, p.y - 6);
    ctx.lineTo(p.x + 16, p.y - 26);
    ctx.stroke();
  }
  if (p.role === 'gk' && p.dive > 0) {
    ctx.strokeStyle = jersey;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + (p.diveY > p.y ? 14 : -14), p.y - 6);
    ctx.stroke();
  }
}

/** Players, aim line, chevron, airborne ball, shadow, trail. */
export function drawPlayersAndAirborneBall(ctx, state) {
  const ball = state.ball;
  // Aim line and pass target, while Bara has the ball in open play.
  if (state.phase === 'play' && ball.owner && ball.owner.team === 'bara') {
    const open = passLaneIsOpen(state, 'bara', ball.owner.x, ball.owner.y, state.aim.x, state.aim.y);
    ctx.save();
    ctx.strokeStyle = open ? MARK : DANGER;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(ball.owner.x, ball.owner.y);
    ctx.lineTo(state.aim.x, state.aim.y);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = open ? MARK : DANGER;
    ctx.beginPath();
    ctx.arc(state.aim.x, state.aim.y, 5, 0, TAU);
    ctx.fill();
    // Chevron for the active third-runner.
    for (const p of state.players) {
      if (p.team === 'bara' && p.run > 0) {
        const ang = Math.atan2(p.runY - p.y, p.runX - p.x);
        const cx = p.x + Math.cos(ang) * 26; const cy = p.y + Math.sin(ang) * 26;
        ctx.fillStyle = MARK;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 10, cy + Math.sin(ang) * 10);
        ctx.lineTo(cx + Math.cos(ang + 2.6) * 10, cy + Math.sin(ang + 2.6) * 10);
        ctx.lineTo(cx + Math.cos(ang - 2.6) * 10, cy + Math.sin(ang - 2.6) * 10);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = MARK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 20, 0, TAU);
        ctx.stroke();
      }
    }
  }
  for (const p of state.players) drawPlayer(ctx, state, p);
  ctx.fillStyle = 'rgba(255,245,217,0.45)';
  for (let i = 0; i < ball.trail.length; i += 1) {
    const t = ball.trail[i];
    ctx.beginPath();
    ctx.arc(t.x, t.y, 3 + i, 0, TAU);
    ctx.fill();
  }
  const shadowScale = Math.max(0.4, 1 - ball.z / 220);
  ctx.fillStyle = 'rgba(16,29,43,0.4)';
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + 5, 8 * shadowScale, 3 * shadowScale, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = BALL_C;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y - ball.z, 6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = DETAIL;
  ctx.beginPath();
  ctx.arc(ball.x - 1, ball.y - ball.z - 1, 2.5, 0, TAU);
  ctx.fill();
  if (state.charging && ball.owner) {
    const o = ball.owner;
    ctx.fillStyle = 'rgba(16,29,43,0.7)';
    ctx.fillRect(o.x - 24, o.y - 46, 48, 8);
    ctx.fillStyle = state.charge > 0.4 ? DANGER : '#F6D66F';
    ctx.fillRect(o.x - 23, o.y - 45, 46 * (state.charge / 0.55), 6);
  }
}

/** Scoreboard, clock, stamina bar, and hints — fixed HUD positions. */
export function drawScoreboardAndClock(ctx, state) {
  ctx.fillStyle = 'rgba(23,35,49,0.92)';
  roundRect(ctx, 210, 18, 860, 118, 14);
  ctx.fill();
  ctx.strokeStyle = '#2E4A63';
  ctx.lineWidth = 2;
  roundRect(ctx, 210, 18, 860, 118, 14);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = BARA;
  ctx.font = '700 34px Arial, Helvetica, sans-serif';
  ctx.fillText('BARA', 385, 55);
  ctx.fillStyle = ARUS;
  ctx.fillText('ARUS', 895, 55);
  ctx.fillStyle = '#FF914D';
  ctx.beginPath();
  ctx.arc(272, 55, 7, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 14px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ANDA', 282, 56);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 76px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${state.score.bara} – ${state.score.arus}`, 640, 72);
  ctx.fillStyle = MARK;
  ctx.font = '700 36px Arial, Helvetica, sans-serif';
  ctx.fillText(formatMatchClock(state), 640, 116);
  const p = state.players[state.controlled];
  const roleName = { gk: 'Kiper', df: 'Bek', mf: 'Gelandang', fw: 'Penyerang' }[p.role];
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${roleName} Bara #${p.num}`, 104, 610);
  ctx.fillStyle = 'rgba(23,35,49,0.85)';
  ctx.fillRect(104, 620, 220, 16);
  ctx.fillStyle = p.stamina < 15 ? DANGER : '#7BD88A';
  ctx.fillRect(106, 622, 216 * (p.stamina / 100), 12);
  ctx.strokeStyle = '#E9EFDB';
  ctx.lineWidth = 1;
  ctx.strokeRect(104, 620, 220, 16);
  ctx.fillStyle = MARK;
  ctx.font = '700 23px Arial, Helvetica, sans-serif';
  ctx.fillText('J UMPAN · K TEMBAK · E LARI', 360, 639);
  ctx.font = '400 18px Arial, Helvetica, sans-serif';
  ctx.fillText('WASD GERAK · SHIFT SPRINT · Q GANTI · E TEKAN · M SUARA', 360, 671);
  ctx.fillStyle = 'rgba(23,35,49,0.85)';
  roundRect(ctx, 1180, 660, 44, 44, 8);
  ctx.fill();
  roundRect(ctx, 1228, 660, 44, 44, 8);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('II', 1202, 683);
  ctx.fillText(state.muted ? '✕' : '♪', 1250, 683);
  state.ui = {
    pause: { x: 1180, y: 660, w: 44, h: 44 },
    sound: { x: 1228, y: 660, w: 44, h: 44 },
  };
  if (state.shotName === 'cover') {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 26px Arial, Helvetica, sans-serif';
    ctx.fillText('PANCING · UMPAN · TEMBUS', 640, 700);
  }
}

function drawButton(ctx, label, x, y, w, h) {
  ctx.fillStyle = '#FF914D';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.fillStyle = '#172331';
  ctx.font = '700 26px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  return { x, y, w, h };
}

export function drawTitleScreen(ctx, state) {
  ctx.fillStyle = 'rgba(16,29,43,0.78)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FF914D';
  ctx.font = '700 96px Arial, Helvetica, sans-serif';
  ctx.fillText('PENDAR', 640, 240);
  ctx.fillStyle = MARK;
  ctx.font = '700 34px Arial, Helvetica, sans-serif';
  ctx.fillText('Jalur Ketiga — Bara Jingga vs Arus Biru', 640, 300);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '400 22px Arial, Helvetica, sans-serif';
  ctx.fillText('Sepak bola 5 lawan 5. Pancing beknya, perintahkan lari, tembus lewat jalur ketiga.', 640, 350);
  ctx.fillText('WASD gerak · Mouse bidik · J umpan · K tembak · L lambung · E lari/tekan · Q ganti', 640, 388);
  if (state.best.wins > 0) {
    ctx.fillStyle = '#F6D66F';
    ctx.font = '700 20px Arial, Helvetica, sans-serif';
    ctx.fillText(`Kemenangan tersimpan: ${state.best.wins} · Rangkaian operan terbaik: ${state.best.streak}`, 640, 424);
  }
  const btn = drawButton(ctx, 'MAIN', 540, 460, 200, 64);
  state.ui = { ...(state.ui || {}), main: btn };
  ctx.fillStyle = '#E9EFDB';
  ctx.font = '400 18px Arial, Helvetica, sans-serif';
  ctx.fillText('atau tekan Enter', 640, 556);
}

export function drawPausedScreen(ctx, state) {
  ctx.fillStyle = 'rgba(16,29,43,0.72)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 64px Arial, Helvetica, sans-serif';
  ctx.fillText('JEDA', 640, 300);
  ctx.font = '400 24px Arial, Helvetica, sans-serif';
  ctx.fillText('Istirahat sejenak — pertandingan menunggu.', 640, 350);
  const btn = drawButton(ctx, 'LANJUT', 540, 400, 200, 64);
  state.ui = { ...(state.ui || {}), resume: btn };
}

export function drawGoalBanner(ctx, state) {
  ctx.fillStyle = 'rgba(255,145,77,0.95)';
  roundRect(ctx, 490, 178, 300, 64, 12);
  ctx.fill();
  ctx.fillStyle = '#172331';
  ctx.font = '700 44px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GOL!', 640, 211);
}

/** Full-time panel: big score, result, and three real stats. */
export function drawFullTimeResults(ctx, state) {
  ctx.fillStyle = 'rgba(16,29,43,0.55)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = 'rgba(23,35,49,0.96)';
  roundRect(ctx, 340, 150, 600, 420, 18);
  ctx.fill();
  ctx.strokeStyle = '#2E4A63';
  ctx.lineWidth = 2;
  roundRect(ctx, 340, 150, 600, 420, 18);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 30px Arial, Helvetica, sans-serif';
  ctx.fillText('SELESAI', 640, 196);
  ctx.font = '700 84px Arial, Helvetica, sans-serif';
  ctx.fillText(`${state.score.bara} – ${state.score.arus}`, 640, 268);
  ctx.fillStyle = state.result === 'MENANG' ? '#7BD88A' : state.result === 'KALAH' ? DANGER : MARK;
  ctx.font = '700 48px Arial, Helvetica, sans-serif';
  ctx.fillText(state.result || '', 640, 336);
  ctx.fillStyle = MARK;
  ctx.font = '400 24px Arial, Helvetica, sans-serif';
  const passPct = state.stats.passes > 0 ? Math.round((state.stats.passesOk / state.stats.passes) * 100) : 0;
  ctx.fillText(`Tembakan tepat sasaran: ${state.stats.shotsOnTarget}`, 640, 396);
  ctx.fillText(`Umpan berhasil: ${state.stats.passesOk}/${state.stats.passes} (${passPct}%)`, 640, 428);
  ctx.fillText(`Rangkaian operan terpanjang: ${state.stats.bestStreak}`, 640, 460);
  const btn = drawButton(ctx, 'MAIN LAGI', 530, 492, 220, 56);
  state.ui = { ...(state.ui || {}), again: btn };
}
