/**
 * Both hands of a cheering friend stay whole: nothing important is cut by the edge of the screen (the author's rule),
 * and the friend stands close to it. Measured on what is painted of the arms, frame by frame, up, pumping and up once more.
 */
import { expect, test } from '@playwright/test';

/** From a hand to the edge of the screen, at least (CSS px). */
const CLEAR = 8;
const SIZES: Array<[number, number]> = [[1180, 820], [820, 1180], [390, 844], [844, 390]];
const QUEST: Record<string, [quest: string, treasure: string]> = { bill: ['bill-coconut', 'coconut'], tiny: ['tiny-flower', 'flower'], mazu: ['mazu-nut', 'nut'], rocky: ['rocky-shell', 'shell'] };

interface Limb { raised: boolean }
interface Actor {
  id: string; ready: boolean; busy?: boolean; cheer(ms: number): void;
  puppet: {
    active: boolean;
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

for (const [width, height] of SIZES)
  test(`both hands of a cheering friend are whole on ${width} x ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => localStorage.setItem('dino-mazes:save', JSON.stringify({ schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true, collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5, ordinaryCompletionsSinceGiganto: 1, gigantoUnlocked: true, gigantoCompleted: 0, totalCompleted: 5, introDone: true })));
    for (const [id, [questId, treasureId]] of Object.entries(QUEST)) {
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
      const seen = await page.evaluate(() => {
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
        const alpha = g.getImageData(0, 0, sheet.width, sheet.height).data;
        const near = { left: Infinity, right: Infinity, top: Infinity, both: 0, measured: 0 };
        a.cheer(3400);
        for (let i = 0; i < 300; i++) {
          if (i === 138) a.cheer(2600);
          step();
          const { arm, other } = a.puppet.motor;
          if (arm.raised && other.raised) near.both++;
          if (!a.puppet.active || (!arm.raised && !other.raised)) continue;
          const lit = a.puppet.strips.filter((s) => s.points()).map((s) => [s.at / 4, s.at / 4 + s.n]);
          for (let c = 0; c + 7 < m.indices.length; c += 8) {
            // A cell: its left pair of corners, then its right pair the other way round.
            const q = [m.indices[c]!, m.indices[c + 1]!, m.indices[c + 2]!, m.indices[c + 5]!];
            if (!lit.some(([from, to]) => q[0]! >= from! && q[0]! < to!)) continue;
            const at = (k: number, u: number, v: number): number => {
              const [p, r, s, t] = q.map((n) => m.vertices[n * 4 + k]!) as [number, number, number, number];
              return (p * (1 - u) + r * u) * (1 - v) + (s * (1 - u) + t * u) * v;
            };
            for (let u = 0; u < 1; u += 0.125)
              for (let v = 0; v < 1; v += 0.125) {
                const px = Math.floor(at(2, u, v) * sheet.width);
                const py = Math.floor((1 - at(3, u, v)) * sheet.height);
                if (alpha[(py * sheet.width + px) * 4 + 3]! < 128) continue;
                const x = m.x + at(0, u, v) * m.scaleX;
                near.measured++;
                near.left = Math.min(near.left, x);
                near.right = Math.min(near.right, innerWidth - x);
                near.top = Math.min(near.top, m.y + at(1, u, v) * m.scaleY);
              }
          }
        }
        return near;
      });
      console.info(width, height, id, JSON.stringify(Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, Math.round(v)]))));
      expect.soft(seen.both, `${id} raises both`).toBeGreaterThan(60);
      expect.soft(seen.measured, id).toBeGreaterThan(10_000);
      expect.soft(Math.min(seen.left, seen.right, seen.top), `${id}: from a hand to the edge`).toBeGreaterThanOrEqual(CLEAR);
    }
  });
