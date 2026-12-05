// Dev-only: the pilot friend's painted breakdowns and awe in motion
// (docs/TRAILER_POLISH.md §2.1 C2, §4b A1/A6), captured frame by frame at
// 30 fps at corner size. The game loop is put to sleep and stepped by hand in
// 33.3 ms steps, so every capture is exactly one game frame (no dropped or
// doubled frames from the screenshot cost). Writes <out>/<clip>/NNN.png and a
// frames.json per clip (frame name, eyelid layer, scale vs rest), then the
// contact sheets are built with tools/dev/pilot-sheet.py.
// Clips: wave, celebration (cheer, hold, back to the plate), awe from the
// plate, and the reveal: cheer, then awe at 1.5 s (arms come down into awe).
// Usage: node tools/dev/review-pilot.mjs [url] [outDir] [friend]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const [url = 'http://localhost:5311/?test', out = '/tmp/dino-shots/pilot', friend = 'tiny'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const QUEST = { bill: 'bill-nut', tiny: 'tiny-shell', mazu: 'mazu-stone', rocky: 'rocky-flower', giganto: 'giganto-berries' };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await page.goto(url);
await page.waitForFunction(() => window.__dino?.ctrl?.state?.screen === 'welcome', null, { timeout: 30000 });
await page.evaluate(([id, q]) => {
  const d = window.__dino;
  const save = d.store.get();
  const giganto = id === 'giganto';
  d.store.commit({ ...save, introDone: true, totalCompleted: 5, questBag: [q], recentQuestIds: [], activeSession: undefined, collection: {},
    gigantoUnlocked: giganto, ordinaryCompletionsSinceGiganto: giganto ? 5 : 0, langChosen: true });
  d.store.flush();
}, [friend, QUEST[friend]]);
await page.reload();
await page.waitForFunction(() => window.__dino?.ctrl?.state?.screen === 'welcome', null, { timeout: 30000 });
await page.getByRole('button', { name: /^(Graj|Play|Graj dalej|Continue)$/ }).click({ force: true });
await page.waitForTimeout(2500);
await page.getByRole('button', { name: /Szukajmy|Let's look/ }).click({ force: true });
await page.waitForFunction(
  (id) => {
    const s = window.__dino.game.scene.scenes.find((x) => x.companion !== undefined);
    return s?.companion?.currentTier === 'corner' && ['wave', 'more'].every((g) => s.textures.exists(`char-${id}-${g}`));
  },
  friend,
  { timeout: 30000 },
);
await page.waitForTimeout(2500);

// Freeze the loop; from here on the game advances only in our steps.
const clip = await page.evaluate(() => {
  const game = window.__dino.game;
  const scene = game.scene.scenes.find((s) => s.companion !== undefined);
  game.loop.sleep();
  window.__pilot = { game, scene, t: game.loop.time };
  const s = scene.companion.sprite;
  // The frame's box on screen (origin at the pinned base), widened for the arms-up poses.
  const rect = game.canvas.getBoundingClientRect();
  const cam = scene.cameras.main;
  const k = (rect.width / game.scale.width) * cam.zoom;
  const w = s.displayWidth * k;
  const h = s.displayHeight * k;
  const left = rect.left + (s.x - cam.scrollX) * k - s.originX * w;
  const top = rect.top + (s.y - cam.scrollY) * k - h;
  const x = Math.max(0, left - w * 0.15);
  const y = Math.max(0, top - h * 0.12);
  return { x, y, width: Math.min(window.innerWidth - x, w * 1.3), height: Math.min(window.innerHeight - y, h * 1.12) };
});
console.log('clip', JSON.stringify(clip));

const STEP = 1000 / 30;
async function step(n = 1) {
  return page.evaluate(([n, dt]) => {
    const p = window.__pilot;
    for (let i = 0; i < n; i++) {
      p.t += dt;
      p.game.loop.time = p.t;
      p.game.step(p.t, dt);
    }
    const a = p.scene.companion;
    const s = a.sprite;
    const base = s.getData('baseScale') ?? s.scaleY;
    return { frame: s.frame.name, eyes: a.eyes ?? null, clip: a.playing?.clip ?? '-', sx: +(s.scaleX / base).toFixed(4), sy: +(s.scaleY / base).toFixed(4) };
  }, [n, STEP]);
}

async function capture(name, frames, actions = {}) {
  const dir = `${out}/${name}`;
  mkdirSync(dir, { recursive: true });
  const log = [];
  for (let i = 0; i < frames; i++) {
    if (actions[i]) await page.evaluate(actions[i]);
    const info = await step();
    await page.screenshot({ path: `${dir}/${String(i).padStart(3, '0')}.png`, clip });
    log.push({ i, t: Math.round(i * STEP), ...info });
  }
  writeFileSync(`${dir}/frames.json`, JSON.stringify(log, null, 1));
  let prev = '';
  const lines = [];
  for (const s of log) {
    const key = `${s.frame}${s.eyes ? `+${s.eyes}` : ''}`;
    if (key !== prev) lines.push(`${String(s.t).padStart(5)} ms  ${key.padEnd(22)} ${s.clip}  sy ${s.sy}`);
    prev = key;
  }
  console.log(`\n== ${name} ==\n${lines.join('\n')}`);
}

const companion = 'window.__pilot.scene.companion';
// Let any idle clip finish, then start each clip from the plate.
const settle = async () => {
  await step(90);
  await page.evaluate(`${companion}.react('idle')`);
  await step(15);
};
await settle();
await capture('wave', 40, { 0: `${companion}.react('encouragement', true)` });
await settle();
await capture('celebration', 120, { 0: `${companion}.cheer(1200)` });
await settle();
await capture('awe', 96, { 0: `${companion}.awe(2600)` });
await settle();
await capture('reveal', 150, { 0: `${companion}.cheer(1200)`, 45: `${companion}.awe(2600)` });
console.log(errors.join('\n') || 'no page errors');
await browser.close();
process.exit(errors.length === 0 ? 0 : 1);
