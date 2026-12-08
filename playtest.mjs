// PENDAR interactive play-test (coordinator tooling, NOT part of the entry).
// Loads the real game (no ?shot=), drives it with keyboard/mouse, and checks the
// rules end to end: start, move, pass, shoot, pause, restart, full-time + golden goal.
import { spawn } from 'node:child_process';
import puppeteer from '/home/hatch/workspace/chrome/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const REPO = '/home/hatch/workspace/makefun/best-soccer-game-01';
const PORT = 8092;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: `${REPO}/game`, stdio: ['ignore', 'pipe', 'pipe'] });
await sleep(1200);
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--ignore-certificate-errors', '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required'],
  userDataDir: `/tmp/pendar-playtest-${Date.now()}`,
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
});
try {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('request', (r) => { if (!r.url().startsWith(`http://localhost:${PORT}`) && !r.url().startsWith('data:')) errors.push(`external request: ${r.url()}`); });
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'load', timeout: 30000 });
  await sleep(500);
  const snap = () => page.evaluate(() => {
    const g = window.__pendar;
    return g ? { phase: g.phase, time: +g.time.toFixed(2), score: { ...g.score }, extra: g.extra, result: g.result, stats: { ...g.stats }, ballOwner: g.ball.owner ? `${g.ball.owner.team}#${g.ball.owner.num}` : 'none', ball: { x: Math.round(g.ball.x), y: Math.round(g.ball.y), z: Math.round(g.ball.z) }, ctrl: g.controlled } : null;
  });

  let s = await snap();
  check('title screen shows', s && s.phase === 'title', JSON.stringify(s));
  await page.keyboard.press('Enter');
  await sleep(1500);
  s = await snap();
  check('Enter starts the match', s && s.phase === 'play' && s.ballOwner === 'bara#5', JSON.stringify(s));
  // Charged shot first, while the kickoff carrier still owns the ball:
  // aim at the far goal, hold K briefly, release.
  await page.mouse.move(1176, 400);
  await page.keyboard.down('KeyK');
  await sleep(500);
  await page.keyboard.up('KeyK');
  await sleep(1200);
  s = await snap();
  check('K charged shot fires', s.stats.shots >= 1, `shots=${s.stats.shots}`);
  // Restart the match from pause so the pass test starts from a fresh kickoff.
  await page.keyboard.press('KeyP');
  await sleep(800);
  s = await snap();
  check('P pauses (before restart)', s.phase === 'paused', s.phase);
  await page.keyboard.press('KeyR');
  await sleep(1200);
  s = await snap();
  check('R restarts from pause', s.phase === 'play' && s.time < 2 && s.score.bara === 0 && s.score.arus === 0, JSON.stringify(s));
  // Pass immediately, right after kickoff while defenders are far: aim at the
  // midfielder (470,290) and press J.
  await page.mouse.move(470, 290);
  await page.keyboard.press('KeyJ');
  await sleep(2000);
  s = await snap();
  check('J pass counted', s.stats.passes >= 1, `passes=${s.stats.passes}`);
  check('J pass received by a teammate', s.stats.passesOk >= 1, `passesOk=${s.stats.passesOk}`);
  const t0 = s.time;
  await sleep(2000);
  s = await snap();
  check('clock advances in play', s.time > t0, `t ${t0} -> ${s.time}`);
  // Switch to the ball (Q), then move right with D.
  await page.keyboard.press('KeyQ');
  await sleep(800);
  // Move with D: the controlled player dribbles right (short hold so the
  // ball stays in play).
  const px0 = await page.evaluate(() => { const g = window.__pendar; return Math.round(g.players[g.controlled].x); });
  await page.keyboard.down('KeyD');
  await sleep(900);
  await page.keyboard.up('KeyD');
  const px1 = await page.evaluate(() => { const g = window.__pendar; return Math.round(g.players[g.controlled].x); });
  check('WASD moves the controlled player right', px1 > px0, `player x ${px0} -> ${px1}`);
  // Pause with P, resume with P.
  await page.keyboard.press('KeyP');
  await sleep(800);
  s = await snap();
  check('P pauses', s.phase === 'paused', s.phase);
  const tp = s.time;
  await sleep(1200);
  s = await snap();
  check('clock frozen while paused', s.time === tp, `t=${s.time}`);
  await page.keyboard.press('KeyP');
  await sleep(800);
  s = await snap();
  check('P resumes', s.phase === 'play', s.phase);
  // Mute toggle (wait a frame for the key to be consumed).
  await page.keyboard.press('KeyM');
  await sleep(800);
  s = await page.evaluate(() => window.__pendar.muted);
  check('M toggles sound', s === true, `muted=${s}`);
  await page.keyboard.press('KeyM');
  // Fast-forward to full time: tied game -> golden goal, then SERI.
  await page.evaluate(() => { const g = window.__pendar; g.score.bara = 1; g.score.arus = 1; g.time = 89.5; });
  await sleep(2500);
  s = await snap();
  check('tied at 90:00 goes to golden goal', s.extra === true && s.phase === 'play', JSON.stringify({ extra: s.extra, phase: s.phase }));
  await page.evaluate(() => { const g = window.__pendar; g.extraTime = 19.6; });
  await sleep(2000);
  s = await snap();
  check('golden goal expires -> SERI full-time', s.phase === 'over' && s.result === 'SERI', JSON.stringify({ phase: s.phase, result: s.result }));
  // Enter on the results screen starts a new match.
  await page.keyboard.press('Enter');
  await sleep(1200);
  s = await snap();
  check('Enter on results restarts', s.phase === 'play' && s.score.bara === 0 && s.score.arus === 0, JSON.stringify(s));
  // Losing full-time: set Arus ahead and run the clock out.
  await page.evaluate(() => { const g = window.__pendar; g.score.bara = 0; g.score.arus = 2; g.time = 89.5; });
  await sleep(2500);
  s = await snap();
  check('losing full-time -> KALAH', s.phase === 'over' && s.result === 'KALAH', JSON.stringify({ phase: s.phase, result: s.result }));
  // R restarts from the results screen.
  await page.keyboard.press('KeyR');
  await sleep(1200);
  s = await snap();
  check('R restarts from results', s.phase === 'play' && s.score.bara === 0, JSON.stringify(s));
  check('no page errors or external requests', errors.length === 0, errors.join(' | ').slice(0, 400));
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exitCode = 1;
