/**
 * The first screen's own place (src/game/firstPlace.ts), the way between it and the mazes, and its
 * guest the hummingbird (docs/TRAILER_POLISH.md decisions 24 and 25).
 */
import { expect, test, type Page } from '@playwright/test';

type Source = { width: number; height: number; glTexture: object | null };
type Image = { visible: boolean; alpha: number; name: string; texture: { key: string }; frame: { source: Source } };
type Dino = {
  ctrl: { state: { screen: string; travel: unknown; opening: string | null; awaitingTap: boolean; loadError: boolean }; goHome(): void };
  game: {
    textures: { getTextureKeys(): string[]; get(k: string): { source: Source[] } };
    scene: { getScene(key: string): { bg: Image; place: { backdrop: Image; image: Image; life: { water: { visible: boolean }; mist: Array<{ visible: boolean }>; glint: { visible: boolean } } } } };
  };
};
const dino = <T>(page: Page, fn: (d: Dino) => T): Promise<T> => page.evaluate(`(${fn.toString()})(window.__dino)`) as Promise<T>;

const settled = (page: Page, screen: string): Promise<unknown> =>
  page.waitForFunction(`window.__dino?.ctrl.state.screen === '${screen}' && !window.__dino.ctrl.state.travel`, null, { timeout: 30_000 });

/** The backdrop on screen, and which of the two are on the GPU. */
const backdrop = (page: Page): Promise<{ shown: string; falls: boolean; ground: boolean }> =>
  dino(page, (d) => {
    const { bg, place } = d.game.scene.getScene('game');
    return { shown: `${place.backdrop.name || place.backdrop.texture.key}${place.backdrop.visible ? '' : ' (hidden)'}`, falls: d.game.textures.getTextureKeys().some((k) => k.startsWith('falls-')), ground: !!bg.frame.source.glTexture };
  });
const FALLS = { shown: 'first-place', falls: true, ground: false };
const GROUND = { shown: 'bg-jungle', falls: false, ground: true };

/** Everything the game itself has on the GPU (MiB, by name). */
const onGpu = (page: Page): Promise<Record<string, number>> =>
  dino(page, (d) => {
    const { textures } = d.game;
    return Object.fromEntries(textures.getTextureKeys().map((k) => [k, textures.get(k).source.filter((s) => s.glTexture).reduce((n, s) => n + (s.width * s.height * 4) / 2 ** 20, 0)] as const).filter(([, n]) => n > 0));
  });
const sum = (sizes: Record<string, number>): number => Object.values(sizes).reduce((n, v) => n + v, 0);

/** Every frame from the press until the curtains have gone: what is behind them, and how far they cover it. */
type Frame = { backdrop: string; covered: boolean; shut: boolean; light: number; bird: boolean; flower: boolean };
async function through(page: Page, press: () => Promise<void>): Promise<Frame[]> {
  await page.evaluate(() => {
    const w = window as unknown as { __dino: Dino; __frames: Frame[] | null; __done: boolean };
    w.__frames = [];
    w.__done = false;
    const curtains = document.querySelector<HTMLElement>('.curtains')!;
    const backing = curtains.querySelector<HTMLElement>('.curtain-backing')!;
    const flower = curtains.querySelector<HTMLElement>('.guest-flower')!;
    let went = false;
    const frame = (): void => {
      const { bg, place } = w.__dino.game.scene.getScene('game');
      const up = [bg, place.image].filter((i) => i.visible && i.alpha === 1 && i.frame.source.glTexture);
      const covered = !curtains.hidden;
      went ||= covered;
      w.__frames!.push({ backdrop: up.map((i) => i.name || i.texture.key).join(' and '), covered, shut: covered && curtains.classList.contains('closing'), light: 1 - Number(getComputedStyle(backing).opacity), bird: covered && [...curtains.querySelectorAll<HTMLElement>('.guest-bird')].some((b) => b.offsetParent !== null), flower: covered && flower.offsetParent !== null });
      if (went && !covered && !w.__dino.ctrl.state.travel) w.__done = true;
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await press();
  await page.waitForFunction('window.__done', null, { timeout: 20_000 });
  return page.evaluate(() => (window as unknown as { __frames: Frame[] }).__frames);
}

/** One backdrop in every frame, the change behind shut leaves, the flower on its leaf and no bird. */
function sound(frames: Frame[], from: string, to: string): void {
  expect([...new Set(frames.map((f) => f.backdrop))]).toEqual([from, to]);
  const change = frames.findIndex((f) => f.backdrop === to);
  expect(frames[change - 1]!.shut, 'the leaves are shut when the place changes').toBe(true);
  expect(frames[change]!.light, 'and nothing shows between them').toBe(0);
  expect(frames.some((f) => f.bird), 'no bird in a passage').toBe(false);
  expect(frames.some((f) => f.flower), 'the flower rides on its leaf').toBe(true);
}

for (const [device, size] of [['tablet', { width: 1180, height: 820 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(`the first screen's place, ${device}`, () => {
    test.use({ viewport: size });

    test('the waterfall is on the first screen, the jungle ground in the maze; between them the leaves, and never a frame with neither', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('?test&world=jungle');
      await settled(page, 'welcome');
      expect(await backdrop(page)).toEqual(FALLS);
      const first = sum(await onGpu(page));

      sound(await through(page, () => page.getByRole('button', { name: 'Graj' }).press('Enter')), 'first-place', 'bg-jungle');
      await settled(page, 'intro');
      expect(await backdrop(page)).toEqual(GROUND);
      await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
      await settled(page, 'play');
      // (The treasure's painted parts come a moment later.)
      await page.waitForFunction("window.__dino.game.textures.getTextureKeys().some((k) => k.startsWith('rig-') && k !== 'rig-shared')");
      const maze = await onGpu(page);

      sound(await through(page, () => dino(page, (d) => d.ctrl.goHome())), 'bg-jungle', 'first-place');
      expect(await backdrop(page)).toEqual(FALLS);
      await expect(page.locator('.sign-bird')).toBeVisible();

      // On with the maze that waits: the same way, and the falls take no room beside it.
      sound(await through(page, () => page.getByRole('button', { name: 'Graj dalej' }).press('Enter')), 'first-place', 'bg-jungle');
      await settled(page, 'play');
      expect(await backdrop(page)).toEqual(GROUND);
      const again = await onGpu(page);
      // (The maze's own board is painted anew, and its chest and its paw come in their own time.)
      const own = /^(board-|chest-stage-|paw-painted)/;
      expect(Object.fromEntries(Object.entries(again).filter(([k, n]) => !own.test(k) && n > (maze[k] ?? 0))), 'nothing of the first screen stays behind').toEqual({});
      console.info(`${device}: first screen ${first.toFixed(1)} MiB, maze ${sum(maze).toFixed(1)} MiB`);
      expect(errors).toEqual([]);
    });
  });
}

test('the first touch: the bird lifts off with it and is gone before the leaves are', async ({ page }) => {
  await page.goto('?test&opening=hill-return');
  await page.waitForFunction('window.__dino?.ctrl.state.awaitingTap === true', null, { timeout: 30_000 });
  const guest = page.locator('.guest-bird');
  await expect(guest).toBeVisible();
  await expect(page.locator('.guest-flower')).toBeVisible();
  // It waits beside the pill, never over it.
  const [bird, flower, pill] = await Promise.all(['.guest-bird', '.guest-flower', '.tap-start .start-pill'].map((s) => page.locator(s).first().boundingBox()));
  for (const b of [bird!, flower!]) expect(b.x + b.width <= pill!.x || b.y + b.height <= pill!.y, 'clear of the start pill').toBe(true);
  const seen = await page.evaluate(async () => {
    const el = document.querySelector<HTMLElement>('.guest-bird')!;
    document.querySelector<HTMLElement>('.tap-start')!.click();
    const flight = el.getAnimations().find((a) => !(a instanceof CSSAnimation))!;
    const at: Array<{ t: number; bottom: number }> = [];
    // On its own clock: a slow machine changes nothing.
    while (el.isConnected) {
      at.push({ t: Number(flight.currentTime), bottom: el.getBoundingClientRect().bottom });
      await new Promise((r) => requestAnimationFrame(r));
    }
    return { at, leaves: !document.querySelector<HTMLElement>('.curtains')!.hidden };
  });
  const start = bird!.y + bird!.height;
  for (const { t, bottom } of seen.at) {
    if (t < 120) expect(Math.abs(bottom - start), 'at the flower as it feels the touch').toBeLessThan(40);
    if (t > 340) expect(bottom, 'off the leaf').toBeLessThan(start - 15);
    expect(t).toBeLessThanOrEqual(600);
  }
  expect(seen.leaves, 'the leaves are still on their way').toBe(true);
});

test('the whole first opening fits in 96 MiB, also as the place comes in', async ({ page }) => {
  await page.goto('?test&opening=hill');
  await page.waitForFunction('window.__dino?.ctrl.state.awaitingTap === true', null, { timeout: 30_000 });
  const { most, at } = await page.evaluate(async () => {
    const { game, ctrl } = (window as unknown as { __dino: Dino }).__dino;
    document.querySelector<HTMLElement>('.tap-start')!.click();
    let [most, at] = [0, ''];
    const from = performance.now();
    do {
      const { textures } = game;
      const live = new Set(textures.getTextureKeys().flatMap((k) => textures.get(k).source).filter((s) => s.glTexture));
      const own = new Map([...document.images].filter((i) => i.naturalWidth && i.offsetParent !== null).map((i) => [i.src, i.naturalWidth * i.naturalHeight]));
      const mib = (([...live].reduce((n, s) => n + s.width * s.height, 0) + [...own.values()].reduce((n, v) => n + v, 0)) * 4) / 2 ** 20;
      if (mib > most) [most, at] = [mib, `${Math.round(performance.now() - from)} ms, ${textures.getTextureKeys().filter((k) => /^(intro|falls|bg)-/.test(k)).join(', ')}`];
      await new Promise((r) => requestAnimationFrame(r));
    } while (ctrl.state.opening || ctrl.state.screen !== 'welcome');
    return { most, at };
  });
  console.info(`the first opening's worst moment: ${most.toFixed(2)} MiB (${at})`);
  expect(most, at).toBeLessThanOrEqual(96);
});

test('reduced motion: one still picture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('?test');
  await settled(page, 'welcome');
  expect(await backdrop(page)).toEqual(FALLS);
  await expect(page.locator('.sign-bird')).toBeVisible();
  const moving = (): Promise<unknown> =>
    page.evaluate(() => {
      const { water, mist, glint } = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game').place.life;
      return { falls: [water, ...mist, glint].filter((o) => o.visible).length, page: document.querySelector('.welcome')!.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').map((a) => (a as CSSAnimation).animationName) };
    });
  await expect.poll(moving).toEqual({ falls: 0, page: [] });
  const top = { x: 0, y: 0, width: 420, height: 400 };
  const [one] = [await page.screenshot({ clip: top }), await page.waitForTimeout(900)];
  expect((await page.screenshot({ clip: top })).equals(one), 'the falls, the flower and the bird do not move').toBe(true);

  // On a phone the sign is set wider than the styles say: the vines still end in its rope loops.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('?test');
  await settled(page, 'welcome');
  const [measured, real] = await page.evaluate(() => {
    const sign = document.querySelector<HTMLElement>('.sign')!;
    return [Number.parseFloat(sign.style.getPropertyValue('--sign-w')), sign.offsetWidth];
  });
  expect(measured, 'measured at the width it has').toBe(real);
});

test("without the place's picture the old ground stands there, the vines come from above, and the game goes on", async ({ page }) => {
  await page.route('**/welcome/falls-*', (r) => r.abort());
  await page.goto('?test&world=jungle');
  await settled(page, 'welcome');
  expect(await backdrop(page)).toEqual(GROUND);
  expect(await dino(page, (d) => d.ctrl.state.loadError)).toBe(false);
  await expect(page.locator('.knot').first()).toBeHidden();
  await page.getByRole('button', { name: 'Graj' }).press('Enter');
  await settled(page, 'intro');
  await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
  await settled(page, 'play');
  expect(await backdrop(page)).toEqual(GROUND);
});

for (const opening of ['hill', 'hill-return'])
  test(`${opening}: a slow network that brings the place's picture last does not stop the game`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/welcome/falls-*', async (r) => {
      // The scene is made and has been drawn by then.
      await page.waitForFunction('window.__dino?.game.scene.getScene("game")?.bg', null, { timeout: 30_000 });
      await page.waitForTimeout(400);
      await r.continue();
    });
    await page.goto(`?test&opening=${opening}`);
    await page.waitForFunction('window.__dino?.ctrl.state.awaitingTap === true', null, { timeout: 30_000 });
    expect(errors, 'nothing is drawn that is not on the GPU').toEqual([]);
    await page.locator('.tap-start').click();
    await page.waitForFunction("window.__dino.ctrl.state.screen === 'welcome' && window.__dino.ctrl.state.opening === null", null, { timeout: 20_000 });
    expect(await backdrop(page)).toEqual(FALLS);
    expect(errors).toEqual([]);
  });

test('a turned phone gets the picture for its new shape, and only that one', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('?test');
  await settled(page, 'welcome');
  const falls = (): Promise<string[]> => dino(page, (d) => d.game.textures.getTextureKeys().filter((k) => k.startsWith('falls-')));
  expect(await falls()).toEqual(['falls-tall']);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(falls).toEqual(['falls-wide']);
  expect(await backdrop(page)).toEqual(FALLS);
});
