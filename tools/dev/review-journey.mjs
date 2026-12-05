// Dev-only: the reward journey's HTML half (act 2), the banner on the board,
// "Kolejna przygoda" lower right, the chest at rest and the collection's life.
// Drives act 2 directly through window.__dino.ui (the scene may not call it yet).
// Usage: node tools/dev/review-journey.mjs [url] [outDir] [WxH] [reduced]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [url = 'http://localhost:5300/?test', out = '/tmp/dino-shots/journey', size = '1180x820', reduced = ''] = process.argv.slice(2);
const [W, H] = size.split('x').map(Number);
mkdirSync(out, { recursive: true });
const tag = `${W}x${H}${reduced ? '-rm' : ''}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2, reducedMotion: reduced ? 'reduce' : 'no-preference' });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(url);
await page.waitForFunction(() => window.__dino?.ctrl?.state?.screen === 'welcome', null, { timeout: 30000 });
await page.getByRole('button', { name: /^(Graj|Graj dalej)$/ }).click({ force: true });
await page.waitForFunction(() => ['intro', 'play'].includes(window.__dino.ctrl.state.screen));
if ((await page.evaluate(() => window.__dino.ctrl.state.screen)) === 'intro') await page.getByRole('button', { name: 'Szukajmy!' }).click({ force: true });
await page.waitForFunction(() => window.__dino.ctrl.state.screen === 'play');
await page.waitForTimeout(1200);
// Solve by keyboard.
const dirs = await page.evaluate(() => {
  const m = window.__dino.ctrl.state.maze;
  const pos = (id) => (id === m.entranceNode ? m.entrance.outside : { x: (id % m.width) + 0.5, y: Math.floor(id / m.width) + 0.5 });
  const nodes = [m.entranceNode, ...m.metrics.solution];
  const o = [];
  for (let i = 1; i < nodes.length; i++) {
    const a = pos(nodes[i - 1]), b = pos(nodes[i]);
    const dx = b.x - a.x, dy = b.y - a.y;
    o.push(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : dy > 0 ? 'ArrowDown' : 'ArrowUp');
  }
  return o;
});
await page.locator('.play-surface').focus();
for (const k of dirs) await page.keyboard.press(k);
await page.waitForFunction(() => window.__dino.ctrl.state.screen === 'reward', null, { timeout: 20000 });
await page.waitForTimeout(1500);
// The scene may already have opened act 2 by itself: close it to start from the solved maze.
if (await page.evaluate(() => window.__dino.ctrl.state.overlay)) {
  await page.screenshot({ path: `${out}/${tag}-0-scene-journey.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
}
await page.screenshot({ path: `${out}/${tag}-1-reward.png` });

// The banner on the board (repeat-find words, and the new-treasure words).
await page.evaluate(() => window.__dino.ui.celebrationBanner({ treasureId: window.__dino.ctrl.state.session.treasureId, firstFind: true }, 1500));
await page.waitForTimeout(450);
await page.screenshot({ path: `${out}/${tag}-2-banner.png` });
await page.waitForTimeout(1500);

// Friend frames from the loaded atlas (what the scene hands over).
await page.evaluate(() => {
  const d = window.__dino;
  const id = d.ctrl.state.session.characterId;
  const tex = d.game.textures;
  const grab = (name) => {
    for (const key of tex.getTextureKeys()) {
      if (!key.startsWith(`char-${id}`)) continue;
      const t = tex.get(key);
      if (!t.has(name)) continue;
      const f = t.get(name);
      const c = document.createElement('canvas');
      c.width = f.realWidth;
      c.height = f.realHeight;
      const ss = f.data?.spriteSourceSize ?? { x: 0, y: 0 };
      c.getContext('2d').drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, f.trimmed ? ss.x : 0, f.trimmed ? ss.y : 0, f.cutWidth, f.cutHeight);
      return c.toDataURL('image/webp');
    }
    return '';
  };
  d.ui.setFriendFrames({ id, idle: grab('idle-00'), blink: grab('idle-04'), cheer: grab('celebration-28'), cheer2: grab('celebration-29'), content: grab('celebration-31') });
});

// Act 2 from the middle of the board, restarted for each sample (a screenshot takes longer than a beat).
const startJourney = () => page.evaluate(() => {
  const d = window.__dino;
  d.ctrl.closeOverlay();
  const b = d.ctrl.state.layout.board;
  const size = Math.min(window.innerWidth * 0.3, window.innerHeight * 0.24);
  d.ui.rewardJourney({ treasureId: d.ctrl.state.session.treasureId, from: { x: b.x + b.w / 2, y: b.y + b.h * 0.42, size } });
});
for (const ms of reduced ? [100, 900] : [60, 200, 420, 600, 760, 1000, 1200, 1420, 1500, 1620, 1800, 2600]) {
  await startJourney();
  await page.waitForTimeout(ms);
  await page.screenshot({ path: `${out}/${tag}-3-act2-${String(ms).padStart(4, '0')}.png` });
}
await page.waitForTimeout(2500);
const finished = await page.evaluate(() => {
  const n = document.querySelector('.collection-next');
  const r = n.getBoundingClientRect();
  return { title: document.getElementById('collection-title').textContent, next: n.hidden ? null : [r.x, r.y, r.width, r.height].map(Math.round), overlay: window.__dino.ctrl.state.overlay };
});
// ✕ folds it back into the chest.
await page.keyboard.press('Escape');
await page.waitForTimeout(120);
await page.screenshot({ path: `${out}/${tag}-4-closing.png` });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/${tag}-5-closed.png` });

// An ordinary open, out of the chest on its button.
await page.getByRole('button', { name: 'Moje skarby' }).click({ force: true });
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/${tag}-6-open-200.png` });
await page.waitForTimeout(1400);
await page.screenshot({ path: `${out}/${tag}-7-open.png` });
// A hidden nest: "not yet".
await page.evaluate(() => document.querySelector('.slot:not(.found)')?.click());
await page.waitForTimeout(120);
await page.screenshot({ path: `${out}/${tag}-8-notyet.png` });
await page.keyboard.press('Escape');
await page.waitForTimeout(500);
// Settings: the trial switch.
await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/${tag}-9-settings.png` });
console.log(JSON.stringify({ finished }));
console.log(errors.join('\n') || 'no errors');
await browser.close();
