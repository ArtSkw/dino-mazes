/**
 * Both hands of a cheering friend stay whole: nothing important is cut by the edge of the screen (the author's rule),
 * and the friend stands close to it. And Miłka's left hand goes round her beak, not across it. Measured on what is
 * painted of the arms, frame by frame, up, pumping and up once more, or down again to her chest at the gift.
 */
import { expect, test, type Page } from '@playwright/test';

/** From a hand to the edge of the screen, at least (CSS px). */
const CLEAR = 8;
/** The share of her beak and of her eye that her hand may cover in passing. */
const TOUCH = 0.1;
const SIZES: Array<[number, number]> = [[1180, 820], [820, 1180], [390, 844], [844, 390]];
const QUEST: Record<string, [quest: string, treasure: string]> = { bill: ['bill-coconut', 'coconut'], tiny: ['tiny-flower', 'flower'], mazu: ['mazu-nut', 'nut'], rocky: ['rocky-shell', 'shell'] };

interface Limb { raised: boolean }
interface Actor {
  id: string; ready: boolean; cheer(ms: number): void; awe(ms: number): void;
  puppet: {
    active: boolean; rows: number[]; cols: number[];
    strips: Array<{ at: number; n: number; points(): unknown[] | null }>;
    mesh: { x: number; y: number; scaleX: number; scaleY: number; indices: number[]; vertices: number[]; texture: { source: Array<{ image: CanvasImageSource; width: number; height: number }> } };
    motor: { arm: Limb; other: Limb };
  };
}
interface Dino {
  ctrl: { state: { screen: string; session: object | null }; newSession(o: object): void };
  game: { loop: { smoothStep: boolean; lastTime: number; raf: { stop(): void }; step(t: number): void }; scene: { getScene(key: string): { companion: Actor | null } } };
}
interface Stage { __dino?: Dino }

/** She cheers, and `then` after so many frames cheers again or looks up at the gift: how near what is painted of her arms comes to an edge (CSS px), and how much of her beak her left hand covers. */
const measure = (page: Page, then: 'cheer' | 'awe', after: number) =>
  page.evaluate(([then, after]) => {
    const { loop, scene } = (window as unknown as Stage).__dino!.game;
    loop.smoothStep = false;
    loop.raf.stop();
    let clock = loop.lastTime;
    const step = (): void => loop.step((clock += 1000 / 60));
    const a = scene.getScene('game').companion!;
    for (let i = 0; i < 90; i++) step();
    const m = a.puppet.mesh;
    const sheet = m.texture.source[0]!;
    const g = new OffscreenCanvas(sheet.width, sheet.height).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(sheet.image, 0, 0);
    const colours = g.getImageData(0, 0, sheet.width, sheet.height).data;
    const near = { left: Infinity, right: Infinity, top: Infinity, both: 0, measured: 0, beak: 0, eye: 0, blue: 0 };
    /** A cell of the picture: its left pair of corners, then its right pair the other way round; and any point of it (`k`: x, y or where it is on the sheet). */
    const cell = (c: number): number[] => [m.indices[c]!, m.indices[c + 1]!, m.indices[c + 2]!, m.indices[c + 5]!];
    const at = (q: number[], k: number, u: number, v: number): number => {
      const [p, r, s, t] = q.map((n) => m.vertices[n * 4 + k]!) as [number, number, number, number];
      return (p * (1 - u) + r * u) * (1 - v) + (s * (1 - u) + t * u) * v;
    };
    const painted = (q: number[], u: number, v: number): [number, number, number, number] => {
      const i = (Math.floor((1 - at(q, 3, u, v)) * sheet.height) * sheet.width + Math.floor(at(q, 2, u, v) * sheet.width)) * 4;
      return [colours[i]!, colours[i + 1]!, colours[i + 2]!, colours[i + 3]!];
    };
    // Her beak: all that is blue on her body. The eye beside it is the first picture after the body.
    const body = a.puppet.rows.length * a.puppet.cols.length;
    const beak: Array<[number[], number, number]> = [];
    for (let c = 0; c + 7 < m.indices.length; c += 8) {
      const q = cell(c);
      if (q[0]! >= body) continue;
      for (let i = 0; i < 16; i++) {
        const [u, v] = [((i % 4) + 0.5) / 4, (Math.floor(i / 4) + 0.5) / 4];
        const [red, green, blue, alpha] = painted(q, u, v);
        if (alpha > 200 && blue > red + 20 && blue > green + 8) beak.push([q, u, v]);
      }
    }
    const eye = Array.from({ length: 49 }, (_, i): [number[], number, number] => [[body, body + 1, body + 2, body + 3], (i % 7) / 6, Math.floor(i / 7) / 6]);
    near.blue = beak.length;
    /** Points this near each other are one place (px of the picture). */
    const NEAR = 5;
    const place = (x: number, y: number): string => `${Math.round(x / NEAR)} ${Math.round(y / NEAR)}`;
    a.cheer(3400);
    for (let i = 0; i < 300; i++) {
      if (i === after) a[then](then === 'awe' ? 2100 : 2600);
      step();
      const { arm, other } = a.puppet.motor;
      if (arm.raised && other.raised) near.both++;
      if (!a.puppet.active || (!arm.raised && !other.raised)) continue;
      const { strips } = a.puppet;
      const lit = strips.flatMap((s, k) => (s.points() ? [[s.at / 4, s.at / 4 + s.n, k]] : []));
      const left = new Set<string>();
      for (let c = 0; c + 7 < m.indices.length; c += 8) {
        const q = cell(c);
        const strip = lit.find(([from, to]) => q[0]! >= from! && q[0]! < to!)?.[2];
        if (strip === undefined) continue;
        for (let u = 0; u < 1; u += 0.125)
          for (let v = 0; v < 1; v += 0.125) {
            if (painted(q, u, v)[3] < 128) continue;
            const x = m.x + at(q, 0, u, v) * m.scaleX;
            near.measured++;
            // (The pieces of the second arm come after those of the first.)
            if (strip >= strips.length / 2) left.add(place(at(q, 0, u, v), at(q, 1, u, v)));
            near.left = Math.min(near.left, x);
            near.right = Math.min(near.right, innerWidth - x);
            near.top = Math.min(near.top, m.y + at(q, 1, u, v) * m.scaleY);
          }
      }
      const covered = (points: typeof beak): number => points.filter(([q, u, v]) => left.has(place(at(q, 0, u, v), at(q, 1, u, v)))).length / Math.max(1, points.length);
      near.beak = Math.max(near.beak, covered(beak));
      near.eye = Math.max(near.eye, covered(eye));
    }
    return near;
  }, [then, after] as const);

async function intoMaze(page: Page, id: string): Promise<void> {
  const [questId, treasureId] = QUEST[id]!;
  await page.goto('?test&gestures=off&opening=off');
  await page.waitForFunction(() => (window as unknown as Stage).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
  // The biggest maze: she stands nearest to the edge beside it.
  await page.evaluate(([characterId, questId, treasureId]) => {
    const { ctrl } = (window as unknown as Stage).__dino!;
    ctrl.newSession({ keepQuestOf: { ...ctrl.state.session, characterId, questId, treasureId, intro: false, special: false }, difficultyOverride: 'expert' });
  }, [id, questId, treasureId] as const);
  await page.waitForFunction((id) => {
    const friend = (window as unknown as Stage).__dino!.game.scene.getScene('game').companion;
    return friend?.id === id && friend.ready;
  }, id, { timeout: 20_000 });
  await page.waitForTimeout(1_500);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dino-mazes:save', JSON.stringify({ schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true, collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5, ordinaryCompletionsSinceGiganto: 1, gigantoUnlocked: true, gigantoCompleted: 0, totalCompleted: 5, introDone: true })));
});

const said = (what: string, seen: object): void => console.info(what, JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, Math.round(v * 100) / 100]))));

for (const [width, height] of SIZES)
  test(`both hands of a cheering friend are whole on ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const id of Object.keys(QUEST)) {
      await intoMaze(page, id);
      const seen = await measure(page, 'cheer', 138);
      said(`${width} x ${height} ${id}`, seen);
      expect.soft(seen.both, `${id} raises both`).toBeGreaterThan(60);
      expect.soft(seen.measured, id).toBeGreaterThan(10_000);
      expect.soft(Math.min(seen.left, seen.right, seen.top), `${id}: from a hand to the edge`).toBeGreaterThanOrEqual(CLEAR);
    }
  });

for (const then of ['cheer', 'awe'] as const)
  test(`Miłka's left hand goes round her beak and her eye, up and down (${then})`, async ({ page }) => {
    await intoMaze(page, 'tiny');
    const seen = await measure(page, then, then === 'awe' ? 102 : 138);
    said(then, seen);
    expect(seen.both).toBeGreaterThan(50);
    expect(seen.blue).toBeGreaterThan(50);
    expect(seen.beak).toBeLessThan(TOUCH);
    expect(seen.eye).toBeLessThan(TOUCH);
  });
