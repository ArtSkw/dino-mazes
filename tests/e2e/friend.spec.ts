/**
 * The friend of the maze beside the treasure board, whatever happened to the maze and to the graphics card since:
 * the board is always whole, and she is alive, or stands still as her plate, or is not there.
 */
import { expect, test, type Page } from '@playwright/test';

interface View { frame: number; canvas: HTMLCanvasElement }
interface Game { __dino: { ctrl: { state: { screen: string; overlay: string | null }; goHome(): void }; ui: { life: { view: View } }; game: { textures: { getTextureKeys(): string[] } } } }

const SAVE = { schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true, collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5, ordinaryCompletionsSinceGiganto: 1, gigantoUnlocked: true, gigantoCompleted: 0, totalCompleted: 5, introDone: true };

/** Into a maze, and long enough there that the board has been given the friend. */
async function intoMaze(page: Page, first = 0): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript((save) => localStorage.setItem('dino-mazes:save', JSON.stringify(save)), SAVE);
  await page.goto('?test&opening=off');
  await page.waitForFunction(() => (window as never as Partial<Game>).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
  // A child who looks around first: her sheet is unpacked by then.
  await page.waitForTimeout(first);
  await page.getByRole('button', { name: 'Graj', exact: true }).click({ force: true });
  await page.waitForFunction("window.__dino.ctrl.state.screen === 'intro' && !window.__dino.ctrl.state.travel");
  await page.getByRole('button', { name: /Szukajmy/ }).click({ force: true });
  await page.waitForFunction(() => (window as never as Game).__dino.ctrl.state.screen === 'play');
  await page.waitForTimeout(3_000);
  return errors;
}

const shut = async (page: Page): Promise<void> => {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as never as Game).__dino.ctrl.state.overlay === null && (window as never as Game).__dino.ui.life.view.canvas.width <= 1);
};

/** The board is opened, and all of it is where it belongs. */
async function open(page: Page): Promise<'alive' | 'plate' | 'nobody'> {
  await page.locator('.collection-btn').first().click({ force: true });
  await page.waitForFunction(() => (window as never as Game).__dino.ctrl.state.overlay === 'collection');
  await page.waitForTimeout(1_800);
  const { board, nests, plants } = await page.evaluate(() => {
    const box = (e: Element): number[] => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom]; };
    return { board: box(document.querySelector('.collection-inner')!), nests: [...document.querySelectorAll('.slots-classic .slot')].map(box), plants: [...document.querySelectorAll<HTMLElement>('.cbush')].filter((e) => !e.hidden).map(box) };
  });
  const [left, top, right, bottom] = board as [number, number, number, number];
  expect(nests).toHaveLength(12);
  const middles = nests.map(([x0, y0, x1, y1]) => [Math.round((x0! + x1!) / 2), Math.round((y0! + y1!) / 2)]);
  // Three rows of four, in columns, all of them on the board and none on another.
  expect(new Set(middles.map(([x]) => x)).size).toBe(4);
  expect(new Set(middles.map(([, y]) => y)).size).toBe(3);
  for (const [x0, y0, x1, y1] of nests) {
    expect(x1! - x0!).toBeGreaterThan(50);
    expect(x0! >= left && x1! <= right && y0! >= top && y1! <= bottom).toBe(true);
  }
  for (const [x0, , x1] of plants) expect(x1! - x0!).toBeLessThan(300);
  return page.evaluate(() => {
    const f = document.querySelector<HTMLElement>('.cfriend')!;
    if (f.hidden) return 'nobody';
    if (f.hasAttribute('data-live')) return 'alive';
    // Whatever pose the plate is asked for, there is a picture for it.
    const imgs = [...f.querySelectorAll('img')];
    if (!imgs.length || imgs.some((i) => !i.src.startsWith('data:image') || !i.naturalWidth)) throw new Error('a friend without a picture');
    return 'plate';
  });
}

/** Something of her is drawn on her own canvas. */
const drawn = (page: Page): Promise<boolean> =>
  page.evaluate(() => new Promise<boolean>((done) => requestAnimationFrame(() => {
    const { canvas } = (window as never as Game).__dino.ui.life.view;
    const copy = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }).getContext('2d')!;
    copy.drawImage(canvas, 0, 0, 60, 60);
    done(copy.getImageData(0, 0, 60, 60).data.some((v, k) => k % 4 === 3 && v > 200));
  })));

for (const [with_, blocked, how] of [
  ['her own canvas', null, 'alive'],
  ['no second canvas for her', '.cfriend canvas', 'plate'],
  ['no WebGL at all', 'canvas', 'plate'],
] as const) {
  test(`the board opened at home after a maze is whole, twice, with ${with_}`, async ({ page }) => {
    if (blocked) {
      await page.addInitScript((which) => {
        const real = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
          return kind.includes('webgl') && this.matches(which) ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
        } as never;
      }, blocked);
    }
    const errors = await intoMaze(page, blocked ? 5_000 : 0);
    await page.evaluate(() => (window as never as Game).__dino.ctrl.goHome());
    // The way home goes through the leaves, and they let no tap through.
    await page.waitForFunction("window.__dino.ctrl.state.screen === 'welcome' && !window.__dino.ctrl.state.travel");
    // The maze's sheet is really gone: this is what the board must do without.
    await page.waitForFunction(() => !(window as never as Game).__dino.game.textures.getTextureKeys().some((k) => /^char-.*-more$/.test(k)), null, { timeout: 8_000 });
    expect(await open(page)).toBe(how);
    if (how === 'alive') expect(await drawn(page)).toBe(true);
    else {
      // The right way up: she stands on the bottom edge, and over her head there is air.
      const [top, bottom] = await page.locator('.cfriend img').first().evaluate((i: HTMLImageElement) => {
        const g = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }).getContext('2d')!;
        g.drawImage(i, 0, 0, 60, 60);
        return [0, 58].map((y) => g.getImageData(0, y, 60, 2).data.filter((v, k) => k % 4 === 3 && v > 200).length);
      });
      expect(bottom).toBeGreaterThan(top! + 10);
    }
    await shut(page);
    expect(await open(page)).toBe(how);
    expect(errors).toEqual([]);
  });
}

test('her canvas loses the graphics card and gets it back, with the board open or shut', async ({ page }) => {
  const errors = await intoMaze(page);
  expect(await open(page)).toBe('alive');
  const card = (what: 'loseContext' | 'restoreContext'): Promise<void> =>
    page.evaluate((what) => {
      const w = window as never as Game & { __card?: WEBGL_lose_context };
      w.__card ??= w.__dino.ui.life.view.canvas.getContext('webgl')!.getExtension('WEBGL_lose_context')!;
      w.__card[what]();
    }, what);
  const running = (): Promise<boolean> => page.evaluate(() => (window as never as Game).__dino.ui.life.view.frame !== 0);
  const alive = (): Promise<boolean> => page.locator('.cfriend').evaluate((f) => f.hasAttribute('data-live'));

  // Open: her plate stands in for her, and she comes back.
  await card('loseContext');
  await expect.poll(alive).toBe(false);
  expect(await running()).toBe(false);
  expect(await page.locator('.cfriend img').first().evaluate((i: HTMLImageElement) => i.src.startsWith('data:image') && getComputedStyle(i).visibility)).toBe('visible');
  await card('restoreContext');
  await expect.poll(alive).toBe(true);
  expect(await running()).toBe(true);
  expect(await drawn(page)).toBe(true);

  // Shut: nothing runs, before and after.
  await shut(page);
  await card('loseContext');
  await page.waitForTimeout(300);
  await card('restoreContext');
  await page.waitForTimeout(500);
  expect(await running()).toBe(false);
  expect(await page.evaluate(() => (window as never as Game).__dino.ui.life.view.canvas.width)).toBe(1);

  // Opened while it is lost: the board is whole, and she comes to life when it is back.
  await card('loseContext');
  await page.waitForTimeout(300);
  expect(await open(page)).toBe('plate');
  await card('restoreContext');
  await expect.poll(alive).toBe(true);
  expect(await drawn(page)).toBe(true);
  await shut(page);
  expect(await running()).toBe(false);
  expect(errors).toEqual([]);
});
