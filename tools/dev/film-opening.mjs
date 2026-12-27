// Dev-only: films an opening frame by frame on the game's own clock (a busy machine drops nothing).
//   node tools/dev/film-opening.mjs '<url>?test&opening=hill' <out folder> [width] [height] [from ms] [to ms] [fps] [scale]
// Every timer, requestAnimationFrame and CSS/Web animation follows one fake clock. The time in the
// file names starts at the tap. TIMES=0,900 keeps only those moments; SAVE=<json> starts from that
// save; REDUCED=1 asks for calm motion; EVAL=<js> prints a value from the page at the end.
// CHROME=<binary> films with that browser (real graphics).
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [url, out, vw = '1180', vh = '820', from = '0', to = '9000', fps = '30', scale = '2'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.CHROME
  ? { executablePath: process.env.CHROME, args: ['--headless=new', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'], ignoreDefaultArgs: ['--headless', '--disable-gpu'] }
  : {});
const page = await browser.newPage({ viewport: { width: +vw, height: +vh }, deviceScaleFactor: +scale, reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference', hasTouch: true });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`); });
page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
await page.addInitScript((save) => {
  if (save) localStorage.setItem('dino-mazes:save', save);
  // Nothing is left to chance: the same leaves and blinks in every film.
  let s = 7;
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
}, process.env.SAVE ?? '');
await page.clock.install({ time: new Date('2026-12-27T12:00:00') });
await page.goto(url);
await page.waitForFunction(() => window.__dino?.ctrl?.state?.screen === 'welcome' || window.__dino?.ctrl?.state?.awaitingTap, null, { timeout: 60000 });
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => undefined))));
await page.clock.pauseAt(new Date('2026-12-27T13:00:00'));
await page.evaluate(() => {
  const seen = new Map();
  window.__hold = () => {
    const now = performance.now();
    for (const a of document.getAnimations()) {
      if (!seen.has(a)) { seen.set(a, now); a.pause(); }
      const t = now - seen.get(a);
      const end = a.effect?.getComputedTiming().endTime ?? Infinity;
      if (t >= end) a.finish(); else a.currentTime = t;
    }
  };
});
await page.screenshot({ path: `${out}/start.png` });
if (await page.evaluate(() => window.__dino.ctrl.state.awaitingTap)) await page.evaluate(() => document.querySelector('.tap-start').click());
const dt = 1000 / +fps;
const steps = Math.max(1, Math.round(dt / (1000 / 60)));
const shots = process.env.TIMES?.split(',').map(Number);
let n = 0;
let clock = 0;
for (let t = 0, i = 0; t <= +to; i++, t = i * dt) {
  // Whole milliseconds only, and none lost: the clock would round every step up.
  if (i) for (let k = 1; k <= steps; k++) {
    const next = Math.round((i - 1 + k / steps) * dt);
    await page.clock.runFor(next - clock);
    clock = next;
    await page.evaluate(() => window.__hold());
  }
  else await page.evaluate(() => window.__hold());
  if (t < +from || (shots && !shots.some((s) => Math.abs(s - t) < dt / 2))) continue;
  await page.screenshot({ path: `${out}/${String(n++).padStart(4, '0')}-${String(Math.round(t)).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 92 });
}
if (process.env.EVAL) console.log(JSON.stringify(await page.evaluate(process.env.EVAL)));
console.log(`${n} frames`, errors.length ? errors.join('\n') : 'no errors');
await browser.close();
