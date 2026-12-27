import { expect, test } from '@playwright/test';

/**
 * No speech bubble covers the eyes of the one who speaks (owner, 27 December 2026: Rudzia's did as she
 * greeted): every line of all five friends, in both languages, on a tablet and on a phone held either way.
 * The rule is layout.ts bubbleSpot; here the page's own bubble meets the eyes as they are painted.
 */
interface Box { x: number; y: number; w: number; h: number }
interface Eye { iris: [number, number]; width: number }
interface Stage {
  __dino: {
    ctrl: { state: { screen: string } };
    game: { scene: { getScene(key: string): { cast?: Array<{ id: string; sprite: { x: number; y: number; originX: number; originY: number; displayWidth: number; displayHeight: number }; puppet: { rig: { canvas: [number, number]; eyes: Record<string, Eye> } } }> } } };
  };
}

for (const lang of ['pl', 'en'] as const) {
  for (const [name, width, height] of [['tablet', 1180, 820], ['tablet upright', 820, 1180], ['phone', 390, 844], ['phone sideways', 844, 390]] as const) {
    test(`${lang}, ${name}: every line leaves the speaker's eyes and "Graj" in sight`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript((l) => {
        localStorage.setItem('dino-mazes:save', JSON.stringify({ schemaVersion: 1, settings: { lang: l, muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true, collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5, ordinaryCompletionsSinceGiganto: 1, gigantoUnlocked: true, gigantoCompleted: 0, totalCompleted: 5, introDone: true }));
      }, lang);
      await page.goto('?test&gestures=off');
      await page.waitForFunction(() => {
        const dino = (window as unknown as Partial<Stage>).__dino;
        return dino?.ctrl.state.screen === 'welcome' && dino.game.scene.getScene('game').cast?.length === 5;
      }, null, { timeout: 30_000 });
      await page.waitForTimeout(500);
      const said = await page.evaluate(() => {
        const box = (e: Element): { x: number; y: number; w: number; h: number } => {
          const r = e.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        };
        const cast = (window as unknown as Stage).__dino.game.scene.getScene('game').cast!;
        const bubble = document.querySelector('.cast-bubble')!;
        return cast.flatMap(({ id, sprite: s, puppet: { rig } }) => {
          const k = s.displayWidth / rig.canvas[0];
          const eyes = Object.values(rig.eyes).map(({ iris: [x, y], width: w }) => ({ x: s.x - s.originX * s.displayWidth + (x - w / 2) * k, y: s.y - s.originY * s.displayHeight + (y - w / 2) * k, w: w * k, h: w * k }));
          // Hello, then the three things it tells about itself.
          return [0, 1, 2, 3].map(() => {
            (document.querySelector(`.cast-btn[data-id="${id}"]`) as HTMLElement).click();
            for (const a of bubble.getAnimations()) a.finish();
            return { id, text: bubble.textContent!, bubble: box(bubble), eyes, play: box(document.querySelector('.btn-play')!) };
          });
        });
      });
      expect(new Set(said.map((s) => s.text)).size).toBe(20);
      const on = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      for (const { id, text, bubble, eyes, play } of said) {
        const what = `${id}: ${text}`;
        // Its tail hangs a few px below it.
        for (const eye of eyes) expect(on({ ...bubble, h: bubble.h + 9 }, eye), what).toBe(false);
        expect(on(bubble, play), `${what} (Graj)`).toBe(false);
        expect([bubble.x >= 0, bubble.y >= 0, bubble.x + bubble.w <= width, bubble.y + bubble.h <= height], `${what} (screen)`).toEqual([true, true, true, true]);
      }
    });
  }
}

// The sign once hung under the buttons in the corner even where they stand beside it: "Graj" lay on Miłka.
for (const [width, height] of [[844, 390], [667, 375], [932, 430], [740, 360], [390, 844], [820, 1180], [1180, 820]] as const) {
  test(`welcome ${width}×${height}: the sign and "Graj" cover none of the friends`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('?test&gestures=off');
    await page.waitForFunction(() => {
      const dino = (window as unknown as Partial<Stage>).__dino;
      return dino?.ctrl.state.screen === 'welcome' && dino.game.scene.getScene('game').cast?.length === 5 && document.querySelectorAll('.cast-btn').length === 5;
    }, null, { timeout: 30_000 });
    await page.waitForTimeout(700);
    const covered = await page.evaluate(() => {
      const over = ['.sign-board', '.btn-play'].map((q) => document.querySelector(q)!.getBoundingClientRect());
      return [...document.querySelectorAll<HTMLElement>('.cast-btn')]
        .filter((b) => {
          const f = b.getBoundingClientRect();
          return over.some((o) => o.left < f.right && f.left < o.right && o.top < f.bottom && f.top < o.bottom);
        })
        .map((b) => b.dataset.id);
    });
    expect(covered).toEqual([]);
  });
}
