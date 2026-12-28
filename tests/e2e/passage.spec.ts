/**
 * Giganto's walk to the next place (giantPassage.ts) in the real game: his maze is solved, the child
 * goes on, he walks to the next place, all the way round the four of them. Every check reads the film's own clock, so a slow
 * machine changes nothing.
 */
import { expect, test, type Page, type Request, type Route } from '@playwright/test';

type Film = { at: number; held: number | null; landed: boolean; beats: { contacts: number[]; swell: number; covered: number; end: number }; pose?: unknown };
type Seen = { sounds: Array<{ name: string; at: number }>; films: number; whole: boolean; buttons: number; tooSoon: string[]; board: boolean; mib: number; list: string[]; view: string[] };
type Textures = { on(event: 'addtexture', fn: (key: string) => void): void; exists(k: string): boolean; getTextureKeys(): string[]; get(k: string): { source: Array<{ width: number; height: number; glTexture: unknown }> } };
type Kit = { loadWorldArt(id: string): Promise<unknown>; loadPassage(from: string, to: string): Promise<{ skin?: { ready: boolean } } | null>; PassageScene: { prototype: Record<string, () => void> } };
/** The live scene, with what these tests reach into. */
type Live = { bg: { texture: { key: string } }; kit: Kit; loadKit(): Promise<Kit>; companion: unknown; load: { isLoading(): boolean }; loadStageChest(): void; chars: { ensure(refs: Array<[string, string]>): Promise<void> } };
type Dino = {
  ctrl: { state: { screen: string; travel: { arriving?: true } | null; world: string; celebrating: boolean; session: { special: boolean } | null; maze: { width: number; entranceNode: number; entrance: { outside: { x: number; y: number } }; metrics: { solution: number[] } }; layout: { transform: { ox: number; oy: number; pitch: number } } }; sfx(name: string, ...rest: number[]): void; goHome(): void; worldAhead(): string | null };
  game: { scene: { getScene(key: string): (Film & { textures: Textures; scene: { isVisible(): boolean } }) | null } };
};

/** Which of the game's own files are on their way, which of them a test holds back until `deliver`, and when one last moved. */
const traffic = { coming: new Set<Request>(), held: new Set<Request>(), moved: 0, delivery: Promise.resolve(), deliver: (): void => {} };
const holdBack = (page: Page, what: RegExp): Promise<unknown> => page.route(what, async (route) => {
  traffic.held.add(route.request());
  await traffic.delivery;
  traffic.held.delete(route.request());
  await route.continue();
});
test.beforeEach(({ page }) => {
  traffic.coming.clear();
  traffic.held.clear();
  traffic.delivery = new Promise((resolve) => (traffic.deliver = resolve));
  const move = (r: Request, coming: boolean): void => {
    if (!r.url().includes('/assets/')) return;
    traffic.coming[coming ? 'add' : 'delete'](r);
    traffic.moved = Date.now();
  };
  page.on('request', (r) => move(r, true));
  page.on('requestfinished', (r) => move(r, false));
  page.on('requestfailed', (r) => move(r, false));
});
/** Everything asked for has come and is put up (`networkidle` is true for good once it was true). */
const quiet = (page: Page): Promise<void> => expect.poll(async () => {
  const loading = await page.evaluate(() => ((window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game') as unknown as Live).load.isLoading());
  const awaited = [...traffic.coming].filter((r) => !traffic.held.has(r)).map((r) => r.url());
  if (Date.now() - traffic.moved < 500) awaited.push('half a second');
  if (loading && !traffic.held.size) awaited.push('the loader');
  return awaited;
}, { timeout: 30_000, intervals: [100] }).toEqual([]);

const settled = (page: Page, screen: string): Promise<unknown> =>
  page.waitForFunction((s) => {
    const { state } = (window as unknown as { __dino?: Dino }).__dino?.ctrl ?? {};
    return state?.screen === s && !state.travel;
  }, screen, { timeout: 40_000 });

/** By the keyboard: the button still slides in, and a forced click can land on a friend beside it. */
async function press(page: Page, name: RegExp): Promise<void> {
  const button = page.getByRole('button', { name });
  await expect(button).toBeVisible();
  await button.press('Enter');
}

/** To the solved end of Giganto's maze number `done` + 1, his treasure put away. */
async function solved(page: Page, done = 0): Promise<void> {
  await page.addInitScript((gigantoCompleted) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('dino-mazes:save', JSON.stringify({
      schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true,
      // After him comes Miłka: her sheets are the largest.
      collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: ['tiny-flower'], completedOrdinaryMazes: 5 * (gigantoCompleted + 1),
      ordinaryCompletionsSinceGiganto: 5, gigantoUnlocked: true, gigantoCompleted, totalCompleted: 5 + 6 * gigantoCompleted, introDone: true,
    }));
  }, done);
  await page.goto('?test&world=auto');
  await settled(page, 'welcome');
  await press(page, /^Graj/);
  await settled(page, 'intro');
  expect(await page.evaluate(() => (window as unknown as { __dino: Dino }).__dino.ctrl.state.session?.special)).toBe(true);
  await press(page, /^Szukajmy/);
  await settled(page, 'play');
  const [start, ...rest] = await page.evaluate(() => {
    const { maze, layout } = (window as unknown as { __dino: Dino }).__dino.ctrl.state;
    const t = layout.transform;
    return [maze.entranceNode, ...maze.metrics.solution].map((id) => {
      const p = id === maze.entranceNode ? maze.entrance.outside : { x: (id % maze.width) + 0.5, y: Math.floor(id / maze.width) + 0.5 };
      return { x: t.ox + p.x * t.pitch, y: t.oy + p.y * t.pitch };
    });
  });
  await page.mouse.move(start!.x, start!.y);
  await page.mouse.down();
  for (const p of rest) await page.mouse.move(p.x, p.y, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(() => {
    const { state } = (window as unknown as { __dino: Dino }).__dino.ctrl;
    return state.screen === 'reward' && !state.celebrating;
  }, null, { timeout: 30_000 });
  await quiet(page);
  // Fetched is not unpacked yet: on a busy machine the film would be left out for being late.
  await page.evaluate(async () => {
    const { ctrl, game } = (window as unknown as { __dino: Dino }).__dino;
    const next = ctrl.worldAhead();
    if (next) await (game.scene.getScene('game') as unknown as Live).kit.loadPassage(ctrl.state.world, next);
  });
}

/** All that a maze brings with it. */
const NEXT = /assets\/(characters|treasures|rigs|bg|foliage|trailer|ui)\//;

/**
 * On to the next adventure, with a look at every frame of the way. With `arrival` it does not depend
 * on how fast the pictures come: the film stands still at its first frame and right after the landing
 * until all that was asked for is there, and what the next maze brings comes `at once` or is held
 * back until the landing. `midway`: what to look at while it runs.
 */
async function goOn(page: Page, arrival?: 'at once' | 'late', midway?: () => Promise<void>): Promise<void> {
  if (arrival === 'late') await holdBack(page, NEXT);
  await look(page, !!arrival);
  if (!arrival) return;
  for (const stop of [1, 2]) {
    await page.waitForFunction((n) => (window as unknown as { __stop: number }).__stop === n, stop, { timeout: 40_000 });
    if (stop === 2) traffic.deliver();
    await quiet(page);
    await page.evaluate(() => {
      (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage')!.held = null;
    });
    if (stop === 1) await midway?.();
  }
  await page.waitForFunction(() => !(window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage'), null, { timeout: 20_000 });
}

/** Looks on from now, and presses "Kolejna przygoda". */
async function look(page: Page, stops: boolean): Promise<void> {
  await page.evaluate((stops) => {
    const { ctrl, game } = (window as unknown as { __dino: Dino }).__dino;
    const seen: Seen = { sounds: [], films: 0, whole: false, buttons: 0, tooSoon: [], board: false, mib: 0, list: [], view: [] };
    (window as unknown as { __seen: Seen }).__seen = seen;
    const sfx = ctrl.sfx.bind(ctrl);
    ctrl.sfx = (name, ...rest) => {
      seen.sounds.push({ name, at: game.scene.getScene('passage')?.at ?? -1 });
      sfx(name, ...rest);
    };
    const live = game.scene.getScene('game')! as unknown as Live & { textures: Textures; scene: { isVisible(): boolean } };
    // The next friend's sheets and the fine backdrop would not fit beside his pictures.
    const ensure = live.chars.ensure.bind(live.chars);
    live.chars.ensure = (refs) => {
      if (live.textures.exists('passage-giant')) seen.tooSoon.push(...refs.map((ref) => ref.join('-')));
      return ensure(refs);
    };
    live.textures.on('addtexture', (key) => {
      measure();
      if (live.textures.exists('passage-giant') ? /^char-|-hd$/.test(key) : game.scene.getScene('passage') && /-hd$/.test(key)) seen.tooSoon.push(key);
    });
    // From the reward screen, through the shut leaves (everything of both is there at once), to the friend on stage.
    const measure = (): void => {
      const film = game.scene.getScene('passage');
      const sizes = new Map<unknown, [string, number]>();
      for (const k of live.textures.getTextureKeys()) {
        for (const s of live.textures.get(k).source) {
          // The maze's painting is as large as the screen asks: 2048 x 2048 at most. Of a treasure's picture and parts the largest there are.
          const px = k.startsWith('board') ? 2048 * 2048 : k.startsWith('tr-') ? 316 * 316 : k.startsWith('rig-') && k !== 'rig-shared' ? 660 * 660 : s.width * s.height;
          if (s.glTexture) sizes.set(s.glTexture, [k, (px * 4) / 2 ** 20]);
        }
      }
      const mib = [...sizes.values()].reduce((a, [, n]) => a + n, 0);
      if (mib <= seen.mib) return;
      seen.mib = mib;
      seen.list = [film ? `film at ${Math.round(film.at)}` : `no film, ${ctrl.state.screen}`, ...[...sizes.values()].filter(([, n]) => n > 0.4).map(([k, n]) => `${k} ${n.toFixed(1)}`)];
    };
    const curtains = document.querySelector('.curtains')!;
    let shut = false;
    let last: unknown = null;
    const w = window as unknown as { __stop: number };
    w.__stop = 0;
    const frame = (): void => {
      measure();
      const film = game.scene.getScene('passage');
      if (stops && film && (w.__stop === 0 ? film.held === null : w.__stop === 1 && film.landed)) {
        w.__stop++;
        film.held = film.at;
        // The timer of the last reward screen runs out under the film: it asks for the chest and the fine backdrop.
        if (w.__stop === 1) live.loadStageChest();
      }
      // What is seen between the parting leaves, in order.
      if (curtains.classList.contains('closing')) shut = true;
      else if (shut) {
        const what = film?.scene.isVisible() && film.at < film.beats.covered ? 'film' : live.scene.isVisible() ? 'place' : 'nothing';
        if (seen.view.at(-1) !== what) seen.view.push(what);
      }
      if (film && film !== last) seen.films++;
      last = film;
      if (film?.pose && film.at > 1000 && film.at < film.beats.swell) {
        seen.whole = true;
        seen.buttons = Math.max(seen.buttons, Number(getComputedStyle(document.querySelector('.cluster')!).opacity));
        if (film.textures.getTextureKeys().some((k) => /-(stage|stageExtra)/.test(k) && !k.startsWith('chest'))) seen.tooSoon.push('her sheets');
      }
      // From the first moment the leaves part, the collection left behind them is not seen again.
      const board = document.querySelector<HTMLElement>('.overlay.collection')!;
      if (film && document.querySelector('.curtains')!.classList.contains('open') && !board.hidden && getComputedStyle(board).visibility !== 'hidden') seen.board = true;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }, stops);
  await page.getByRole('button', { name: 'Kolejna przygoda' }).last().click({ force: true, timeout: 15_000 });
}

const seen = (page: Page): Promise<Seen> => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);
/** The same once the next friend is on stage with all her sheets. */
async function seenToTheEnd(page: Page): Promise<Seen> {
  await page.waitForFunction(() => !!((window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game') as unknown as Live).companion, null, { timeout: 20_000 });
  await quiet(page);
  return seen(page);
}
const filmAt = (page: Page, ms: number): Promise<unknown> => page.waitForFunction((t) => ((window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage')?.at ?? 0) > t, ms, { timeout: 40_000 });

/** The ways there are, by how many of his mazes are done: where each leads, and what his last step sounds like. */
const WAYS = [['shallows', 'step-water'], ['glade', 'step-grass'], ['gully', 'step-stones'], ['jungle', 'bum']] as const;
const isStep = ({ name }: { name: string }): boolean => /^(bum|step-)/.test(name);

/** The next place, whole and live, with nothing of the film left. */
async function landed(page: Page, world: string = 'shallows'): Promise<void> {
  await settled(page, 'intro');
  await expect(page.locator('.intro')).toBeVisible();
  await expect(page.locator('.curtains')).toBeHidden();
  await expect(page.locator('.cluster')).toHaveCSS('opacity', '1');
  expect(await page.evaluate(() => {
    const { ctrl, game } = (window as unknown as { __dino: Dino }).__dino;
    const live = game.scene.getScene('game')!;
    return { world: ctrl.state.world, film: !!game.scene.getScene('passage'), left: live.textures.getTextureKeys().filter((k) => k.startsWith('passage-')), live: live.scene.isVisible() };
  })).toEqual({ world, film: false, left: [], live: true });
}

test.describe('Giganto walks to the next place', () => {
  test.describe.configure({ timeout: 120_000 });

  for (const arrival of ['at once', 'late'] as const) for (const [done, [world, last]] of WAYS.entries()) test(`to the ${world}, the next maze's pictures ${arrival}: he is seen walking, each step sounds as its foot lands, and the place is there`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // This one is asked for in his jungle maze already, and may still be on its way in the lagoon.
    if (arrival === 'late') await holdBack(page, /jungle-hd/);
    await solved(page, done);
    const contacts = page.waitForFunction(() => (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage')?.beats?.contacts, null, { timeout: 40_000 }).then((h) => h.jsonValue() as Promise<number[]>);
    await goOn(page, arrival, async () => {
      // On the GPU, and nowhere else: the unpacked copies are let go of.
      const kept = await page.evaluate(() => Object.values(((window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage') as unknown as { art: { images: Record<string, { width: number }> } }).art.images).filter((p) => p instanceof ImageBitmap && p.width).length);
      expect(kept).toBe(0);
    });
    await landed(page, world);
    const s = await seenToTheEnd(page);
    expect(s).toMatchObject({ films: 1, whole: true, buttons: 0, tooSoon: [], board: false, view: ['film', 'place'] });
    console.info(`to the ${world}, ${arrival}, pictures on the GPU at the worst moment: ${s.mib.toFixed(1)} MiB (${s.list.join(', ')})`);
    expect(s.mib, s.list.join(', ')).toBeLessThanOrEqual(96);
    const steps = s.sounds.filter(isStep);
    expect(steps.map(({ name }) => name)).toEqual(['bum', 'bum-far', 'bum', 'bum-far', last]);
    const down = await contacts;
    steps.forEach(({ at }, i) => {
      expect(at - down[i]!, `step ${i}`).toBeGreaterThanOrEqual(0);
      // One frame at the longest the clock allows.
      expect(at - down[i]!, `step ${i}`).toBeLessThanOrEqual(50);
    });
    expect(errors).toEqual([]);
    await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
    await settled(page, 'play');
    // What had no room under the film comes with the maze: the soft backdrop blends into the sharp one and goes.
    if (world === 'jungle') await expect.poll(() => page.evaluate(() => {
      const live = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game') as unknown as Live & { textures: Textures };
      return [live.bg.texture.key, live.textures.exists('bg-jungle')];
    }), { timeout: 15_000 }).toEqual(['bg-jungle-hd', false]);
  });

  for (const [at, done] of [[250, 0], [2400, 0], [5500, 0], [2400, 1], [2400, 2], [2400, 3]] as const) {
    test(`a tap ${at} ms into the way to the ${WAYS[done][0]} brings the end of it and the place, and no more steps`, async ({ page }) => {
      await solved(page, done);
      await goOn(page);
      await filmAt(page, at);
      const { from, steps } = await page.evaluate(() => {
        const film = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage')!;
        document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        return { from: film.at, steps: (window as unknown as { __seen: Seen }).__seen.sounds.filter((s) => /^(bum|step-)/.test(s.name)).length };
      });
      const end = await page.evaluate(() => (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage')!.beats.end);
      expect(end - from).toBeLessThan(1300);
      await landed(page, WAYS[done][0]);
      expect((await seen(page)).sounds.filter(isStep)).toHaveLength(steps);
    });
  }

  test('a key does what a tap does', async ({ page }) => {
    await solved(page);
    await goOn(page);
    await filmAt(page, 1500);
    await page.keyboard.press('Space');
    const { at, end } = await page.evaluate(() => {
      const film = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage')!;
      return { at: film.at, end: film.beats.end };
    });
    expect(end - at).toBeLessThan(1300);
    await landed(page);
  });

  // `create` fails before anything of it is there, `aim` with all its pictures on the GPU: `landed` finds none of them.
  for (const [when, part] of [['at once', 'create'], ['with its pictures already up', 'aim']] as const) test(`a film that cannot be put up, ${when}: the short door, and the game goes on`, async ({ page }) => {
    await solved(page);
    await page.evaluate((name) => {
      const { kit } = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game') as unknown as Live;
      kit.PassageScene.prototype[name] = () => {
        throw new Error('on purpose');
      };
    }, part);
    await goOn(page);
    await landed(page);
    // The friend has her sheets, though Giganto's went before the film was tried.
    expect(await seenToTheEnd(page)).toMatchObject({ whole: false, view: ['place'] });
    await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
    await settled(page, 'play');
  });

  test('a maze that cannot be built behind the film: the leaves open and the way home works', async ({ page }) => {
    await solved(page);
    await page.evaluate(() => {
      const scene = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game') as unknown as Record<string, unknown>;
      scene['buildMaze'] = () => {
        delete scene['buildMaze'];
        throw new Error('on purpose');
      };
    });
    await goOn(page);
    await page.waitForFunction(() => {
      const { ctrl, game } = (window as unknown as { __dino: Dino }).__dino;
      return !ctrl.state.travel && !game.scene.getScene('passage');
    }, null, { timeout: 20_000 });
    await expect(page.locator('.curtains')).toBeHidden();
    await expect(page.locator('#ui')).not.toHaveClass(/filming/);
    await page.evaluate(() => (window as unknown as { __dino: Dino }).__dino.ctrl.goHome());
    await settled(page, 'welcome');
  });

  test('a turned screen lands at once', async ({ page }) => {
    await solved(page);
    await goOn(page);
    await filmAt(page, 1800);
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.height, height: size.width });
    await page.waitForFunction(() => !(window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage'), null, { timeout: 3000 });
    await landed(page);
  });

  for (const [done, [world]] of WAYS.entries()) test(`little motion, to the ${world}: one still picture of him, no steps`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await solved(page, done);
    await goOn(page, 'at once', async () => {
      await filmAt(page, 300);
      const [a, b] = await page.evaluate(async () => {
        const film = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage')!;
        const first = JSON.stringify(film.pose);
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return [first, JSON.stringify(film.pose)];
      });
      expect(a).toBe(b);
      // Nothing of what covers the last step of the film lies in it.
      expect(await page.evaluate(() => {
        const { wash } = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage') as unknown as { wash: { parts: Array<{ type: string; visible: boolean }> } };
        return wash.parts.filter((p) => p.type === 'Image' && p.visible).length;
      })).toBe(0);
    });
    await landed(page, world);
    const s = await seenToTheEnd(page);
    expect(s.sounds.some(isStep)).toBe(false);
    expect(s).toMatchObject({ films: 1, tooSoon: [], view: ['film', 'place'] });
    console.info(`the still to the ${world}, pictures on the GPU at the worst moment: ${s.mib.toFixed(1)} MiB (${s.list.join(', ')})`);
    expect(s.mib, s.list.join(', ')).toBeLessThanOrEqual(96);
  });

  test('his pictures never come: the leaves open on the lagoon itself', async ({ page }) => {
    await page.route(/assets\/passage\//, (route) => route.abort());
    await solved(page);
    await goOn(page);
    await landed(page);
    expect(await seen(page)).toMatchObject({ films: 0, view: ['place'] });
  });

  test('a way whose files hang is given up like any other picture, and can be asked for again', async ({ page }) => {
    // The game waits 8 s for a picture; here half a second.
    await page.addInitScript(() => {
      const later = window.setTimeout.bind(window);
      window.setTimeout = ((fn: () => void, ms?: number) => later(fn, ms === 8000 ? 500 : ms)) as typeof window.setTimeout;
    });
    await page.goto('?test');
    await settled(page, 'welcome');
    const ask = (from: string, to: string): Promise<string> => page.evaluate(async ([a, b]) => {
      const kit = await ((window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game') as unknown as Live).loadKit();
      return Promise.race([kit.loadPassage(a!, b!).then((art) => (art ? 'here' : 'given up')), new Promise<string>((resolve) => window.setTimeout(() => resolve('hangs'), 5000))]);
    }, [from, to]);
    // Two ways: a browser that has the first one's pictures in memory asks for none of them again.
    for (const [file, from, to] of [[/passage\/giganto\.json/, 'gully', 'jungle'], [/passage\/glade-gully\/.*\.webp/, 'glade', 'gully']] as const) {
      const hung: Route[] = [];
      await page.route(file, (route) => void hung.push(route));
      expect(await ask(from, to), String(file)).toBe('given up');
      for (const route of hung) await route.abort();
      await page.unroute(file);
    }
    expect(await ask('glade', 'gully')).toBe('here');
  });

  // The promise is the same one for as long as the pictures are kept.
  const keep = (page: Page): Promise<void> => page.evaluate(() => {
    const w = window as unknown as { __dino: Dino; __way: unknown };
    w.__way = (w.__dino.game.scene.getScene('game') as unknown as Live).kit.loadPassage('jungle', 'shallows');
  });
  const kept = (page: Page): Promise<boolean> => page.evaluate(() => {
    const w = window as unknown as { __dino: Dino; __way: unknown };
    return w.__way === (w.__dino.game.scene.getScene('game') as unknown as Live).kit.loadPassage('jungle', 'shallows');
  });

  test('a way nobody walks is let go: home from his maze, and when another one is asked for', async ({ page }) => {
    await solved(page);
    await keep(page);
    expect(await kept(page)).toBe(true);
    await page.evaluate(() => (window as unknown as { __dino: Dino }).__dino.ctrl.goHome());
    await settled(page, 'welcome');
    expect(await kept(page)).toBe(false);
    await keep(page);
    await page.evaluate(() => void ((window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game') as unknown as Live).kit.loadPassage('shallows', 'glade'));
    expect(await kept(page)).toBe(false);
  });

  test('a film that comes too late is left out and let go', async ({ page }) => {
    await solved(page);
    await keep(page);
    await page.evaluate(() => {
      const { kit } = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game') as unknown as Live;
      const load = kit.loadPassage;
      kit.loadPassage = () => {
        kit.loadPassage = load;
        return new Promise(() => {});
      };
    });
    await goOn(page);
    await landed(page);
    expect(await seen(page)).toMatchObject({ films: 0, view: ['place'] });
    expect(await kept(page)).toBe(false);
  });

  test('"Graj" plays no film, so the welcome screen fetches none', async ({ page }) => {
    // Home from Giganto's maze in the lagoon: "Graj dalej" leads back to it, without him.
    await solved(page, 1);
    await page.evaluate(() => {
      const w = window as unknown as { __dino: Dino; __asked: string[] };
      const { kit } = w.__dino.game.scene.getScene('game') as unknown as Live;
      const [place, way] = [kit.loadWorldArt, kit.loadPassage];
      w.__asked = [];
      kit.loadPassage = (from, to) => {
        w.__asked.push(`the way from ${from} to ${to}`);
        return way(from, to);
      };
      w.__dino.ctrl.goHome();
      kit.loadWorldArt = (id) => {
        w.__asked.push(id);
        return place(id);
      };
    });
    await settled(page, 'welcome');
    const asked = (): Promise<string[]> => page.evaluate(() => (window as unknown as { __asked: string[] }).__asked);
    await expect.poll(asked, { timeout: 15_000 }).toContain('shallows');
    await quiet(page);
    expect((await asked()).filter((name) => name.startsWith('the way'))).toEqual([]);
  });

  test('where his skin moves is worked out during his maze, once for all his films', async ({ page }) => {
    await solved(page);
    const skin = (from: string, to: string): Promise<{ ready: boolean; same: boolean }> => page.evaluate(async ([a, b]) => {
      const w = window as unknown as { __dino: Dino; __skin: unknown };
      const art = await (w.__dino.game.scene.getScene('game') as unknown as Live).kit.loadPassage(a!, b!);
      const same = !!art?.skin && w.__skin === art.skin;
      w.__skin = art?.skin;
      return { ready: !!art?.skin?.ready, same };
    }, [from, to]);
    expect((await skin('jungle', 'shallows')).same).toBe(false);
    // The maze above is solved in no time, so the slices may still be at work: they get there by themselves, before any film.
    await expect.poll(() => skin('jungle', 'shallows'), { timeout: 15_000 }).toEqual({ ready: true, same: true });
    await goOn(page);
    await landed(page);
    expect(await skin('shallows', 'glade')).toEqual({ ready: true, same: true });
  });

  for (const [done, [world]] of WAYS.entries()) test(`only the coming way's pictures are fetched: to the ${world}`, async ({ page }) => {
    const ways = new Set<string>();
    page.on('request', (r) => {
      const way = /assets\/passage\/([a-z]+-[a-z]+)\//.exec(r.url())?.[1];
      if (way) ways.add(way);
    });
    await solved(page, done);
    expect([...ways]).toEqual([`${WAYS[(done + 3) % 4]![0]}-${world}`]);
  });
});
