// PENDAR screenshot capture (coordinator tooling, NOT part of the entry).
// Serves game/ over localhost and captures the 4 staged shots with headless
// Chrome 158 via puppeteer-core. Also used for interactive play-tests.
import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import puppeteer from '/home/hatch/workspace/chrome/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const REPO = '/home/hatch/workspace/makefun/best-soccer-game-01';
const CHROME = '/usr/bin/google-chrome';
const PORT = 8091;
const shots = [
  { name: '01-cover.jpg', query: 'index.html?shot=cover&seed=17' },
  { name: '02-shot.jpg', query: 'index.html?shot=shot&seed=17' },
  { name: '03-goal.jpg', query: 'index.html?shot=goal&seed=17' },
  { name: '04-fulltime.jpg', query: 'index.html?shot=fulltime&seed=17' },
];

const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: `${REPO}/game`, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((r) => setTimeout(r, 1200));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--no-sandbox', '--disable-dev-shm-usage',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist', '--enable-webgl',
    '--ignore-certificate-errors',
    '--window-size=1280,720',
    '--autoplay-policy=no-user-gesture-required',
  ],
  userDataDir: `/tmp/pendar-chrome-profile-${Date.now()}`,
  defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1 },
});

const results = [];
try {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  page.on('console', (m) => console.log(`[page:${m.type()}]`, m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 500)));
  page.on('request', (r) => { if (!r.url().startsWith(`http://localhost:${PORT}`)) console.log('[external-request]', r.url()); });
  for (const s of shots) {
    const url = `http://localhost:${PORT}/${s.query}`;
    console.log(`capturing ${s.name} <- ${url}`);
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction('window.__shotReady === true', { timeout: 30000 });
    await new Promise((r) => setTimeout(r, 200));
    const path = `${REPO}/screenshots/${s.name}`;
    await page.screenshot({ path, type: 'jpeg', quality: 80 });
    const st = statSync(path);
    const state = await page.evaluate(() => {
      const g = window.__pendar || null;
      return g ? { phase: g.phase, score: g.score, time: +g.time.toFixed(2), extra: g.extra, ball: { x: Math.round(g.ball.x), y: Math.round(g.ball.y), z: Math.round(g.ball.z) }, result: g.result, stats: g.stats, trace: g.sceneTrace || [] } : 'no-state';
    });
    results.push({ name: s.name, bytes: st.size, state });
    console.log(`  -> ${s.name}: ${st.size} bytes, ${JSON.stringify(state)}`);
  }
} finally {
  await browser.close();
  server.kill('SIGTERM');
}

console.log(JSON.stringify(results, null, 2));
const over = results.filter((r) => r.bytes > 262144);
if (over.length) { console.error('OVER 256 KiB:', over.map((r) => r.name).join(', ')); process.exitCode = 1; }
