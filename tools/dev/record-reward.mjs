// Dev-only: a real-time video of a quest (intro → maze → solve → reward journey → collection)
// for the owner's review. node tools/dev/record-reward.mjs <url> <outDir> <w> <h>
import { chromium } from '@playwright/test';
import { mkdirSync, renameSync } from 'node:fs';
const [,, url = 'http://localhost:5300/?test', out = '/tmp/dino-video', w = '1180', h = '820'] = process.argv;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const size = { width: +w, height: +h };
const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1, recordVideo: { dir: out, size } });
const page = await context.newPage();
await page.goto(url);
await page.waitForFunction(() => window.__dino?.ctrl?.state?.screen === 'welcome', null, { timeout: 30000 });
await page.waitForTimeout(1500);
await page.getByRole('button', { name: /^(Graj|Play)$/ }).click({ force: true });
await page.waitForTimeout(2200);
await page.getByRole('button', { name: /Szukajmy|Let's look/ }).click({ force: true });
await page.waitForTimeout(2600);
const dirs = await page.evaluate(() => { const c = window.__dino.ctrl; const m = c.state.maze;
  const pos = (id) => id === m.entranceNode ? m.entrance.outside : { x: (id % m.width) + 0.5, y: Math.floor(id / m.width) + 0.5 };
  const nodes = [m.entranceNode, ...m.metrics.solution]; const o = [];
  for (let i = 1; i < nodes.length; i++) { const a = pos(nodes[i-1]), b = pos(nodes[i]); const dx = b.x - a.x, dy = b.y - a.y;
    o.push(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp')); } return o; });
await page.locator('.play-surface').focus();
// A child draws slowly; the keyboard is only the capture's hand. The focus ring is dropped
// before the solve (a touch never shows it).
for (const d of dirs.slice(0, -1)) { await page.keyboard.press(d); await page.waitForTimeout(140); }
await page.evaluate(() => document.querySelector('.play-surface')?.classList.add('no-ring'));
await page.addStyleTag({ content: '.play-surface.no-ring:focus-visible{outline:none!important}' });
await page.keyboard.press(dirs[dirs.length - 1]);
await page.waitForTimeout(9000);
const video = page.video();
await context.close();
const path = await video.path();
renameSync(path, `${out}/reward-${w}x${h}.webm`);
console.log(`${out}/reward-${w}x${h}.webm`);
await browser.close();
