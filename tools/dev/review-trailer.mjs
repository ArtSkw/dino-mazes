// Dev-only: frame strips of the trailer moments (intro entrance, "Szukajmy!" →
// maze, solve → reward → collection) for review on contact sheets.
// node tools/dev/review-trailer.mjs <url> <outDir> <w> <h> [moments=intro,reveal,solve]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [,, url = 'http://localhost:5300/?test', out = '/tmp/dino-trailer', w = '1180', h = '820', which = 'intro,reveal,solve'] = process.argv;
const moments = new Set(which.split(','));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
// Slow motion: Phaser's tweens, timers and sprite animations (and CSS
// animations) run at SLOW × real time during a strip, so frames land every few
// game milliseconds however slow a screenshot is. Game time = real time × SLOW.
const SLOW = 0.04;
const setSlow = (f) => page.evaluate((f) => {
  const g = window.__dino.game;
  const sc = g.scene.getScene('game');
  sc.tweens.timeScale = f;
  sc.time.timeScale = f;
  g.anims.globalTimeScale = f;
  for (const a of document.getAnimations()) a.playbackRate = f;
}, f);
const strip = async (name, total, step, action) => {
  await setSlow(SLOW);
  if (action) await action();
  const t0 = Date.now();
  let next = 0;
  while (next <= total) {
    const t = Math.round((Date.now() - t0) * SLOW);
    if (t >= next) {
      await page.screenshot({ path: `${out}/${name}-${String(t).padStart(4, '0')}.png`, scale: 'css' });
      next = t + step;
    } else await page.waitForTimeout((next - t) / SLOW);
  }
  await setSlow(1);
};
const run = (ms) => page.waitForTimeout(ms);
await page.goto(url);
await page.waitForFunction(() => window.__dino?.ctrl?.state?.screen === 'welcome', null, { timeout: 30000 });
await page.waitForTimeout(1200);
const play = () => page.getByRole('button', { name: /^(Graj|Play)$/ }).click({ force: true });
const go = () => page.getByRole('button', { name: /Szukajmy|Let's look/ }).click({ force: true });
if (moments.has('intro')) await strip('a-intro', 1100, 60, play); else { await play(); await run(1400); }
await page.waitForTimeout(800);
if (moments.has('reveal')) await strip('b-reveal', 1400, 50, go); else { await go(); await run(1600); }
if (moments.has('solve')) {
  const dirs = await page.evaluate(() => { const c = window.__dino.ctrl; const m = c.state.maze;
    const pos = (id) => id === m.entranceNode ? m.entrance.outside : { x: (id % m.width) + 0.5, y: Math.floor(id / m.width) + 0.5 };
    const nodes = [m.entranceNode, ...m.metrics.solution]; const o = [];
    for (let i = 1; i < nodes.length; i++) { const a = pos(nodes[i-1]), b = pos(nodes[i]); const dx = b.x - a.x, dy = b.y - a.y;
      o.push(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp')); } return o; });
  await page.locator('.play-surface').focus();
  for (const d of dirs.slice(0, -1)) await page.keyboard.press(d);
  await page.waitForTimeout(500);
  // The controller's safety net is a real-time 6 s timeout: in slow motion it would end the
  // ceremony early, so it is cleared right after the solve (capture only).
  await strip('c-solve', 7600, 200, async () => {
    await page.keyboard.press(dirs[dirs.length - 1]);
    await page.evaluate(() => window.clearTimeout(window.__dino.ctrl.celebrationGuard));
  });
}
console.log(errs.join('\n') || 'no page errors');
await browser.close();
