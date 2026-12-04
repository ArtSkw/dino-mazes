// Dev-only: the friend's timing charts, recorded as numbers (no screenshots).
// Samples the corner friend for 6 s (idle, then a wave) and the stage pose for
// 4 s at 30 fps: frame name, eyelid layer, scale relative to the rest scale,
// rotation, and how far the base sits below the screen edge. Writes
// <out>/actor-<tier>.json and prints a timeline plus checks:
//   - no frame flips back and forth faster than the chart allows (shimmer),
//   - the breath stays within +1.2 % / −0.5 %, the lean within 0.4°,
//   - the base never rises above the screen edge.
// Usage: node tools/dev/review-actor.mjs [url] [outDir] [friend]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
const [url = 'http://localhost:5310/?test', out = '/tmp/dino-shots/actor', friend = 'tiny'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const QUEST = { bill: 'bill-nut', tiny: 'tiny-shell', mazu: 'mazu-stone', rocky: 'rocky-flower', giganto: 'giganto-berries' };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1 });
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

/** Record the companion every animation frame, keep 30 samples per second. */
async function record(ms, during) {
  await page.evaluate((ms) => {
    const scene = window.__dino.game.scene.scenes.find((s) => s.companion !== undefined);
    const samples = [];
    window.__actorSamples = samples;
    const t0 = performance.now();
    let last = -Infinity;
    const step = () => {
      const now = performance.now() - t0;
      const a = scene.companion;
      if (a && now - last >= 1000 / 30 - 1) {
        last = now;
        const s = a.sprite;
        const base = s.getData('baseScale') ?? s.scaleY;
        const vh = scene.scale.height;
        // Lowest point of the base after rotation about the origin: the side that rises most.
        const w = s.displayWidth;
        const rise = Math.max(s.originX * w * Math.sin(s.rotation), (1 - s.originX) * w * Math.sin(-s.rotation), 0);
        const fade = s.displayHeight * 0.03; // the cut-fade band (CUT_FADE)
        samples.push({
          t: Math.round(now),
          frame: s.frame.name,
          eyes: a.eyes ?? null,
          clip: a.playing?.clip ?? '-',
          sx: +(s.scaleX / base).toFixed(4),
          sy: +(s.scaleY / base).toFixed(4),
          deg: +((s.rotation * 180) / Math.PI).toFixed(3),
          baseBelowEdge: +(s.y - rise - fade - vh).toFixed(2),
          tweening: scene.tweens.isTweening(s),
        });
      }
      if (now < ms) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, ms);
  if (during) await during();
  await page.waitForTimeout(ms + 200);
  return page.evaluate(() => window.__actorSamples);
}

function report(tier, samples) {
  writeFileSync(`${out}/actor-${tier}.json`, JSON.stringify(samples, null, 1));
  const lines = [];
  let prev = '';
  for (const s of samples) {
    const key = `${s.frame}${s.eyes ? `+${s.eyes}` : ''}`;
    if (key !== prev) lines.push(`${String(s.t).padStart(5)} ms  ${key.padEnd(24)} ${s.clip}`);
    prev = key;
  }
  const still = samples.filter((s) => !s.tweening);
  const maxSy = Math.max(...still.map((s) => s.sy));
  const minSx = Math.min(...still.map((s) => s.sx));
  const maxDeg = Math.max(...samples.map((s) => Math.abs(s.deg)));
  const minBelow = Math.min(...samples.filter((s) => !s.tweening).map((s) => s.baseBelowEdge));
  // Shimmer: an A → B → A flip inside 60 ms that is not a blink step.
  let flips = 0;
  for (let i = 2; i < samples.length; i++) {
    const [a, b, c] = [samples[i - 2], samples[i - 1], samples[i]];
    if (a.frame === c.frame && b.frame !== a.frame && c.t - a.t < 60 && !b.eyes) flips++;
  }
  console.log(`\n== ${tier} (${samples.length} samples) ==\n${lines.join('\n')}`);
  console.log(`scale max y ${maxSy} (rest + breath ≤ 1.012 outside reactions), min x ${minSx}; lean max ${maxDeg}°; base min ${minBelow} px below the edge; quick flips ${flips}`);
  return { maxSy, minSx, maxDeg, minBelow, flips };
}

// Stage: the quest-intro pose, its entrance and wave, then idle.
await page.getByRole('button', { name: /^(Graj|Play|Graj dalej|Continue)$/ }).click({ force: true });
const stage = report('stage', await record(4000));
// Corner: idle (blinks, glances), a wave half-way.
await page.getByRole('button', { name: /Szukajmy|Let's look/ }).click({ force: true });
await page.waitForTimeout(1500);
const corner = report(
  'corner',
  await record(6000, async () => {
    await page.waitForTimeout(3000);
    await page.evaluate(() => window.__dino.game.scene.scenes.find((s) => s.companion !== undefined).companion.react('encouragement', true));
  }),
);
console.log(errors.join('\n') || 'no page errors');
const ok = [stage, corner].every((r) => r.maxDeg <= 0.41 && r.minBelow >= -0.01 && r.flips === 0);
console.log(ok ? 'checks passed' : 'CHECKS FAILED');
await browser.close();
process.exit(ok && errors.length === 0 ? 0 : 1);
