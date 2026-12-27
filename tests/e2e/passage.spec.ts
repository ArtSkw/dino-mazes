/**
 * Giganto's walk to the next place (giantPassage.ts) in the real game: his maze is solved, the child
 * goes on, he walks to the next place, all the way round the four of them. Every check reads the film's own clock, so a slow
 * machine changes nothing.
 */
import { expect, test, type Page } from '@playwright/test';

type Film = { at: number; beats: { contacts: number[]; swell: number; covered: number; end: number }; pose?: unknown };
type Seen = { sounds: Array<{ name: string; at: number }>; films: number; whole: boolean; buttons: number; friendEarly: boolean; board: boolean; mib: number; list: string[]; shadow: boolean; travelled: string[] };
type Dino = {
  ctrl: { state: { screen: string; travel: { arriving?: true } | null; world: string; celebrating: boolean; session: { special: boolean } | null; maze: { width: number; entranceNode: number; entrance: { outside: { x: number; y: number } }; metrics: { solution: number[] } }; layout: { transform: { ox: number; oy: number; pitch: number } } }; sfx(name: string, ...rest: number[]): void };
  game: { scene: { getScene(key: string): (Film & { textures: { getTextureKeys(): string[]; get(k: string): { source: Array<{ width: number; height: number; glTexture: unknown }> } }; scene: { isVisible(): boolean } }) | null } };
};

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
      collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5 * (gigantoCompleted + 1),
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
  await page.waitForLoadState('networkidle');
}

/** On to the next adventure, with a look at every frame of the way. */
async function goOn(page: Page): Promise<void> {
  await page.evaluate(() => {
    const { ctrl, game } = (window as unknown as { __dino: Dino }).__dino;
    const seen: Seen = { sounds: [], films: 0, whole: false, buttons: 0, friendEarly: false, board: false, mib: 0, list: [], shadow: false, travelled: [] };
    (window as unknown as { __seen: Seen }).__seen = seen;
    const sfx = ctrl.sfx.bind(ctrl);
    ctrl.sfx = (name, ...rest) => {
      seen.sounds.push({ name, at: game.scene.getScene('passage')?.at ?? -1 });
      sfx(name, ...rest);
    };
    let last: unknown = null;
    const frame = (): void => {
      const film = game.scene.getScene('passage');
      if (film && film !== last) seen.films++;
      last = film;
      if (film?.pose && film.at > 1000 && film.at < film.beats.swell) {
        seen.whole = true;
        seen.buttons = Math.max(seen.buttons, Number(getComputedStyle(document.querySelector('.cluster')!).opacity));
        // The next friend's sheets would not fit beside his pictures.
        const sizes = new Map<unknown, [string, number]>();
        for (const k of film.textures.getTextureKeys()) {
          for (const s of film.textures.get(k).source) {
            // The maze's painting is as large as the screen asks; the largest it may be is 2048 x 2048.
            const px = k.startsWith('board') ? 2048 * 2048 : s.width * s.height;
            if (s.glTexture) sizes.set(s.glTexture, [k, (px * 4) / 2 ** 20]);
          }
        }
        const mib = [...sizes.values()].reduce((a, [, n]) => a + n, 0);
        if (mib > seen.mib) {
          seen.mib = mib;
          seen.list = [...sizes.values()].filter(([, n]) => n > 0.4).map(([k, n]) => `${k} ${n.toFixed(1)}`);
        }
        if (film.textures.getTextureKeys().some((k) => /-(stage|stageExtra)/.test(k) && !k.startsWith('chest'))) seen.friendEarly = true;
      }
      if (document.querySelector('.travel-shadow')) seen.shadow = true;
      // From the first moment the leaves part, the collection left behind them is not seen again.
      const board = document.querySelector<HTMLElement>('.overlay.collection')!;
      if (film && document.querySelector('.curtains')!.classList.contains('open') && !board.hidden && getComputedStyle(board).visibility !== 'hidden') seen.board = true;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.getByRole('button', { name: 'Kolejna przygoda' }).last().click({ force: true, timeout: 15_000 });
}

const seen = (page: Page): Promise<Seen> => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);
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

  for (const [done, [world, last]] of WAYS.entries()) test(`to the ${world}: he is seen walking, each step sounds as its foot lands, and the place is there`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await solved(page, done);
    await goOn(page);
    await filmAt(page, 200);
    const contacts = await page.evaluate(() => (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('passage')!.beats.contacts);
    await landed(page, world);
    const s = await seen(page);
    expect(s).toMatchObject({ films: 1, whole: true, buttons: 0, friendEarly: false, board: false, shadow: false });
    console.info(`to the ${world}, pictures on the GPU: ${s.mib.toFixed(1)} MiB (${s.list.join(', ')})`);
    expect(s.mib, s.list.join(', ')).toBeLessThanOrEqual(96);
    const steps = s.sounds.filter(isStep);
    expect(steps.map(({ name }) => name)).toEqual(['bum', 'bum-far', 'bum', 'bum-far', last]);
    steps.forEach(({ at }, i) => {
      expect(at - contacts[i]!, `step ${i}`).toBeGreaterThanOrEqual(0);
      // One frame at the longest the clock allows.
      expect(at - contacts[i]!, `step ${i}`).toBeLessThanOrEqual(50);
    });
    expect(errors).toEqual([]);
    await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
    await settled(page, 'play');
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

  test('a film that cannot be put up: the short door, and the game goes on', async ({ page }) => {
    await solved(page);
    await page.evaluate(() => {
      const { kit } = (window as unknown as { __dino: Dino }).__dino.game.scene.getScene('game') as unknown as { kit: { PassageScene: { prototype: { create(): void } } } };
      kit.PassageScene.prototype.create = () => {
        throw new Error('on purpose');
      };
    });
    await goOn(page);
    await landed(page);
    expect(await seen(page)).toMatchObject({ whole: false, shadow: false });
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
    await page.evaluate(() => (window as unknown as { __dino: { ctrl: { goHome(): void } } }).__dino.ctrl.goHome());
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
    await goOn(page);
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
    await landed(page, world);
    expect((await seen(page)).sounds.some(isStep)).toBe(false);
  });

  test('his pictures never come: the leaves open on the lagoon, without a shadow', async ({ page }) => {
    await page.route(/assets\/passage\//, (route) => route.abort());
    await solved(page);
    await goOn(page);
    await landed(page);
    expect(await seen(page)).toMatchObject({ films: 0, shadow: false });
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
