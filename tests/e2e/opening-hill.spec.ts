import { expect, test, type Page } from '@playwright/test';

/**
 * The opening "The hill blinks" and its return (src/game/openingHill.ts), behind ?opening= until
 * they take the place of today's openings.
 */
type Hill = {
  ctrl: { state: { screen: string; opening: string | null; awaitingTap: boolean } };
  store: { get(): { greetedBy?: string } };
  game: {
    textures: { getTextureKeys(): string[] };
    scene: { getScene(key: string): { cameras: { main: { width: number; zoom: number; scrollX: number; scrollY: number } }; vw: number; cast: Array<{ id: string; puppet: { motor: object } | null }> } };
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

/** The welcome screen as it always is, and nothing of the opening left on it. */
async function landed(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Graj', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dino Labirynty' })).toBeVisible();
  await expect(page.locator('.curtains')).toBeHidden();
  await expect(page.locator('.curtain-joint')).toHaveCount(0);
  await expect(page.locator('.curtains.led, .curtains.playing, .tap-start.letting-go')).toHaveCount(0);
  expect(await hill(page, (d) => d.game.textures.getTextureKeys().filter((k) => k.startsWith('intro-')))).toEqual([]);
  const { cam, vw, held } = await hill(page, (d) => {
    const g = d.game.scene.getScene('game');
    const c = g.cameras.main;
    return { cam: [c.zoom, c.scrollX, c.scrollY, c.width], vw: g.vw, held: g.cast.filter((a) => a.puppet && Object.hasOwn(a.puppet.motor, 'step')).map((a) => a.id) };
  });
  expect(cam.slice(0, 3)).toEqual([cam[3]! / vw, 0, 0]);
  expect(held, 'every friend moves by itself again').toEqual([]);
}

test.describe('the hill blinks', () => {
  for (const [mode, ms] of [['hill', 30_000], ['hill-return', 15_000]] as const) {
    test(`${mode}: plays through to the live welcome screen, without the old opening's pictures`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const asked: string[] = [];
      page.on('request', (r) => {
        const m = /assets\/intro\/((?:hill|giganto-peek|popups|dust|light-shafts)[^?]*)/.exec(r.url());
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

  test('a tap, a key and a turned screen each end it at once', async ({ page }) => {
    // The start leaf is still letting go: the second tap counts too.
    await tapIn(page, 'hill');
    await page.mouse.click(600, 300);
    await over(page, 1_500);
    await landed(page);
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

  test('an upright phone gets the small close-up', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, locale: 'en-US' });
    const page = await context.newPage();
    const asked: string[] = [];
    page.on('request', (r) => void (r.url().includes('hill-close') && asked.push(r.url().replace(/.*\//, ''))));
    await tapIn(page, 'hill');
    expect([...new Set(asked)].sort()).toEqual(['hill-close-s-0.webp', 'hill-close-s.json']);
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
