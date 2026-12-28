import { expect, test, type Page } from '@playwright/test';

/** The opening "The hill blinks" and its return (src/game/openingHill.ts). */
type Hill = {
  ctrl: { state: { screen: string; opening: string | null; awaitingTap: boolean } };
  store: { get(): { greetedBy?: string } };
  game: {
    textures: { getTextureKeys(): string[] };
    scene: { getScene(key: string): { cameras: { main: { width: number; zoom: number; scrollX: number; scrollY: number } }; vw: number; place: { backdrop: { visible: boolean; name: string; frame: { source: { glTexture: object | null } } } }; bg: { visible: boolean }; cast: Array<{ id: string; puppet: { motor: object } | null }> } };
  };
};
const hill = <T>(page: Page, fn: (d: Hill) => T): Promise<T> => page.evaluate(`(${fn.toString()})(window.__dino)`) as Promise<T>;

/** Waits behind the closed leaves, then taps them. */
async function tapIn(page: Page, query: string): Promise<void> {
  await page.goto(`?test&opening=${query}`);
  await page.waitForFunction('window.__dino?.ctrl.state.awaitingTap === true', null, { timeout: 30_000 });
  await page.locator('.tap-start').click();
  await page.waitForFunction(`window.__dino.ctrl.state.opening === '${query}'`);
}
const over = (page: Page, timeout: number): Promise<unknown> => page.waitForFunction('window.__dino.ctrl.state.opening === null', null, { timeout });

/** What music plays, and how far the hill's own is from its picture (s). */
const music = (page: Page): Promise<{ id: string; late: number } | null> =>
  page.evaluate(() => {
    const { ctrl, game } = (window as never as { __dino: { ctrl: { audio: { ctx: AudioContext; music: { id: string; hill?: { zero: number } } | null } }; game: { scene: { getScene(k: string): { opening: { t: number } | null } } } } }).__dino;
    const { ctx, music: m } = ctrl.audio;
    const t = game.scene.getScene('game').opening?.t ?? 0;
    return m && { id: m.id, late: ctx.currentTime - (m.hill?.zero ?? 0) - t / 1000 };
  });

/** The welcome screen as it always is, and nothing of the opening left on it. */
async function landed(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Graj', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dino Labirynty' })).toBeVisible();
  await expect(page.locator('.curtains')).toBeHidden();
  await expect(page.locator('.curtain-joint')).toHaveCount(0);
  await expect(page.locator('.curtains.led, .curtains.playing, .tap-start.letting-go')).toHaveCount(0);
  expect(await hill(page, (d) => d.game.textures.getTextureKeys().filter((k) => k.startsWith('intro-')))).toEqual([]);
  expect(await hill(page, (d) => {
    const { bg, place } = d.game.scene.getScene('game');
    return [place.backdrop.name, place.backdrop.visible && !!place.backdrop.frame.source.glTexture, bg.visible];
  }), 'the place under the waterfall is there, and the sand is not').toEqual(['first-place', true, false]);
  for (const part of ['.sign-flower', '.sign-bird', '.knot >> nth=0']) await expect(page.locator(part)).toBeVisible();
  const { cam, vw, held } = await hill(page, (d) => {
    const g = d.game.scene.getScene('game');
    const c = g.cameras.main;
    return { cam: [c.zoom, c.scrollX, c.scrollY, c.width], vw: g.vw, held: g.cast.filter((a) => a.puppet && Object.hasOwn(a.puppet.motor, 'step')).map((a) => a.id) };
  });
  expect(cam.slice(0, 3)).toEqual([cam[3]! / vw, 0, 0]);
  expect(held.length, 'nobody but the friend who is saying hello').toBeLessThanOrEqual(1);
  await expect.poll(() => hill(page, (d) => d.game.scene.getScene('game').cast.filter((a) => a.puppet && Object.hasOwn(a.puppet.motor, 'step')).length), { message: 'every friend moves by itself again', timeout: 4_000 }).toBe(0);
}

test.describe('the hill blinks', () => {
  for (const [mode, ms] of [['hill', 30_000], ['hill-return', 15_000]] as const) {
    test(`${mode}: plays through to the live welcome screen, with no pictures but its own`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const asked: string[] = [];
      page.on('request', (r) => {
        const m = /assets\/intro\/((?!title-sign|vine)[^?]*)/.exec(r.url());
        if (m) asked.push(m[1]!);
      });
      await tapIn(page, mode);
      await over(page, ms);
      await landed(page);
      expect([...new Set(asked)].sort()).toEqual(mode === 'hill' ? ['hill-0.webp', 'hill-close-0.webp', 'hill-close.json', 'hill.json'] : ['hill-0.webp', 'hill.json']);
      expect(['tiny', 'rocky', 'bill', 'mazu']).toContain(await hill(page, (d) => d.store.get().greetedBy));
      expect(errors).toEqual([]);
    });
  }

  test("an excited child's double tap does not lose the opening", async ({ page }) => {
    await page.goto('?test&opening=hill');
    await page.waitForFunction('window.__dino?.ctrl.state.awaitingTap === true', null, { timeout: 30_000 });
    const playing = await page.evaluate(async () => {
      document.querySelector<HTMLElement>('.tap-start')!.click();
      for (let i = 0; i < 3; i++) {
        await new Promise((r) => setTimeout(r, 60));
        (document.elementFromPoint(600, 300) as HTMLElement).click();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
      }
      return (window as never as { __dino: Hill }).__dino.ctrl.state.opening;
    });
    expect(playing).toBe('hill');
    await page.waitForTimeout(700);
    await page.mouse.click(600, 300);
    await over(page, 1_500);
    await landed(page);
  });

  test("everything on the GPU at the close-up fits in 96 MiB, the page's pictures included", async ({ page }) => {
    await tapIn(page, 'hill');
    const { keys, bytes } = await page.evaluate(() => {
      type Source = { width: number; height: number; glTexture: object | null };
      const t = (window as never as { __dino: { game: { textures: { getTextureKeys(): string[]; get(k: string): { source: Source[] } } } } }).__dino.game.textures;
      const game = new Set(t.getTextureKeys().flatMap((k) => t.get(k).source).filter((s) => s.glTexture));
      const own = new Map([...document.images].filter((i) => i.naturalWidth && i.offsetParent !== null).map((i) => [i.src, i]));
      const sum = (a: Array<[number, number]>): number => a.reduce((n, [w, h]) => n + w * h * 4, 0);
      return { keys: t.getTextureKeys(), bytes: sum([...game].map((s) => [s.width, s.height])) + sum([...own.values()].map((i) => [i.naturalWidth, i.naturalHeight])) };
    });
    expect(keys).toContain('intro-hill-close');
    expect(bytes / 2 ** 20).toBeGreaterThan(80);
    expect(bytes / 2 ** 20).toBeLessThanOrEqual(96);
  });

  test('a tap, a key and a turned screen each end it at once', async ({ page }) => {
    await tapIn(page, 'hill');
    await page.waitForTimeout(700);
    await page.mouse.click(600, 300);
    await over(page, 1_500);
    await landed(page);
    await tapIn(page, 'hill');
    await page.waitForTimeout(2600);
    await page.keyboard.press('Space');
    await over(page, 1_500);
    await landed(page);
    await tapIn(page, 'hill-return');
    await page.waitForTimeout(300);
    await page.setViewportSize({ width: 820, height: 1180 });
    await over(page, 1_500);
    await landed(page);
  });

  test('when its music cannot be fetched the discovery is left bare: the welcome music comes with the friends', async ({ page }) => {
    await page.route('**/theme-hill*.m4a', (r) => r.abort());
    for (const [mode, bare] of [['hill', 5000], ['hill-return', 900]] as const) {
      await tapIn(page, mode);
      await page.waitForTimeout(bare);
      expect(await music(page), mode).toBeNull();
      await over(page, 9_000);
      expect(await music(page), mode).toMatchObject({ id: 'welcome-bed' });
    }
  });

  test('each asks for its own music only', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (r) => void (r.url().includes('/music/theme-') && asked.push(r.url().replace(/.*\/(.*)-[0-9a-f]{8}\.m4a.*/, '$1'))));
    for (const [mode, file] of [['hill', 'theme-hill'], ['hill-return', 'theme-hill-return']] as const) {
      asked.length = 0;
      await tapIn(page, mode);
      await over(page, 20_000);
      expect([...new Set(asked)], mode).toEqual([file]);
    }
  });

  test('a long laugh is heard to its end, past the landing, and the friend laughs with it', async ({ page }) => {
    await page.addInitScript(() => void (Math.random = () => 0.01));
    await tapIn(page, 'hill-return');
    await over(page, 6_000);
    type Live = { __dino: { store: { get(): { greetedBy: string } }; game: { scene: { getScene(k: string): { cast: Array<{ id: string; puppet: { motor: { pose: { head: number } } } }> } } } } };
    const { who, held, head } = await page.evaluate(() => {
      const d = (window as never as Live).__dino;
      const a = d.game.scene.getScene('game').cast.find((c) => c.id === d.store.get().greetedBy)!;
      return { who: a.id, held: Object.hasOwn(a.puppet.motor, 'step'), head: a.puppet.motor.pose.head };
    });
    expect(['tiny', 'rocky', 'bill', 'mazu']).toContain(who);
    expect(held, 'still laughing').toBe(true);
    expect(head).toBeGreaterThan(0.03);
    await page.waitForTimeout(2300);
    await landed(page);
  });

  /** Every frame from now until well after the landing: whose mouth is how far open, and is a voice heard. */
  const mouths = (page: Page): Promise<Array<{ open: Record<string, number>; heard: boolean }>> =>
    page.evaluate(async () => {
      type Live = { ctrl: { state: { opening: string | null }; audio: { voice: object | null } }; game: { scene: { getScene(k: string): { cast: Array<{ id: string; puppet: { motor: { mouth: number } } }> } } } };
      const { ctrl, game } = (window as never as { __dino: Live }).__dino;
      const seen: Array<{ open: Record<string, number>; heard: boolean }> = [];
      let left = Infinity;
      while (performance.now() < left) {
        await new Promise((r) => requestAnimationFrame(r));
        if (left === Infinity && !ctrl.state.opening) left = performance.now() + 2600;
        seen.push({ open: Object.fromEntries(game.scene.getScene('game').cast.map((a) => [a.id, a.puppet.motor.mouth])), heard: !!ctrl.audio.voice });
      }
      return seen;
    });

  for (const [mode, roll, says] of [['hill', 0.99, 'word'], ['hill', 0.01, 'laugh'], ['hill-return', 0.99, 'word'], ['hill-return', 0.01, 'laugh']] as const) {
    test(`${mode}: the one who says hello opens its mouth with the voice (a ${says}), and it is shut again at its end`, async ({ page }) => {
      const pictures: string[] = [];
      page.on('request', (r) => {
        const m = /assets\/characters\/([^?]*)/.exec(r.url());
        if (m) pictures.push(m[1]!);
      });
      await page.addInitScript((r) => void (Math.random = () => r), roll);
      await page.goto(`?test&opening=${mode}`);
      await page.waitForFunction('window.__dino?.ctrl.state.awaitingTap === true', null, { timeout: 30_000 });
      // The mouth came with the pictures the friends stand there with: the first screen waits for nothing more.
      const sheets = ['bill', 'mazu', 'rocky', 'tiny'].flatMap((id) => ['arm-0.webp', 'arm.json', 'corner-0.webp'].map((f) => `${id}/arm/${f}`));
      expect([...new Set(pictures)].sort()).toEqual([...sheets, 'giganto/puppet/puppet-0.webp', 'giganto/puppet/puppet.json'].sort());
      await page.locator('.tap-start').click();
      const seen = await mouths(page);
      const who = (await hill(page, (d) => d.store.get().greetedBy))!;
      const open = seen.map((f) => f.open[who]!);
      expect(Math.max(...open), who).toBeGreaterThan(0.7);
      expect(seen.every((f) => Object.entries(f.open).every(([id, v]) => id === who || v === 0)), 'nobody else').toBe(true);
      const last = seen.map((f) => f.heard).lastIndexOf(true);
      expect(last, 'the voice was heard').toBeGreaterThan(0);
      expect(Math.max(...open.slice(0, seen.findIndex((f) => f.heard))), 'shut before it').toBe(0);
      expect(open.at(-1), 'shut after it').toBe(0);
      await landed(page);
    });
  }

  test('a recording that never comes leaves the mouth shut', async ({ page }) => {
    await page.route('**/voice/**/greet-*.m4a', (r) => r.abort());
    await tapIn(page, 'hill-return');
    const seen = await mouths(page);
    expect(Math.max(...seen.flatMap((f) => Object.values(f.open)))).toBe(0);
    await landed(page);
  });

  test('its own music keeps to the picture, makes way when it is cut short, and never follows into a maze', async ({ page }) => {
    await tapIn(page, 'hill');
    await page.waitForFunction("window.__dino.ctrl.audio.music?.hill?.zero != null && window.__dino.game.scene.getScene('game').opening.t > 1200");
    const { id, late } = (await music(page))!;
    expect(id).toBe('theme-hill');
    expect(Math.abs(late)).toBeLessThan(0.12);
    await page.mouse.click(600, 300);
    await over(page, 1_500);
    await page.waitForFunction("window.__dino.ctrl.audio.music?.id === 'welcome-bed'", null, { timeout: 3_000 });
    await landed(page);

    // The theme plays on over the welcome screen and the quest card, like the welcome music; the maze is without music.
    await tapIn(page, 'hill-return');
    await over(page, 6_000);
    expect(await music(page)).toMatchObject({ id: 'theme-hill-return' });
    await page.getByRole('button', { name: 'Graj', exact: true }).click({ force: true });
    await page.waitForFunction("window.__dino.ctrl.state.screen === 'intro' && !window.__dino.ctrl.state.travel");
    await page.getByRole('button', { name: 'Szukajmy!' }).click({ force: true });
    await page.waitForFunction("window.__dino.ctrl.state.screen === 'play'");
    expect(await music(page)).toBeNull();
  });

  test('an upright phone gets the small close-up', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: 'en-US' });
    const page = await context.newPage();
    const asked: string[] = [];
    page.on('request', (r) => void (r.url().includes('hill-close') && asked.push(r.url().replace(/.*\//, ''))));
    await tapIn(page, 'hill');
    expect([...new Set(asked)].sort()).toEqual(['hill-close-s-0.webp', 'hill-close-s.json']);
    await page.waitForTimeout(600);
    await page.touchscreen.tap(200, 300);
    await over(page, 1_500);
    await landed(page);
    await context.close();
  });

  test('reduced motion gets the calm fade instead', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('?test&opening=hill');
    await page.waitForFunction("window.__dino?.ctrl.state.screen === 'welcome' && window.__dino.ctrl.state.opening === null", null, { timeout: 30_000 });
    await landed(page);
  });
});
