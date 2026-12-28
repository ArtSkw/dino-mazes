import { expect, test } from '@playwright/test';

test('after the first visit the game relaunches and plays offline', async ({ page, context }) => {
  await page.goto('./?test');
  await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string } } } }).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
  // Wait until the service worker controls the page and the versioned cache is complete.
  // (Polled from here: a promise handed to `waitForFunction` counts as true at once.)
  await expect.poll(() => page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg?.active) return 0;
    const keys = await caches.keys();
    const name = keys.find((k) => k.startsWith('dino-mazes-'));
    return name ? (await (await caches.open(name)).keys()).length : 0;
  }), { timeout: 60_000, intervals: [500] }).toBeGreaterThanOrEqual(35);
  // Give the page a saved session, then go offline and relaunch.
  await page.getByRole('button', { name: 'Graj' }).click({ force: true });
  // (The leaves take the taps until they are away.)
  await page.waitForFunction(() => {
    const { screen, travel } = (window as never as { __dino: { ctrl: { state: { screen: string; travel: unknown } } } }).__dino.ctrl.state;
    return screen === 'intro' && !travel;
  });
  await page.getByRole('button', { name: 'Szukajmy!' }).click({ force: true });
  await context.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string; loadError: boolean } } } }).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
  expect(await page.evaluate(() => (window as never as { __dino: { ctrl: { state: { loadError: boolean } } } }).__dino.ctrl.state.loadError)).toBe(false);
  await expect(page.getByRole('button', { name: 'Graj dalej' })).toBeVisible();
  await page.getByRole('button', { name: 'Graj dalej' }).click({ force: true });
  // Through the leaves: the maze is another place than the first screen.
  await page.waitForFunction(() => {
    const { screen, travel } = (window as never as { __dino: { ctrl: { state: { screen: string; travel: unknown } } } }).__dino.ctrl.state;
    return screen === 'play' && !travel;
  });
  // A brand-new maze can be generated without network.
  await page.evaluate(() => {
    const d = (window as never as { __dino: { ctrl: { key(d: string): void; state: { maze: { metrics: { solution: number[] }; entranceNode: number; width: number; entrance: { outside: { x: number; y: number } } } } } } }).__dino;
    const m = d.ctrl.state.maze;
    const pos = (id: number): { x: number; y: number } => (id === m.entranceNode ? m.entrance.outside : { x: (id % m.width) + 0.5, y: Math.floor(id / m.width) + 0.5 });
    const nodes = [m.entranceNode, ...m.metrics.solution];
    for (let i = 1; i < nodes.length; i++) {
      const a = pos(nodes[i - 1]!);
      const b = pos(nodes[i]!);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      d.ctrl.key(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    }
  });
  await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 20_000 });
  await page.getByRole('button', { name: 'Kolejna przygoda' }).click({ force: true });
  await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'intro');
  // Its treasure's painted parts come from the cache too (each maze loads its own).
  await page.waitForFunction(() => !!(window as never as { __dino: { game: { scene: { getScene(k: string): { treasureRig: object | null } } } } }).__dino.game.scene.getScene('game').treasureRig, null, { timeout: 10_000 });
  await context.setOffline(false);
});

test('painted UI surfaces and the welcome/opening art load in the production build', async ({ page }) => {
  // With an opening, so the layered curtains are fetched too; it waits behind them for the first tap.
  await page.goto('./?test&opening=hill');
  await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { awaitingTap: boolean } } } }).__dino?.ctrl.state.awaitingTap === true, null, { timeout: 30_000 });
  await page.locator('.tap-start').click();
  await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string } } } }).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
  const urls = await page.evaluate(() => {
    const pick = (sel: string, prop: string, pseudo: string | null = null): string => {
      const el = document.querySelector(sel);
      return el ? getComputedStyle(el, pseudo).getPropertyValue(prop) : '';
    };
    return [
      pick('.intro-card', 'border-image-source'),
      pick('.btn-play .face', 'background-image', '::before'),
      pick('.reset-btn .face', 'background-image', '::before'),
      pick('.intro-card', 'background-image', '::after'),
      // DOM art of the welcome screen and the opening.
      ...['.sign-board', '.vine-loop', '.leaf-banana', '.leaf-bank'].map((sel) => {
        const img = document.querySelector<HTMLImageElement>(sel);
        return img ? `url("${img.src}")` : 'none';
      }),
    ].map((v) => /url\("?([^")]+)"?\)/.exec(v)?.[1] ?? `missing: ${v}`);
  });
  for (const url of urls) {
    expect(url).not.toContain('missing');
    expect(url).not.toContain('assets/assets/');
    const res = await page.request.get(url);
    expect(res.ok(), url).toBe(true);
    expect(res.headers()['content-type'], url).toContain('image/');
  }
});

test("the chosen language's voices are kept for offline play, the other language's are not", async ({ page, context }) => {
  await page.goto('./?test');
  await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string } } } }).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
  // The service worker controls the page (a reload makes it the controller), then the page keeps the Polish voices.
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active), { timeout: 60_000, intervals: [500] }).toBe(true);
  await page.reload();
  await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string } } } }).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
  const counts = async (): Promise<{ pl: number; en: number }> =>
    page.evaluate(async () => {
      const keys = await (await caches.open('dino-voices')).keys();
      return { pl: keys.filter((k) => k.url.includes('/voice/pl/')).length, en: keys.filter((k) => k.url.includes('/voice/en/')).length };
    });
  await expect.poll(async () => (await counts()).pl, { timeout: 90_000, intervals: [1000] }).toBeGreaterThan(90);
  expect((await counts()).en).toBe(0);
  // Offline, a friend still speaks: the clip comes from the voice cache.
  await context.setOffline(true);
  const played = page.waitForResponse((r) => /\/voice\/pl\/tiny-hello-[0-9a-f]{8}\.m4a$/.test(r.url()) && r.ok());
  await page.getByRole('button', { name: 'Miłka' }).click({ force: true });
  await played;
  await context.setOffline(false);
});

test('offline, Giganto still walks to the next place', async ({ page, context }) => {
  type Film = { at: number; scene: { isVisible(): boolean } };
  type Dino = { __dino?: { ctrl: { key(d: string): void; state: { screen: string; world: string; travel: unknown; celebrating: boolean; session: { special: boolean } | null; maze: { metrics: { solution: number[] }; entranceNode: number; width: number; entrance: { outside: { x: number; y: number } } } } }; game: { scene: { getScene(k: string): Film | null } } } };
  const settled = (screen: string): Promise<unknown> => page.waitForFunction((s) => {
    const { state } = (window as never as Dino).__dino?.ctrl ?? {};
    return state?.screen === s && !state.travel && !state.celebrating;
  }, screen, { timeout: 30_000 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dino-mazes:save', JSON.stringify({
      schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true,
      collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5,
      ordinaryCompletionsSinceGiganto: 5, gigantoUnlocked: true, gigantoCompleted: 0, totalCompleted: 5, introDone: true,
    }));
  });
  // (What counts here is where his pictures come from. A small screen is a third of the work for a machine without a graphics card.)
  await page.setViewportSize({ width: 720, height: 500 });
  await page.goto('./?test');
  await settled('welcome');
  // Everything is put away before the service worker takes charge.
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active), { timeout: 60_000, intervals: [500] }).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await settled('welcome');
  const film: Array<{ path: string; cached: boolean }> = [];
  page.on('response', (r) => {
    const { pathname } = new URL(r.url());
    if (/\/assets\/passage\//.test(pathname) && r.ok()) film.push({ path: pathname, cached: r.fromServiceWorker() });
  });
  await page.getByRole('button', { name: 'Graj' }).press('Enter');
  await settled('intro');
  expect(await page.evaluate(() => (window as never as Dino).__dino!.ctrl.state.session?.special)).toBe(true);
  await page.getByRole('button', { name: 'Szukajmy' }).press('Enter');
  await settled('play');
  // The way is fetched while the child draws; so quick a child as this one would be there before it.
  await expect.poll(() => film.some(({ path }) => path.endsWith('/giganto.webp')), { timeout: 15_000 }).toBe(true);
  await page.evaluate(() => {
    const { ctrl } = (window as never as Dino).__dino!;
    const m = ctrl.state.maze;
    const pos = (id: number): { x: number; y: number } => (id === m.entranceNode ? m.entrance.outside : { x: (id % m.width) + 0.5, y: Math.floor(id / m.width) + 0.5 });
    const nodes = [m.entranceNode, ...m.metrics.solution].map(pos);
    nodes.slice(1).forEach((b, i) => {
      const [dx, dy] = [b.x - nodes[i]!.x, b.y - nodes[i]!.y];
      ctrl.key(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    });
  });
  await settled('reward');
  await page.getByRole('button', { name: 'Kolejna przygoda' }).last().click({ force: true });
  await page.waitForFunction(() => {
    const walk = (window as never as Dino).__dino!.game.scene.getScene('passage');
    return !!walk && walk.at > 2000 && walk.scene.isVisible();
  }, null, { timeout: 30_000 });
  await settled('intro');
  expect(await page.evaluate(() => (window as never as Dino).__dino!.ctrl.state.world)).toBe('shallows');
  expect(film.some(({ path }) => path.endsWith('/giganto.json'))).toBe(true);
  expect(film.filter(({ cached }) => !cached)).toEqual([]);
  await context.setOffline(false);
});

test("a version that takes over cannot take the way to the other worlds with it", async ({ page, context }) => {
  type Dino = { __dino?: { ctrl: { state: { screen: string; world: string; travel: unknown } } } };
  await page.addInitScript(() => {
    localStorage.setItem('dino-mazes:save', JSON.stringify({
      schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true,
      collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5,
      ordinaryCompletionsSinceGiganto: 0, gigantoUnlocked: true, gigantoCompleted: 1, totalCompleted: 6, introDone: true,
    }));
  });
  // The code is asked for before the service worker is.
  const asked: string[] = [];
  context.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.goto('./?test');
  await expect.poll(() => page.evaluate(async () => (window as never as Dino).__dino?.ctrl.state.screen === 'welcome' && !!(await navigator.serviceWorker.getRegistration())), { timeout: 30_000 }).toBe(true);
  const code = asked.findIndex((p) => /worldLife-.*\.js$/.test(p));
  expect(code).toBeGreaterThan(-1);
  const worker = asked.findIndex((p) => p.endsWith('/sw.js'));
  if (worker > -1) expect(code).toBeLessThan(worker);
  // The new version deletes this one's files, and the site no longer has them.
  await page.evaluate(async () => {
    for (const k of await caches.keys()) await caches.delete(k);
  });
  await context.route(/(world(Art|Life)|giant\w*)-[^/]*\.js/, (route) => route.fulfill({ status: 404 }));
  await page.getByRole('button', { name: 'Graj' }).click({ force: true });
  await page.waitForFunction(() => (window as never as Dino).__dino?.ctrl.state.screen === 'intro' && !(window as never as Dino).__dino?.ctrl.state.travel, null, { timeout: 30_000 });
  expect(await page.evaluate(() => (window as never as Dino).__dino!.ctrl.state.world)).toBe('shallows');
});
