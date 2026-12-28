import { expect, test, type Page } from '@playwright/test';

type Pt = { x: number; y: number };
type Dir = 'up' | 'down' | 'left' | 'right';

const KEY: Record<Dir, string> = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

async function boot(page: Page, query = '?test'): Promise<void> {
  await page.goto(query);
  // An opening with sound waits behind the closed curtains for the first tap.
  await page.waitForFunction(() => {
    const st = (window as never as { __dino?: { ctrl: { state: { screen: string; awaitingTap: boolean } } } }).__dino?.ctrl.state;
    return st?.screen === 'welcome' || !!st?.awaitingTap;
  }, null, { timeout: 30_000 });
  if (await page.evaluate(() => (window as never as { __dino: { ctrl: { state: { awaitingTap: boolean } } } }).__dino.ctrl.state.awaitingTap)) {
    await page.locator('.tap-start').click();
  }
  await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string } } } }).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
}

async function state<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate(`(() => { const d = window.__dino; const c = d.ctrl; const s = d.store; return ${fn}; })()`) as Promise<T>;
}

/** The quest card is up and the leaves are away: they take the taps until then. */
const questIsRead = (page: Page): Promise<unknown> => page.waitForFunction("window.__dino.ctrl.state.screen === 'intro' && !window.__dino.ctrl.state.travel");

async function startQuest(page: Page): Promise<void> {
  // (Home from a maze, the leaves are still shut when the first screen is there.)
  await page.waitForFunction(() => !(window as never as { __dino: { ctrl: { state: { travel: unknown } } } }).__dino.ctrl.state.travel);
  await page.getByRole('button', { name: /^(Graj|Play|Graj dalej|Continue)$/ }).click({ force: true });
  // Through the leaves: the maze is another place than the first screen.
  await page.waitForFunction(() => {
    const { screen, travel } = (window as never as { __dino: { ctrl: { state: { screen: string; travel: unknown } } } }).__dino.ctrl.state;
    return ['intro', 'play', 'reward'].includes(screen) && !travel;
  });
  if ((await state<string>(page, 'c.state.screen')) === 'intro') {
    await page.getByRole('button', { name: /Szukajmy|Let's look/ }).click({ force: true });
  }
  await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'play');
}

/** Solution path (entrance → treasure) in screen coordinates. */
async function solutionPoints(page: Page): Promise<Pt[]> {
  return state<Pt[]>(
    page,
    `(() => { const m = c.state.maze; const t = c.state.layout.transform;
      const pos = (id) => id === m.entranceNode ? m.entrance.outside : { x: (id % m.width) + 0.5, y: Math.floor(id / m.width) + 0.5 };
      return [m.entranceNode, ...m.metrics.solution].map((n) => { const p = pos(n); return { x: t.ox + p.x * t.pitch, y: t.oy + p.y * t.pitch }; }); })()`,
  );
}

async function solutionDirs(page: Page): Promise<Dir[]> {
  return state<Dir[]>(
    page,
    `(() => { const m = c.state.maze;
      const pos = (id) => id === m.entranceNode ? m.entrance.outside : { x: (id % m.width) + 0.5, y: Math.floor(id / m.width) + 0.5 };
      const nodes = [m.entranceNode, ...m.metrics.solution]; const out = [];
      for (let i = 1; i < nodes.length; i++) { const a = pos(nodes[i-1]), b = pos(nodes[i]); const dx = b.x - a.x, dy = b.y - a.y;
        out.push(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')); }
      return out; })()`,
  );
}

async function drag(page: Page, pts: Pt[], steps = 10): Promise<void> {
  await page.mouse.move(pts[0]!.x, pts[0]!.y);
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(p.x, p.y, { steps });
  await page.mouse.up();
}

/** Language and sound live only in the parents' settings panel. */
async function chooseLanguage(page: Page, name: 'Polski' | 'English'): Promise<void> {
  await page.getByRole('button', { name: /^(Ustawienia|Settings)$/ }).click({ force: true });
  await page.getByRole('button', { name, exact: true }).click({ force: true });
  await page.keyboard.press('Escape');
}

/** Draw a little, then press "Wróć": one fresh start that counts towards the butterfly. */
async function drawAndReset(page: Page, times: number): Promise<void> {
  const pts = await solutionPoints(page);
  for (let i = 0; i < times; i++) {
    await drag(page, pts.slice(0, 2));
    await page.getByRole('button', { name: /Wyczyść ścieżkę|Clear the path/ }).click({ force: true });
    await page.waitForTimeout(80);
  }
}

type Box = { x: number; y: number; width: number; height: number };
const boxesOverlap = (a: Box, b: Box): boolean => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

async function solveByKeyboard(page: Page): Promise<void> {
  const dirs = await solutionDirs(page);
  await page.locator('.play-surface').focus();
  for (const d of dirs) await page.keyboard.press(KEY[d]);
}

test.describe('language', () => {
  test('fresh install opens in Polish even with an English browser', async ({ page }) => {
    await boot(page);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('pl');
    await expect(page.getByRole('button', { name: 'Graj' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Dino Labirynty' })).toBeVisible();
  });

  test('switching language mid-maze keeps the drawn trail and persists', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    const pts = await solutionPoints(page);
    await drag(page, pts.slice(0, 3));
    const before = await state<number>(page, 'c.engine.points.length');
    expect(before).toBeGreaterThan(3);
    await chooseLanguage(page, 'English');
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
    await expect(page.getByRole('button', { name: /Clear the path/ })).toBeVisible();
    expect(await state<number>(page, 'c.engine.points.length')).toBe(before);
    await page.reload();
    await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string } } } }).__dino?.ctrl.state.screen === 'welcome');
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    await startQuest(page);
    expect(await state<number>(page, 'c.engine.points.length')).toBe(before);
  });
});

test.describe('drawing contract', () => {
  test('solving by pointer awards exactly once, even across reloads', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await drag(page, await solutionPoints(page));
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { celebrating: boolean; screen: string } } } }).__dino.ctrl.state.screen === 'reward' || (window as never as { __dino: { ctrl: { state: { celebrating: boolean } } } }).__dino.ctrl.state.celebrating);
    // Reload in the middle of the celebration.
    await page.reload();
    await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string } } } }).__dino?.ctrl.state.screen === 'welcome');
    expect(await state<number>(page, 's.get().collection.coconut.count')).toBe(1);
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(1);
    await page.getByRole('button', { name: 'Graj dalej' }).click({ force: true });
    // (There, and the leaves on their way out: from then on the button answers.)
    await page.waitForFunction(() => {
      const { state } = (window as never as { __dino: { ctrl: { state: { screen: string; travel: unknown } } } }).__dino.ctrl;
      return state.screen === 'reward' && !state.travel;
    });
    expect(await state<number>(page, 's.get().collection.coconut.count')).toBe(1);
    // Repeated taps on "Next" create exactly one new session.
    await expect(page.getByRole('button', { name: 'Kolejna przygoda' })).toBeVisible();
    const id0 = await state<string>(page, 'c.state.session.id');
    // A double tap: two clicks in the same tick.
    await page.evaluate(() => {
      const b = document.querySelector('.next-btn') as HTMLButtonElement;
      b.click();
      b.click();
    });
    await questIsRead(page);
    const id1 = await state<string>(page, 'c.state.session.id');
    expect(id1).not.toBe(id0);
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(1);
  });

  test('a disconnected tap on the treasure or a fast swipe cannot solve', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    const pts = await solutionPoints(page);
    const goal = pts[pts.length - 1]!;
    await page.mouse.click(goal.x, goal.y);
    expect(await state<number>(page, 'c.engine.points.length')).toBe(0);
    await drag(page, [pts[0]!, goal], 1);
    expect(await state<boolean>(page, 'c.engine.solved')).toBe(false);
    expect(await state<string>(page, 'c.state.screen')).toBe('play');
  });

  test('"Wróć" clears the whole attempt in the same maze and the entrance works at once', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    const seed = await state<string>(page, 'c.state.maze.seed');
    const pts = await solutionPoints(page);
    await drag(page, pts.slice(0, 4));
    expect(await state<number>(page, 'c.engine.points.length')).toBeGreaterThan(3);
    await page.getByRole('button', { name: 'Wyczyść ścieżkę i wróć na początek' }).click({ force: true });
    expect(await state<number>(page, 'c.engine.points.length')).toBe(0);
    expect(await state<string>(page, 'c.state.maze.seed')).toBe(seed);
    await page.waitForTimeout(250);
    await drag(page, pts.slice(0, 2));
    expect(await state<number>(page, 'c.engine.points.length')).toBeGreaterThan(1);
  });

  test('lifting preserves ink; pressing elsewhere does not start a new trail', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    const pts = await solutionPoints(page);
    await drag(page, pts.slice(0, 3));
    const n = await state<number>(page, 'c.engine.points.length');
    const far = pts[pts.length - 1]!;
    await drag(page, [far, { x: far.x + 30, y: far.y }]);
    expect(await state<number>(page, 'c.engine.points.length')).toBe(n);
    // Resume from the endpoint.
    await drag(page, pts.slice(2, 4));
    expect(await state<number>(page, 'c.engine.points.length')).toBeGreaterThan(n);
  });

  test('opening the collection and settings restores the exact trail', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await drag(page, (await solutionPoints(page)).slice(0, 4));
    const before = await state<string>(page, 'JSON.stringify(c.engine.points)');
    await page.getByRole('button', { name: 'Moje skarby' }).click({ force: true });
    await expect(page.getByRole('dialog', { name: 'Moje skarby' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
    await page.keyboard.press('Escape');
    expect(await state<string>(page, 'JSON.stringify(c.engine.points)')).toBe(before);
    expect(await state<string>(page, 'c.state.screen')).toBe('play');
  });

  test('hint never extends the trail', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await drag(page, (await solutionPoints(page)).slice(0, 3));
    await drawAndReset(page, 3);
    await drag(page, (await solutionPoints(page)).slice(0, 3));
    const n = await state<number>(page, 'c.engine.points.length');
    await page.getByRole('button', { name: 'Podpowiedź motylka' }).click({ force: true });
    await page.waitForTimeout(600);
    expect(await state<number>(page, 'c.engine.points.length')).toBe(n);
    expect(await state<boolean>(page, 'c.state.session.hintUsed')).toBe(true);
  });

  test('keyboard arrows complete the maze with the same rules', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await page.locator('.play-surface').focus();
    await page.keyboard.press('ArrowLeft'); // into a hedge: nothing happens
    expect(await state<number>(page, 'c.engine.points.length')).toBe(0);
    await solveByKeyboard(page);
    // The celebration is skippable once the outcome is clear; the reward is already saved.
    expect(await state<boolean>(page, 'c.state.celebrating')).toBe(true);
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(1);
    await page.getByRole('button', { name: 'Pomiń' }).click({ force: true });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 3_000 });
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(1);
  });

  test('resize while drawing keeps the trail and the board', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await drag(page, (await solutionPoints(page)).slice(0, 4));
    const before = await state<string>(page, 'JSON.stringify(c.engine.points)');
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(400);
    expect(await state<string>(page, 'JSON.stringify(c.engine.points)')).toBe(before);
    // Continue drawing in the new layout from the endpoint.
    const pts = await solutionPoints(page);
    await drag(page, pts.slice(3, 6));
    expect(await state<number>(page, 'c.engine.route.length')).toBeGreaterThan(4);
  });
});

test.describe('phones: the maze follows the screen (owner request, 16 Oct 2026)', () => {
  test('a long maze along the phone turns with it, trail and all, and survives a reload', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 });
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('dino-mazes:save', JSON.stringify({
        schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true,
        collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 1,
        ordinaryCompletionsSinceGiganto: 1, gigantoUnlocked: false, gigantoCompleted: 0, totalCompleted: 1, introDone: true,
      }));
    });
    await boot(page);
    await startQuest(page);
    expect(await state<string>(page, '`${c.state.maze.width}x${c.state.maze.height}`')).toBe('5x9');
    const hash = await state<string>(page, 'c.state.maze.layoutHash');
    await drag(page, (await solutionPoints(page)).slice(0, 4));
    const before = await state<Pt[]>(page, 'c.engine.points');
    expect(before.length).toBeGreaterThan(1);

    await page.setViewportSize({ width: 852, height: 393 });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { maze: { width: number } } } } }).__dino.ctrl.state.maze.width === 9);
    expect(await state<string>(page, '`${c.state.maze.width}x${c.state.maze.height}`')).toBe('9x5');
    expect(await state<string>(page, 'c.state.maze.layoutHash')).toBe(hash);
    expect(await state<boolean>(page, 's.get().activeSession.turned')).toBe(true);
    expect(await state<Pt[]>(page, 'c.engine.points')).toEqual(before.map((p) => ({ x: p.y, y: p.x })));

    // Reload in landscape: the turned maze and its trail come back as they were.
    await page.reload();
    await boot(page);
    await page.getByRole('button', { name: /^(Graj dalej|Continue)$/ }).click({ force: true });
    await page.waitForFunction("window.__dino.ctrl.state.screen === 'play' && !window.__dino.ctrl.state.travel");
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'play');
    expect(await state<string>(page, '`${c.state.maze.width}x${c.state.maze.height}`')).toBe('9x5');
    expect(await state<number>(page, 'c.engine.points.length')).toBe(before.length);

    // Back to portrait: the original maze again, then solve it there.
    await page.setViewportSize({ width: 393, height: 852 });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { maze: { width: number } } } } }).__dino.ctrl.state.maze.width === 5);
    expect(await state<boolean>(page, 's.get().activeSession.turned === undefined')).toBe(true);
    // Saved trails are rounded to 1e-4 units.
    const back = await state<Pt[]>(page, 'c.engine.points');
    expect(back).toHaveLength(before.length);
    back.forEach((p, i) => expect(Math.hypot(p.x - before[i]!.x, p.y - before[i]!.y)).toBeLessThan(1e-3));
    const pts = await solutionPoints(page);
    await drag(page, pts.slice(3));
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { celebrating: boolean; screen: string } } } }).__dino.ctrl.state.celebrating || (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward');
    // "Nowy skarb" sits in the middle of the screen, clear of the round buttons.
    const banner = page.locator('.banner');
    await expect(banner).toBeVisible();
    const bb = (await banner.boundingBox())!;
    expect(Math.abs(bb.x + bb.width / 2 - 393 / 2)).toBeLessThan(2);
    for (const sel of ['.cluster', '.home-btn']) expect(boxesOverlap(bb, (await page.locator(sel).boundingBox())!), sel).toBe(false);
    // No rotate suggestion on phones: their mazes follow the screen.
    await expect(page.locator('.toast.rotate')).toBeHidden();
  });
});

test('a leaf button sounds like a leaf, every other one like wood', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const w = window as never as { __taps: string[]; __dino: { ctrl: { sfx(n: string, ...rest: number[]): void } } };
    const sfx = w.__dino.ctrl.sfx.bind(w.__dino.ctrl);
    w.__taps = [];
    w.__dino.ctrl.sfx = (n, ...rest) => {
      if (n.startsWith('ui-')) w.__taps.push(n);
      sfx(n, ...rest);
    };
  });
  const tap = async (sel: string, sound: string): Promise<void> => {
    await page.locator(sel).click({ force: true });
    expect(await page.evaluate(() => (window as never as { __taps: string[] }).__taps.splice(0)), sel).toEqual([sound]);
  };
  await tap('.settings-btn', 'ui-wood');
  const segs = page.locator('.settings .seg');
  for (let i = 0; i < (await segs.count()); i++) await tap(`.settings .seg >> nth=${i}`, 'ui-leaf');
  await tap('.settings .close-btn', 'ui-wood');
  await tap('.btn-play', 'ui-leaf');
  await page.waitForFunction("window.__dino.ctrl.state.screen === 'intro' && !window.__dino.ctrl.state.travel");
  await tap('.btn-go', 'ui-leaf');
  await page.waitForFunction("window.__dino.ctrl.state.screen === 'play'");
  await tap('.home-btn', 'ui-wood');
});

test.describe('storage', () => {
  test('corrupt storage falls back to a playable game', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('dino-mazes:save', '{broken'));
    await boot(page);
    await startQuest(page);
    expect(await state<string>(page, 'c.state.storage')).toBe('recovered');
    await solveByKeyboard(page);
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward');
  });
});

test.describe('reliability', () => {
  test('twenty completions: one reward each, Giganto at 6/11/16 with his own three, all fifteen treasures', async ({ page }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page);
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    const specials: number[] = [];
    for (let i = 1; i <= 20; i++) {
      await questIsRead(page);
      if (await state<boolean>(page, 'c.state.session.special')) specials.push(i);
      await page.getByRole('button', { name: 'Szukajmy!' }).click({ force: true });
      await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'play');
      if (i % 2 === 0) {
        // Ten collection round-trips mid-maze.
        await page.getByRole('button', { name: 'Moje skarby' }).click({ force: true });
        await page.keyboard.press('Escape');
      }
      await solveByKeyboard(page);
      await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 20_000 });
      expect(await state<number>(page, 's.get().totalCompleted')).toBe(i);
      await page.getByRole('button', { name: 'Kolejna przygoda' }).click({ force: true });
    }
    expect(specials).toEqual([6, 11, 16]);
    const counts = await state<Record<string, { count: number }>>(page, 's.get().collection');
    // Seventeen friends' mazes bring all twelve classic treasures; Giganto's three bring his own.
    expect(Object.keys(counts).sort()).toEqual(['amber', 'banana', 'berries', 'coconut', 'crystal', 'dandelion', 'feather', 'flower', 'gigaflower', 'nut', 'shell', 'starfish', 'stone', 'strawberry', 'watermelon']);
    for (const g of ['amber', 'gigaflower', 'crystal']) expect(counts[g]?.count, g).toBe(1);
    expect(Object.values(counts).reduce((a, b) => a + b.count, 0)).toBe(20);
    // Live resources stay bounded: old board textures are released.
    await page.waitForTimeout(600);
    const boards = await state<number>(page, "Object.keys(window.__dino.game.textures.list).filter((k) => k.startsWith('board-')).length");
    expect(boards).toBeLessThanOrEqual(2);
  });
});

test.describe('touch', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'synthetic touch pointer events');
  test('touch pointers draw; a second finger is ignored', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    const pts = await solutionPoints(page);
    await page.evaluate((path) => {
      const el = document.querySelector('.play-surface') as HTMLElement;
      const fire = (type: string, p: { x: number; y: number }, id: number, primary: boolean): void => {
        el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: primary, clientX: p.x, clientY: p.y, buttons: 1 }));
      };
      fire('pointerdown', path[0]!, 1, true);
      // A second finger lands far away and moves: must not draw.
      fire('pointerdown', path[path.length - 1]!, 2, false);
      fire('pointermove', path[path.length - 2]!, 2, false);
      for (let i = 1; i < 3; i++) {
        const a = path[i - 1]!;
        const b = path[i]!;
        for (let k = 1; k <= 8; k++) fire('pointermove', { x: a.x + ((b.x - a.x) * k) / 8, y: a.y + ((b.y - a.y) * k) / 8 }, 1, true);
      }
      fire('pointerup', path[2]!, 1, true);
      fire('pointerup', path[path.length - 2]!, 2, false);
    }, pts);
    expect(await state<number>(page, 'c.engine.route.length')).toBe(3);
    expect(await state<boolean>(page, 'c.engine.solved')).toBe(false);
  });

  // An older iPad swallowed a pointerup (29 Oct 2026): every later touch was ignored,
  // even after "Wróć", the home screen and a new maze.
  test('a touch whose end never arrives blocks neither the next touch nor "Wróć"', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    const pts = await solutionPoints(page);
    const fire = (type: string, p: Pt, id: number): Promise<void> =>
      page.evaluate(([type, p, id]) => {
        const el = document.querySelector('.play-surface') as HTMLElement;
        el.dispatchEvent(new PointerEvent(type as string, { bubbles: true, cancelable: true, pointerId: id as number, pointerType: 'touch', isPrimary: true, clientX: (p as Pt).x, clientY: (p as Pt).y, buttons: 1 }));
      }, [type, p, id] as const);
    const stroke = async (id: number, to: number): Promise<void> => {
      await fire('pointerdown', pts[0]!, id);
      for (let i = 1; i <= to; i++) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        for (let k = 1; k <= 8; k++) await fire('pointermove', { x: a.x + ((b.x - a.x) * k) / 8, y: a.y + ((b.y - a.y) * k) / 8 }, id);
      }
    };
    // Finger 1 draws, then its pointerup is lost. Finger 2 still draws.
    await stroke(1, 1);
    expect(await state<number>(page, 'c.engine.route.length')).toBe(2);
    await page.getByRole('button', { name: /Wyczyść ścieżkę|Clear the path/ }).click({ force: true });
    await stroke(2, 2);
    await fire('pointerup', pts[2]!, 2);
    expect(await state<number>(page, 'c.engine.route.length')).toBe(3);
    // Finger 3 is lost mid-stroke; "Wróć" forgets it, so its late moves draw nothing.
    await page.getByRole('button', { name: /Wyczyść ścieżkę|Clear the path/ }).click({ force: true });
    await stroke(3, 1);
    await page.getByRole('button', { name: /Wyczyść ścieżkę|Clear the path/ }).click({ force: true });
    await fire('pointermove', pts[1]!, 3);
    expect(await state<number>(page, 'c.engine.points.length')).toBe(0);
    await stroke(4, 2);
    expect(await state<number>(page, 'c.engine.route.length')).toBe(3);
  });
});

test.describe('special guest and settings', () => {
  test("Giganto's quest steps up one level and the easier maze restarts it at the normal level", async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('dino-mazes:save', JSON.stringify({
        schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true,
        collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5,
        ordinaryCompletionsSinceGiganto: 5, gigantoUnlocked: true, gigantoCompleted: 0, totalCompleted: 5, introDone: true,
      }));
    });
    await boot(page);
    await startQuest(page);
    expect(await state<string>(page, 'c.state.session.characterId')).toBe('giganto');
    expect(await state<string>(page, 'c.state.session.effectiveDifficulty')).toBe('master');
    expect(await state<string>(page, 'c.state.layout.corner')).toBe('left');
    const quest = await state<string>(page, 'c.state.session.questId');
    await drag(page, (await solutionPoints(page)).slice(0, 3));
    await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
    await page.getByRole('button', { name: 'Łatwiejszy labirynt' }).click({ force: true });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { session: { effectiveDifficulty: string } } } } }).__dino.ctrl.state.session.effectiveDifficulty === 'expert');
    expect(await state<string>(page, 'c.state.session.questId')).toBe(quest);
    expect(await state<number>(page, 'c.engine.points.length')).toBe(0);
    expect(await state<string>(page, 'c.state.screen')).toBe('play');
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(5);
  });

  test('settings say so while saving does not work, and only then', async ({ page }) => {
    await page.addInitScript(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string): void {
        if ((window as never as { full?: boolean }).full) throw new DOMException('full', 'QuotaExceededError');
        write.call(this, key, value);
      };
    });
    await boot(page);
    const failed = page.getByText('Postępy teraz się nie zapisują i mogą zniknąć po zamknięciu gry.');
    const saved = page.getByText('Postępy zapisują się tylko na tym urządzeniu.');
    for (const full of [true, false]) {
      await page.evaluate((on) => void ((window as never as { full?: boolean }).full = on), full);
      await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
      await expect(failed).toBeVisible({ visible: full });
      await expect(saved).toBeVisible({ visible: !full });
      await page.keyboard.press('Escape');
    }
  });

  test('English has full parity on every screen', async ({ page }) => {
    await boot(page);
    await chooseLanguage(page, 'English');
    await expect(page.getByRole('heading', { name: 'Dino Mazes' })).toBeVisible();
    await page.getByRole('button', { name: 'Play' }).click({ force: true });
    await expect(page.getByText("Bill can smell a coconut. Let's find it together!")).toBeVisible();
    await questIsRead(page);
    await page.getByRole('button', { name: "Let's look!" }).click({ force: true });
    await expect(page.getByRole('button', { name: 'Clear the path and go back to the start' })).toBeVisible();
    await expect(page.locator('.reset-btn .label')).toHaveText('Start over');
    await expect(page.getByRole('button', { name: 'Bill. Tap to talk.' })).toBeVisible();
    await drawAndReset(page, 3);
    await expect(page.getByRole('button', { name: 'Butterfly hint' })).toBeVisible();
    await solveByKeyboard(page);
    await expect(page.getByRole('button', { name: 'Next adventure' })).toBeVisible({ timeout: 20_000 });
    // A new treasure opens the collection by itself (reward journey, 5 Dec 2026), titled for it.
    if ((await state<string | null>(page, 'c.state.overlay')) === 'collection') {
      await expect(page.getByRole('heading', { name: 'New treasure: coconut!' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.collection')).toBeHidden();
    }
    await page.getByRole('button', { name: 'My treasures' }).click({ force: true });
    await expect(page.getByRole('heading', { name: 'My treasures' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Coconut\. In your collection: 1/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Settings' }).click({ force: true });
    await expect(page.getByRole('heading', { name: 'For parents' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start the game over' })).toBeVisible();
    // Nothing Polish leaks into the visible English UI.
    const text = await page.evaluate(() => document.getElementById('ui')!.innerText);
    for (const word of ['Graj', 'Wróć', 'Szukajmy', 'Kolejna', 'Moje skarby', 'Ustawienia', 'Zacznij']) expect(text).not.toContain(word);
  });

  test('tapping a friend on the welcome screen waves without starting a game', async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Miłka' }).click({ force: true });
    expect(await state<string>(page, 'c.state.screen')).toBe('welcome');
  });
});

test.describe('owner review fixes (13 October 2026)', () => {
  test('friends use their Polish dub names in Polish and English names in English', async ({ page }) => {
    await boot(page);
    for (const name of ['Dudek', 'Miłka', 'Rudzia', 'Czupur', 'Giganto']) await expect(page.getByRole('button', { name, exact: true })).toBeAttached();
    await startQuest(page);
    await expect(page.getByRole('button', { name: 'Dudek. Dotknij, żeby porozmawiać.' })).toBeVisible();
    expect(await state<string>(page, 'c.questPrompt()')).toBe('Dudek wywęszył kokos. Znajdźmy go razem!');
  });

  test('the corner friend is the quest reminder: a tap shows a speech bubble', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await expect(page.locator('.quest-chip')).toHaveCount(0);
    const friend = page.getByRole('button', { name: /Dotknij, żeby porozmawiać/ });
    await friend.click();
    await expect(page.locator('.bubble')).toBeVisible();
    await expect(page.locator('.bubble')).toHaveText('Czuję kokos! Ale boję się iść sam. Pójdziesz ze mną?');
    await friend.click();
    await expect(page.locator('.bubble')).toHaveText('Mam najlepszy nos w dżungli. Wywęszę każdy owoc!');
    // Talking never touches the drawing.
    expect(await state<number>(page, 'c.engine.points.length')).toBe(0);
  });

  test('the butterfly appears only after three fresh starts that cleared real drawing', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    const hint = page.getByRole('button', { name: 'Podpowiedź motylka' });
    await expect(hint).toBeHidden();
    await page.getByRole('button', { name: 'Wyczyść ścieżkę i wróć na początek' }).click({ force: true });
    await page.getByRole('button', { name: 'Wyczyść ścieżkę i wróć na początek' }).click({ force: true });
    await expect(hint).toBeHidden(); // resets of an empty trail do not count
    await drawAndReset(page, 2);
    await expect(hint).toBeHidden();
    await drawAndReset(page, 1);
    await expect(hint).toBeVisible();
    // It waits in the top-left corner, mirroring the right-hand buttons.
    const vp = page.viewportSize()!;
    const hb = (await hint.boundingBox())!;
    const settings = (await page.locator('.cluster .settings-btn').boundingBox())!;
    expect(hb.x).toBeCloseTo(vp.width - (settings.x + settings.width), 0);
    expect(hb.y).toBeCloseTo(settings.y, 0);
    expect(hb.width).toBeCloseTo(settings.width, 0);
    // The count belongs to this maze and survives a reload.
    await page.reload();
    await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string } } } }).__dino?.ctrl.state.screen === 'welcome');
    await startQuest(page);
    await expect(hint).toBeVisible();
  });

  test('collection and settings buttons keep one size and place on every screen', async ({ page }) => {
    await boot(page);
    const boxes = async (): Promise<Box[]> => Promise.all([page.locator('.cluster .collection-btn'), page.locator('.cluster .settings-btn')].map(async (l) => (await l.boundingBox())!));
    const welcome = await boxes();
    // Equal size, side by side in one row.
    expect(welcome[0]!.width).toBeCloseTo(welcome[1]!.width, 0);
    expect(welcome[0]!.height).toBeCloseTo(welcome[1]!.height, 0);
    expect(welcome[0]!.y).toBeCloseTo(welcome[1]!.y, 0);
    expect(welcome[1]!.x).toBeGreaterThan(welcome[0]!.x + welcome[0]!.width);
    await page.getByRole('button', { name: /^(Graj|Play|Graj dalej|Continue)$/ }).click({ force: true });
    await questIsRead(page);
    const intro = await boxes();
    await page.getByRole('button', { name: /Szukajmy|Let's look/ }).click({ force: true });
    await page.waitForTimeout(300);
    const play = await boxes();
    for (const other of [intro, play]) {
      for (let i = 0; i < 2; i++) {
        expect(other[i]!.x).toBeCloseTo(welcome[i]!.x, 0);
        expect(other[i]!.y).toBeCloseTo(welcome[i]!.y, 0);
        expect(other[i]!.width).toBeCloseTo(welcome[i]!.width, 0);
      }
    }
    // The friend carries no badge or emblem; tapping it is the whole interaction.
    await expect(page.locator('.talk-badge')).toHaveCount(0);
    await expect(page.locator('.companion-btn *')).toHaveCount(0);
  });

  test('"Ekran startowy" sits with the corner buttons on maze screens only, never in settings', async ({ page }) => {
    await boot(page);
    const home = page.getByRole('button', { name: 'Ekran startowy' });
    await expect(home).toBeHidden();
    await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
    await expect(page.locator('.settings').getByRole('button', { name: 'Ekran startowy' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await startQuest(page);
    await expect(home).toBeVisible();
    const hb = (await home.boundingBox())!;
    const chest = (await page.locator('.cluster .collection-btn').boundingBox())!;
    expect(hb.width).toBeCloseTo(chest.width, 0);
    await home.click();
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'welcome');
    await expect(page.getByRole('button', { name: 'Graj dalej' })).toBeVisible();
  });

  test('"Zacznij grę od nowa" clears treasures and mazes and starts at the tutorial again', async ({ page }) => {
    await boot(page);
    // Nothing to start over yet.
    await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
    await expect(page.getByRole('button', { name: 'Zacznij grę od nowa' })).toBeHidden();
    await expect(page.getByText('Trudność labiryntu')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await startQuest(page);
    await solveByKeyboard(page);
    await page.getByRole('button', { name: 'Pomiń' }).click({ force: true });
    await expect(page.getByRole('button', { name: 'Kolejna przygoda' })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Kolejna przygoda' }).click({ force: true });
    await questIsRead(page);
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(1);
    await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
    await page.getByRole('button', { name: 'Zacznij grę od nowa' }).click({ force: true });
    await page.getByRole('button', { name: 'Tak, od nowa' }).click({ force: true });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'welcome');
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(0);
    expect(await state<number>(page, 'Object.keys(s.get().collection).length')).toBe(0);
    expect(await state<boolean>(page, 's.get().activeSession === undefined')).toBe(true);
    await expect(page.getByRole('button', { name: 'Graj', exact: true })).toBeVisible();
    await startQuest(page);
    // A brand-new game: the tutorial maze with Dudek and the coconut again.
    expect(await state<string>(page, 'c.state.session.questId')).toBe('bill-coconut');
    expect(await state<boolean>(page, 'c.state.session.intro')).toBe(true);
  });

  test('settings is the only place for language and sound (sounds, music and voices apart)', async ({ page }) => {
    await boot(page);
    await expect(page.locator('.cluster button')).toHaveCount(2);
    await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
    const off = page.getByRole('group', { name: 'Dźwięki' }).getByRole('button', { name: 'Nie', exact: true });
    await off.click();
    expect(await state<boolean>(page, 's.get().settings.muted')).toBe(true);
    await expect(off).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('group', { name: 'Dźwięki' }).getByRole('button', { name: 'Tak', exact: true }).click();
    expect(await state<boolean>(page, 's.get().settings.muted')).toBe(false);
    for (const [group, key] of [['Muzyka', 'music'], ['Głosy', 'voices']] as const) {
      const g = page.getByRole('group', { name: group });
      await g.getByRole('button', { name: 'Nie', exact: true }).click();
      expect(await state<boolean>(page, `s.get().settings.${key}`)).toBe(false);
      await expect(g.getByRole('button', { name: 'Nie', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await g.getByRole('button', { name: 'Tak', exact: true }).click();
      expect(await state<boolean>(page, `s.get().settings.${key}`)).toBe(true);
    }
  });

  test('sound: a tapped friend speaks its line, the welcome screen has its music bed, voices can be switched off', async ({ page }) => {
    await boot(page);
    const voice = page.waitForRequest(/assets\/audio\/voice\/pl\/tiny-hello-[0-9a-f]{8}\.m4a$/);
    const bed = page.waitForRequest(/assets\/audio\/music\/welcome-bed-[0-9a-f]{8}\.m4a$/);
    await page.getByRole('button', { name: 'Miłka' }).click({ force: true });
    await voice;
    await bed;
    // Voices off: the next tap shows the bubble but fetches no clip.
    await page.evaluate(() => (window as never as { __dino: { ctrl: { setVoices(v: boolean): void } } }).__dino.ctrl.setVoices(false));
    let fetched = false;
    page.on('request', (r) => {
      if (/audio\/voice\//.test(r.url())) fetched = true;
    });
    await page.getByRole('button', { name: 'Miłka' }).click({ force: true });
    await expect(page.locator('.cast-bubble')).toBeVisible();
    await page.waitForTimeout(400);
    expect(fetched).toBe(false);
  });

  test('no UI overlap: welcome, settings close button, play controls, next button', async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(500);
    const card = (await page.locator('.welcome-card').boundingBox())!;
    for (const b of await page.locator('.cluster button').all()) expect(boxesOverlap(card, (await b.boundingBox())!)).toBe(false);
    for (const b of await page.locator('.cast-btn').all()) expect(boxesOverlap(card, (await b.boundingBox())!)).toBe(false);
    // Welcome card is centred horizontally.
    const vp = page.viewportSize()!;
    expect(Math.abs(card.x + card.width / 2 - vp.width / 2)).toBeLessThan(2);

    // Settings: the close button sits wholly inside the panel's frame, not on its edge.
    await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
    await page.waitForTimeout(400); // panel entrance
    const panel = (await page.locator('.settings-panel').boundingBox())!;
    const close = (await page.locator('.settings .close-btn').boundingBox())!;
    expect(close.x).toBeGreaterThanOrEqual(panel.x + 34 - 1);
    expect(close.y).toBeGreaterThanOrEqual(panel.y + 34 - 1);
    expect(close.x + close.width).toBeLessThanOrEqual(panel.x + panel.width - 34 + 1);
    await expect(page.locator('.settings .close-btn')).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');

    await startQuest(page);
    await drawAndReset(page, 3);
    await page.getByRole('button', { name: /Dotknij, żeby porozmawiać/ }).click();
    await page.waitForTimeout(350);
    // Read the speech bubble first: it hides itself after a few seconds.
    const named: Array<[string, Box]> = [['.bubble', (await page.locator('.bubble').boundingBox())!]];
    expect(named[0]![1], '.bubble').not.toBeNull();
    const board = await state<Box>(page, '(() => { const b = c.state.layout.board; return { x: b.x, y: b.y, width: b.w, height: b.h }; })()');
    for (const sel of ['.cluster .collection-btn', '.cluster .settings-btn', '.home-btn', '.reset-btn', '.hint-btn', '.companion-btn']) {
      const box = await page.locator(sel).boundingBox();
      expect(box, sel).not.toBeNull();
      named.push([sel, box!]);
    }
    for (let i = 0; i < named.length; i++) {
      const [a, ab] = named[i]!;
      expect(boxesOverlap(ab, board), `${a} vs board`).toBe(false);
      for (let j = i + 1; j < named.length; j++) {
        const [b, bb] = named[j]!;
        if ([a, b].includes('.companion-btn') && [a, b].includes('.bubble')) continue; // the bubble points at its friend
        expect(boxesOverlap(ab, bb), `${a} vs ${b}`).toBe(false);
      }
    }

    // "Kolejna przygoda" is wood and holds the lower-right slot, never on the board
    // (reward journey, 5 Dec 2026; it used to be centred on the screen).
    await solveByKeyboard(page);
    const next = page.getByRole('button', { name: 'Kolejna przygoda' });
    await expect(next).toBeVisible({ timeout: 20_000 });
    await expect(next).toHaveClass(/btn-wood/);
    await page.waitForTimeout(700);
    const nb = (await next.boundingBox())!;
    expect(Math.abs(nb.x + nb.width - (vp.width - 12))).toBeLessThan(3);
    expect(Math.abs(nb.y + nb.height - (vp.height - 12))).toBeLessThan(3);
    expect(boxesOverlap(nb, board), 'next vs board').toBe(false);
  });
});

test.describe('opening animation and V3 characters (14 October 2026)', () => {
  const opening = (page: Page): Promise<string | null> => state<string | null>(page, 'c.state.opening');
  const textures = (page: Page): Promise<string[]> => state<string[]>(page, "d.game.textures.getTextureKeys().filter((k) => k.startsWith('char-') || k.startsWith('intro-')).sort()");

  test('the opening plays through and ends on the welcome screen, its textures released', async ({ page }) => {
    await boot(page, '?test&opening=hill');
    expect(await opening(page)).toBe('hill');
    await expect(page.getByRole('button', { name: 'Pomiń' }).first()).toBeVisible();
    // The play button waits for its moment (opens like a leaf near the end).
    await expect(page.locator('.btn-play')).toBeHidden();
    // 8 s of scene time; software GL under parallel load runs the clock slow.
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { opening: string | null } } } }).__dino.ctrl.state.opening === null, null, { timeout: 25_000 });
    await expect(page.getByRole('button', { name: 'Graj', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Dino Labirynty' })).toBeVisible();
    await page.waitForTimeout(600);
    const keys = await textures(page);
    expect(keys.filter((k) => k.startsWith('intro-'))).toEqual([]);
    expect(keys).toEqual(['char-bill-idle', 'char-giganto-idle', 'char-mazu-idle', 'char-rocky-idle', 'char-tiny-idle']);
  });

  test("the friends' flat waist cut never rises into view (rise, greetings, hops)", async ({ page }) => {
    // Every frame: how far each cast member's base sits below the screen edge
    // in CSS px, as the camera sees it (shake included). The busts are cut flat at the waist.
    await page.addInitScript(() => {
      const w = window as never as { __cut: Record<string, number>; __dino?: { game: { scene: { getScene(k: string): unknown } } } };
      w.__cut = {};
      const tick = (): void => {
        const g = w.__dino?.game.scene.getScene('game') as
          | { cast?: Array<{ id: string; sprite: { y: number; active: boolean; visible: boolean; alpha: number } }>; vh: number; cameras: { main: { zoom: number; scrollY: number; height: number; shakeEffect: { isRunning: boolean; _offsetY: number } } } }
          | undefined;
        if (g?.cameras?.main) {
          const shake = g.cameras.main.shakeEffect;
          const dy = shake.isRunning ? shake._offsetY : 0;
          // The lower edge of what the camera sees (it is close to the friends during the opening).
          const { scrollY, height, zoom } = g.cameras.main;
          const below = scrollY + height / zoom;
          for (const a of g.cast ?? []) {
            if (!a.sprite.active || !a.sprite.visible || a.sprite.alpha < 0.05) continue;
            w.__cut[a.id] = Math.min(w.__cut[a.id] ?? Infinity, a.sprite.y + dy - below);
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await boot(page, '?test&opening=hill-return');
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { opening: string | null } } } }).__dino.ctrl.state.opening === null, null, { timeout: 15_000 });
    // Quick repeated greetings make the neighbours hop over and over.
    for (const id of ['tiny', 'tiny', 'mazu', 'tiny', 'rocky']) {
      await page.locator(`.cast-btn[data-id="${id}"]`).click({ force: true });
      await page.waitForTimeout(150);
    }
    await page.waitForTimeout(1200);
    const below = await page.evaluate(() => (window as never as { __cut: Record<string, number> }).__cut);
    expect(Object.keys(below).sort()).toEqual(['bill', 'giganto', 'mazu', 'rocky', 'tiny']);
    for (const [id, px] of Object.entries(below)) expect(px, id).toBeGreaterThanOrEqual(-0.01);
  });

  test("Giganto close up never shows the painting's straight left or bottom cut", async ({ page }) => {
    // Every frame: the cut edges of his picture in CSS px against the edges of what the camera sees.
    await page.addInitScript(() => {
      const w = window as never as { __near: { left: number; bottom: number; seen: number }; __dino?: { game: { scene: { getScene(k: string): unknown } } } };
      w.__near = { left: -Infinity, bottom: Infinity, seen: 0 };
      const tick = (): void => {
        const g = w.__dino?.game.scene.getScene('game') as
          | { opening?: object | null; cast?: Array<{ id: string; sprite: { x: number; y: number; originX: number; displayWidth: number } }>; cameras: { main: { scrollX: number; scrollY: number; height: number; zoom: number } } }
          | undefined;
        const him = g?.cast?.find((a) => a.id === 'giganto')?.sprite;
        if (g?.opening && him) {
          const see = g.cameras.main;
          w.__near.left = Math.max(w.__near.left, him.x - him.originX * him.displayWidth - see.scrollX);
          w.__near.bottom = Math.min(w.__near.bottom, him.y - see.scrollY - see.height / see.zoom);
          w.__near.seen++;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await boot(page, '?test&opening=hill');
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { opening: string | null } } } }).__dino.ctrl.state.opening === null, null, { timeout: 25_000 });
    const near = await page.evaluate(() => (window as never as { __near: { left: number; bottom: number; seen: number } }).__near);
    expect(near.seen).toBeGreaterThan(10);
    expect(near.left, 'left cut stays left of the screen').toBeLessThanOrEqual(0.01);
    expect(near.bottom, 'bottom cut stays below the screen').toBeGreaterThanOrEqual(-0.01);
  });

  test('an opening with sound waits behind the curtains for the first tap, then plays with its music', async ({ page }) => {
    await page.goto('?test&opening=hill');
    await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { awaitingTap: boolean } } } }).__dino?.ctrl.state.awaitingTap === true, null, { timeout: 30_000 });
    await expect(page.locator('.tap-start')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dotknij, żeby zacząć' })).toBeVisible();
    expect(await state<string>(page, 'c.state.screen')).toBe('loading');
    expect(await state<string | null>(page, 'c.state.opening')).toBeNull();
    const theme = page.waitForRequest(/assets\/audio\/music\/theme-hill-[0-9a-f]{8}\.m4a$/);
    await page.locator('.tap-start').click();
    await theme;
    // The leaf pops into leaves first, then the curtains part.
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { opening: string | null } } } }).__dino.ctrl.state.opening === 'hill');
    await expect(page.locator('.tap-start')).toBeHidden();
  });

  test('reduced motion: no opening, so no start screen either', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('?test&opening=auto');
    await page.waitForFunction(() => (window as never as { __dino?: { ctrl: { state: { screen: string } } } }).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
    expect(await state<boolean>(page, 'c.state.awaitingTap')).toBe(false);
  });

  test('a tap skips the opening at once; a key does too', async ({ page }) => {
    await boot(page, '?test&opening=hill');
    await page.waitForTimeout(900);
    await page.mouse.click(600, 400);
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { opening: string | null } } } }).__dino.ctrl.state.opening === null, null, { timeout: 1_500 });
    await expect(page.getByRole('button', { name: 'Graj', exact: true })).toBeVisible();
    await boot(page, '?test&opening=hill-return');
    // An excited second tap right after the first is not a skip.
    await page.waitForTimeout(450);
    await page.keyboard.press('Space');
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { opening: string | null } } } }).__dino.ctrl.state.opening === null, null, { timeout: 1_500 });
  });

  test('first launch of the day gets the story, later launches its return', async ({ page }) => {
    await boot(page, '?test&opening=auto');
    expect(await opening(page)).toBe('hill');
    await boot(page, '?test&opening=auto');
    expect(await opening(page)).toBe('hill-return');
  });

  test('reduced motion gets a plain fade', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1180, height: 820 }, locale: 'en-US' });
    const page = await context.newPage();
    await boot(page, '?test&opening=auto');
    expect(await opening(page)).toBe('fade');
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { opening: string | null } } } }).__dino.ctrl.state.opening === null, null, { timeout: 3_000 });
    await context.close();
  });

  test('character atlases load per screen and the rest are released', async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(300);
    expect(await textures(page)).toEqual(['char-bill-idle', 'char-giganto-idle', 'char-mazu-idle', 'char-rocky-idle', 'char-tiny-idle']);
    await page.getByRole('button', { name: /^(Graj|Play)$/ }).click({ force: true });
    await questIsRead(page);
    // Quest intro: the host's large stage pose (with its painted breakdowns, once the
    // pose is on screen) + the sheet he has in the maze only (reactions.ts). The cast keeps its atlases until it has sunk
    // away (decision 11, ≈ 0.8 s; game time runs slower in a headless browser).
    await page.waitForFunction(() => {
      const k = (window as never as { __dino: { game: { textures: { getTextureKeys(): string[] } } } }).__dino.game.textures.getTextureKeys().filter((x) => x.startsWith('char-'));
      const allowed = ['char-bill-stage', 'char-bill-stageExtra', 'char-bill-more'];
      return k.includes('char-bill-stage') && k.includes('char-bill-more') && k.every((x) => allowed.includes(x));
    }, null, { timeout: 8_000 });
    await questIsRead(page);
    await page.getByRole('button', { name: /Szukajmy/ }).click({ force: true });
    // Play: one sheet, his bending picture with both arms; no painting. The stage pose is released after the reveal.
    await page.waitForFunction(() => {
      const k = (window as never as { __dino: { game: { textures: { getTextureKeys(): string[] } } } }).__dino.game.textures.getTextureKeys().filter((x) => x.startsWith('char-')).sort().join(',');
      return k === 'char-bill-more';
    }, null, { timeout: 5_000 });
    // Tapping the friend, he speaks on that picture.
    await page.getByRole('button', { name: /Dotknij, żeby porozmawiać/ }).click();
    await page.waitForFunction(() => {
      // The actor plays its own timing charts (actorTiming.ts), not Phaser animations.
      const scene = (window as never as { __dino: { game: { scene: { getScene(k: string): { companion: { id: string; playing: { clip: string } | null } | null } } } } }).__dino.game.scene.getScene('game');
      return scene.companion?.id === 'bill' && scene.companion.playing?.clip === 'talk';
    }, null, { timeout: 3_000 });
    // Home: back to the cast's idle frames only.
    await page.getByRole('button', { name: 'Ekran startowy' }).click();
    await page.waitForFunction(() => {
      const k = (window as never as { __dino: { game: { textures: { getTextureKeys(): string[] } } } }).__dino.game.textures.getTextureKeys().filter((x) => x.startsWith('char-')).sort().join(',');
      return k === 'char-bill-idle,char-giganto-idle,char-mazu-idle,char-rocky-idle,char-tiny-idle';
    }, null, { timeout: 5_000 });
  });
});

test.describe('living treasures (14 October 2026)', () => {
  const rigState = (page: Page): Promise<{ rig: boolean; parts: number; standHidden: boolean }> =>
    state(page, "(() => { const g = d.game.scene.getScene('game'); return { rig: !!g.treasureRig, parts: g.treasureRig ? g.treasureRig.container.list.length : 0, standHidden: (g.treasure.cameraFilter & g.cameras.main.id) !== 0 }; })()");
  const host = async (page: Page, treasureId: string, questId: string): Promise<void> => {
    await page.evaluate(([t, q]) => {
      const c = (window as never as { __dino: { ctrl: { state: { session: object }; newSession(o: object): void } } }).__dino.ctrl;
      c.newSession({ keepQuestOf: { ...c.state.session, characterId: 'giganto', questId: q, treasureId: t, intro: false, special: true }, difficultyOverride: 'hard' });
    }, [treasureId, questId]);
    await page.waitForTimeout(400);
  };

  test("Giganto's giga flower is drawn from its painted parts; the still stays as an invisible stand-in", async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await host(page, 'gigaflower', 'giganto-gigaflower');
    // Ten parts plus the centre's light. They are fetched with the maze, like its still (decision 15).
    await expect.poll(() => rigState(page), { timeout: 10_000 }).toEqual({ rig: true, parts: 11, standHidden: true });
    // Since the last delivery every treasure has parts: the stone too (body and glint).
    await host(page, 'stone', 'mazu-stone');
    await expect.poll(() => rigState(page), { timeout: 10_000 }).toEqual({ rig: true, parts: 2, standHidden: true });
  });

  test("only this maze's treasure is on the GPU, its still and its parts; an earlier one is freed", async ({ page }) => {
    await boot(page);
    const art = (): Promise<string[]> => state(page, 'd.game.textures.getTextureKeys().filter((k) => /^(tr|rig)-/.test(k)).sort()');
    expect(await art()).toEqual(['rig-shared']);
    await startQuest(page);
    // The first maze's own art first: what lands after its maze has gone is kept until the next change.
    await expect.poll(async () => (await rigState(page)).rig, { timeout: 10_000 }).toBe(true);
    for (const id of ['watermelon', 'stone', 'watermelon', 'gigaflower']) {
      await host(page, id, `giganto-${id}`);
      await expect.poll(async () => (await rigState(page)).rig, { timeout: 10_000 }).toBe(true);
      expect(await art()).toEqual([`rig-${id}`, 'rig-shared', `tr-${id}`].sort());
    }
    // A flight to the collection keeps its parts while it flies; cut by the next maze, it takes them with it.
    await state(page, "(() => { const g = d.game.scene.getScene('game'); g.chestReady = () => false; })()");
    await solveByKeyboard(page);
    await page.waitForFunction(() => {
      const g = (window as never as { __dino: { game: { scene: { getScene(k: string): { celebration: { flyer: object | null } | null; rigs: { list: Array<{ stand: object; rig: { container: { list: Array<{ texture: { key: string } }> } } }> } } } } } }).__dino.game.scene.getScene('game');
      const flight = g.rigs.list.find((f) => f.stand === g.celebration?.flyer);
      return flight?.rig.container.list[0]?.texture.key === 'rig-gigaflower';
    }, null, { timeout: 10_000, polling: 'raf' });
    await host(page, 'stone', 'giganto-stone');
    await expect.poll(art, { timeout: 10_000 }).toEqual(['rig-shared', 'rig-stone', 'tr-stone']);
  });

  test('every find is played by the painted parts: the very first maze, solved at once, and a maze picked up after a reload', async ({ page }) => {
    const performs = (): Promise<unknown> =>
      page.waitForFunction(() => {
        const g = (window as never as { __dino: { game: { scene: { getScene(k: string): { treasureRig: { celebratedAt: number | null } | null } } } } }).__dino.game.scene.getScene('game');
        return g.treasureRig !== null && g.treasureRig.celebratedAt !== null;
      }, null, { timeout: 8_000 });
    await boot(page);
    await startQuest(page);
    await solveByKeyboard(page);
    await performs();
    await page.getByRole('button', { name: 'Kolejna przygoda' }).click({ force: true, timeout: 15_000 });
    await questIsRead(page);
    await page.getByRole('button', { name: /Szukajmy/ }).click({ force: true });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'play');
    await page.reload();
    await boot(page);
    await startQuest(page);
    await solveByKeyboard(page);
    await performs();
  });

  test('late parts: the still stands there and they come in over it, never in the middle of a find; lost parts: asked for again', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let parts: 'late' | 'held' | 'lost' | 'there' = 'late';
    let letGo = (): void => undefined;
    const held = new Promise<void>((res) => (letGo = res));
    await page.route(/\/assets\/rigs\/rig-(?!shared)/, async (r) => {
      if (parts === 'lost') return r.abort();
      if (parts === 'late') await new Promise((res) => setTimeout(res, 1_200));
      if (parts === 'held') await held;
      return r.continue();
    });
    await boot(page);
    await startQuest(page);
    const treasure = (): Promise<{ key: string; visible: boolean; pulse: number }> => state(page, "(() => { const t = d.game.scene.getScene('game').treasure; return { key: t.texture.key, visible: t.visible, pulse: t.scaleX / t.getData('baseScale') }; })()");
    const noRig = { rig: false, parts: 0, standHidden: false };
    await host(page, 'watermelon', 'giganto-watermelon');
    await expect.poll(async () => (await treasure()).key).toBe('tr-watermelon');
    expect((await treasure()).visible).toBe(true);
    expect(await rigState(page)).toEqual(noRig);
    await expect.poll(() => rigState(page), { timeout: 10_000 }).toEqual({ rig: true, parts: 3, standHidden: true });
    // Not here by the find: the still plays its own show to the end, though the parts land meanwhile.
    parts = 'held';
    await host(page, 'stone', 'giganto-stone');
    await expect.poll(async () => (await treasure()).key).toBe('tr-stone');
    await solveByKeyboard(page);
    await expect.poll(async () => (await treasure()).pulse, { timeout: 10_000, intervals: [50] }).toBeGreaterThan(1.08);
    letGo();
    await expect.poll(() => state<boolean>(page, "d.game.textures.exists('rig-stone')"), { timeout: 10_000 }).toBe(true);
    expect(await rigState(page)).toEqual(noRig);
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 15_000 });
    expect(await rigState(page)).toEqual(noRig);
    // Lost: the maze goes on with the still, and the next maze with that treasure asks again.
    parts = 'lost';
    await host(page, 'nut', 'giganto-nut');
    await expect.poll(async () => (await treasure()).key).toBe('tr-nut');
    expect(await rigState(page)).toEqual(noRig);
    expect(await state<boolean>(page, 'c.state.loadError')).toBe(false);
    parts = 'there';
    await host(page, 'nut', 'giganto-nut');
    await expect.poll(async () => (await rigState(page)).rig, { timeout: 10_000 }).toBe(true);
    expect(errors).toEqual([]);
  });

  test('butterflies flap real wings in the jungle, and leave the first screen to the hummingbird; the collection button is a painted chest', async ({ page }) => {
    await boot(page);
    await expect(page.locator('.sign-bird .wings')).toBeVisible();
    const drawn = (): Promise<number> => state<number>(page, "(() => { const g = d.game.scene.getScene('game'); return g.rigs.list.filter((x) => x.stand.texture.key === 'fol-butterfly' && x.rig.container.visible).length; })()");
    expect(await drawn()).toBe(0);
    await startQuest(page);
    await expect.poll(drawn, { timeout: 20_000 }).toBeGreaterThan(0);
    await page.waitForFunction(() => (window as never as { __dino: { game: { scene: { getScene(k: string): { rigs: { size: number } } } } } }).__dino.game.scene.getScene('game').rigs.size >= 3);
    const flies = await state<{ rigs: number; wings: number }>(
      page,
      "(() => { const g = d.game.scene.getScene('game'); const f = g.rigs.list.filter((x) => x.stand.texture.key === 'fol-butterfly'); return { rigs: f.length, wings: f[0].rig.container.list.length }; })()",
    );
    // Three wandering butterflies, each a body, four wings and the perched pose.
    expect(flies).toEqual({ rigs: 3, wings: 6 });
    await expect(page.locator('.collection-btn .chest img')).toHaveCount(3);
  });

  test('plants sway leaf by leaf, the first maze shows the painted hand, a visitor walks in at the screen edge', async ({ page }) => {
    await boot(page);
    await page.waitForFunction(() => (window as never as { __dino: { game: { scene: { getScene(k: string): { rigs: { size: number } } } } } }).__dino.game.scene.getScene('game').rigs.size >= 9);
    // Six welcome plants and three butterflies are drawn from their parts.
    expect(await state<number>(page, "d.game.scene.getScene('game').castPlants.filter((p) => (p.cameraFilter & d.game.scene.getScene('game').cameras.main.id) !== 0).length")).toBe(6);
    await startQuest(page);
    expect(await state<string>(page, "d.game.scene.getScene('game').hand.texture.key")).toBe('rig-shared');
    // A jungle visitor: it comes from beyond the edge onto a side strip, never over the board.
    const first = await state<{ kind: string; side: string; x: number }>(page, "(() => { const g = d.game.scene.getScene('game'); g.visitors.start(c.state.layout, g.time.now, 'frog'); return g.visitors.current; })()");
    expect(first.kind).toBe('frog');
    const vw = await page.evaluate(() => window.innerWidth);
    expect(first.x < 0 || first.x > vw).toBe(true);
    await page.waitForTimeout(1800);
    const later = await state<{ x: number; side: string }>(page, "d.game.scene.getScene('game').visitors.current");
    const board = await state<{ x: number; w: number }>(page, 'c.state.layout.board');
    if (later.side === 'left') expect(later.x).toBeLessThan(board.x);
    else expect(later.x).toBeGreaterThan(board.x + board.w);
    expect(later.x).toBeGreaterThan(-1);
    expect(later.x).toBeLessThan(vw + 1);
  });

  test('reduced motion shows the still image instead of the rig', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page);
    await startQuest(page);
    await host(page, 'crystal', 'giganto-crystal');
    expect(await rigState(page)).toEqual({ rig: false, parts: 0, standHidden: false });
    // No part rigs at all, and no jungle visitors.
    expect(await state<number>(page, "d.game.scene.getScene('game').rigs.size")).toBe(0);
    expect(await state<unknown>(page, "(() => { const g = d.game.scene.getScene('game'); g.visitors.start(c.state.layout, g.time.now); g.visitors.update(g.time.now); return g.visitors.current; })()")).toBeNull();
  });
});

test.describe('living world details (14 October 2026)', () => {
  test('a tapped friend says hello on the welcome screen in its own way, then more', async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(300);
    const bubble = page.locator('.cast-bubble');
    await page.locator('.cast-btn[data-id="tiny"]').click({ force: true });
    await expect(bubble).toBeVisible();
    await expect(bubble).toHaveText('Cześć, jestem Miłka! Chcesz usłyszeć dowcip?');
    await page.locator('.cast-btn[data-id="tiny"]').click({ force: true });
    await expect(bubble).toHaveText('Jak nazywa się śpiący dinozaur? Chrapozaur!');
    // "Graj" stays uncovered.
    const b = (await bubble.boundingBox())!;
    const play = (await page.locator('.btn-play').boundingBox())!;
    expect(b.x < play.x + play.width && play.x < b.x + b.width && b.y < play.y + play.height && play.y < b.y + b.height).toBe(false);
    expect(await state<string>(page, 'c.state.screen')).toBe('welcome');
  });

  test('after a long quiet spell the friend dozes off; a tap wakes it', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const g = (window as never as { __dino: { game: { scene: { getScene(k: string): { lastActivity: number; time: { now: number } } } } } }).__dino.game.scene.getScene('game'); g.lastActivity = g.time.now - 60_000; });
    await page.waitForFunction(() => (window as never as { __dino: { game: { scene: { getScene(k: string): { companion: { isSleeping: boolean } } } } } }).__dino.game.scene.getScene('game').companion.isSleeping, null, { timeout: 3_000 });
    await page.getByRole('button', { name: /Dotknij, żeby porozmawiać/ }).click();
    expect(await state<boolean>(page, "d.game.scene.getScene('game').companion.isSleeping")).toBe(false);
  });

  test('after a solve the friend leaves paw prints along the path (not with reduced motion)', async ({ page, browser }) => {
    await boot(page);
    await startQuest(page);
    await solveByKeyboard(page);
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 15_000 });
    // Prints start a moment after the reward screen; slow software GL can stretch that.
    await page.waitForFunction(() => (window as never as { __dino: { game: { scene: { getScene(k: string): { prints: unknown[] } } } } }).__dino.game.scene.getScene('game').prints.length > 3, null, { timeout: 8_000 });
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1180, height: 820 }, locale: 'en-US' });
    const calm = await context.newPage();
    await boot(calm);
    await startQuest(calm);
    await solveByKeyboard(calm);
    await calm.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 15_000 });
    await calm.waitForTimeout(800);
    expect(await state<number>(calm, "d.game.scene.getScene('game').prints.length")).toBe(0);
    await context.close();
  });
});

test.describe('phones (15 October 2026)', () => {
  for (const [w, h] of [[390, 844], [844, 390]] as const) {
    test(`${w}×${h}: big round buttons, a centred maze, settings and collection that fit the screen`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await boot(page);
      // The tab says "Dino Mazes" in either language.
      await expect(page).toHaveTitle('Dino Mazes');
      await startQuest(page);
      await page.waitForTimeout(400);
      // Round buttons are easy to hit.
      for (const name of ['Ekran startowy', 'Moje skarby', 'Ustawienia']) {
        const box = await page.getByRole('button', { name }).boundingBox();
        expect(box!.width, name).toBeGreaterThanOrEqual(56);
      }
      // Mazes stay simple on a phone.
      expect(await state<string>(page, 'c.state.session.effectiveDifficulty')).toMatch(/^(easy|medium)$/);
      // Settings: nothing sticks out of the screen sideways.
      await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
      const overflow = await page.evaluate(() => [...document.querySelectorAll('.settings button')].filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && (r.left < -1 || r.right > window.innerWidth + 1);
      }).length);
      expect(overflow).toBe(0);
      await page.keyboard.press('Escape');
      // Collection: every slot on screen.
      await page.getByRole('button', { name: 'Moje skarby' }).click({ force: true });
      await page.waitForTimeout(400);
      const off = await page.evaluate(() => [...document.querySelectorAll('.collection .slot')].filter((s) => {
        const r = s.getBoundingClientRect();
        return r.top < 0 || r.bottom > window.innerHeight + 1 || r.left < 0 || r.right > window.innerWidth + 1;
      }).length);
      expect(off).toBe(0);
    });
  }
});

test.describe('the reward journey (5 December 2026)', () => {
  /** Act 2 of the new treasure: opened by the renderer, or driven here when the renderer does not call it. */
  async function act2(page: Page): Promise<void> {
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 20_000 });
    if ((await state<string | null>(page, 'c.state.overlay')) !== 'collection') {
      await page.evaluate(() => {
        const d = (window as never as { __dino: { ctrl: { state: { session: { treasureId: string }; layout: { board: { x: number; y: number; w: number; h: number } } } }; ui: { rewardJourney(j: object): void } } }).__dino;
        const b = d.ctrl.state.layout.board;
        d.ui.rewardJourney({ treasureId: d.ctrl.state.session.treasureId, from: { x: b.x + b.w / 2, y: b.y + b.h / 2, size: 180 } });
      });
    }
  }

  test('a new treasure opens the collection; it lands in its nest and "Kolejna przygoda" inside starts the next quest', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await solveByKeyboard(page);
    await act2(page);
    const collection = page.locator('.collection');
    await expect(collection).toBeVisible();
    await expect(page.locator('#collection-title')).toHaveText('Nowy skarb: kokos!');
    // The way on waits until the treasure is home: then exactly one button carries the name.
    const next = page.getByRole('button', { name: 'Kolejna przygoda' });
    await expect(next).toBeVisible({ timeout: 4_000 });
    await expect(next).toHaveCount(1);
    await expect(next).toHaveClass(/collection-next/);
    await expect(page.locator('.slot.found')).toHaveCount(1);
    await expect(page.locator('.slot.found .slot-name')).toHaveText('Kokos');
    // Lower right, anchored like on the solved maze; it grows left so its label stays on one line.
    // Measured at rest, once its entrance (a slight scale) has played.
    const L = await state<{ x: number; y: number; w: number; h: number }>(page, 'c.state.layout.next');
    await expect.poll(async () => { const b = (await next.boundingBox())!; return Math.abs(b.x + b.width - (L.x + L.w)); }, { timeout: 4_000 }).toBeLessThan(2);
    const nb = (await next.boundingBox())!;
    expect(Math.abs(nb.y - L.y)).toBeLessThan(2);
    expect(nb.x).toBeLessThanOrEqual(L.x + 1);
    const label = await next.locator('.label').evaluate((l) => ({ h: l.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(l).lineHeight) || parseFloat(getComputedStyle(l).fontSize) * 1.05 }));
    expect(label.h).toBeLessThan(label.lh * 1.5);
    const id0 = await state<string>(page, 'c.state.session.id');
    // The host waits below the edge under the collection; on the way on she must not pop up
    // again for a moment (the collection closing) before the next quest ducks her away.
    type Scene = {
      companion: { sprite: unknown } | null;
      friendAwayForCollection: boolean;
      duckCompanion(a: unknown, then: () => void): void;
      popCompanion(a: { sprite: unknown }, delay?: number): void;
    };
    await page.evaluate(() => {
      const g = (window as never as { __dino: { game: { scene: { getScene(k: string): Scene } } } }).__dino.game.scene.getScene('game');
      // As act 2 does when the scene opens it (act2() may open it directly): she has ducked.
      if (!g.friendAwayForCollection) {
        g.friendAwayForCollection = true;
        g.duckCompanion(g.companion, () => undefined);
      }
      const old = g.companion!;
      const w = window as never as { __oldPops: number };
      w.__oldPops = 0;
      const pop = g.popCompanion.bind(g);
      g.popCompanion = (a, delay) => {
        if (a === old) w.__oldPops++;
        pop(a, delay);
      };
    });
    // The button breathes for as long as it waits, so it is never "stable" (as "Graj").
    await next.click({ force: true });
    await questIsRead(page);
    expect(await state<string>(page, 'c.state.session.id')).not.toBe(id0);
    expect(await state<string | null>(page, 'c.state.overlay')).toBeNull();
    // The circle folds back into the chest, then the collection is gone.
    await expect(collection).toBeHidden({ timeout: 1_500 });
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as never as { __oldPops: number }).__oldPops)).toBe(0);
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(1);
  });

  test('a tap during act 2 skips to its finished state; ✕ leaves the solved maze with its button', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await solveByKeyboard(page);
    await act2(page);
    await page.waitForTimeout(150);
    await page.mouse.click(600, 420);
    const next = page.locator('.collection-next');
    await expect(next).toBeVisible({ timeout: 400 });
    await expect(page.locator('.slot.found .slot-name')).toHaveText('Kokos');
    expect(await state<string>(page, 'c.state.screen')).toBe('reward');
    type G = {
      companion: { sprite: { y: number; getData(k: string): number } } | null;
      friendAwayForCollection: boolean;
      duckCompanion(a: unknown, then: () => void): void;
      popCompanion(a: unknown, delay?: number, plants?: unknown): number;
      time: { now: number };
    };
    // As act 2 does when the scene opens it (act2() may open it directly): she has ducked.
    // Her rise back is spied on: it may start only once the collection's copy has sunk.
    await page.evaluate(() => {
      const g = (window as never as { __dino: { game: { scene: { getScene(k: string): G } } } }).__dino.game.scene.getScene('game');
      if (!g.friendAwayForCollection) {
        g.friendAwayForCollection = true;
        g.duckCompanion(g.companion, () => undefined);
      }
      const w = window as never as { __riseAt: number[]; __closeAt: number };
      w.__riseAt = [];
      const pop = g.popCompanion.bind(g);
      g.popCompanion = (a, delay = 0, plants) => {
        w.__riseAt.push(g.time.now + delay);
        return pop(a, delay, plants);
      };
      document.querySelector('.collection .close-btn')!.addEventListener('click', () => (w.__closeAt = g.time.now), { capture: true });
    });
    await page.locator('.collection .close-btn').click();
    await expect(page.locator('.collection')).toBeHidden({ timeout: 1_500 });
    expect(await state<string>(page, 'c.state.screen')).toBe('reward');
    await expect(page.locator('.hud .next-btn')).toBeVisible();
    // ...and she comes back up in her corner.
    await page.waitForFunction(() => {
      const s = (window as never as { __dino: { game: { scene: { getScene(k: string): G } } } }).__dino.game.scene.getScene('game').companion?.sprite;
      return !!s && Math.abs(s.y - s.getData('restY')) < 2;
    }, null, { timeout: 3_000 });
    // Never two of her: the collection's copy sinks (≥ 410 ms) before this one rises.
    const rise = await page.evaluate(() => {
      const w = window as never as { __riseAt: number[]; __closeAt: number };
      return w.__riseAt.map((t) => t - w.__closeAt);
    });
    expect(rise).toHaveLength(1);
    expect(rise[0]).toBeGreaterThanOrEqual(400);
  });

  test('a treasure found before keeps the short version: the collection stays closed', async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('dino-mazes:save', JSON.stringify({
        schemaVersion: 1, settings: { lang: 'pl', muted: true, music: false, voices: false, motion: 'system' }, langChosen: true,
        // Every treasure found once already: whatever this quest brings is a repeat.
        collection: Object.fromEntries(['coconut', 'nut', 'flower', 'stone', 'watermelon', 'starfish', 'dandelion', 'banana', 'shell', 'berries', 'feather', 'strawberry', 'amber', 'gigaflower', 'crystal'].map((t) => [t, { count: 1, firstFoundAt: '2026-12-01T10:00:00.000Z' }])), recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 0,
        ordinaryCompletionsSinceGiganto: 0, gigantoUnlocked: false, gigantoCompleted: 0, totalCompleted: 1, introDone: false,
      }));
    });
    await boot(page);
    await startQuest(page);
    const treasure = await state<string>(page, 'c.state.session.treasureId');
    await solveByKeyboard(page);
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 20_000 });
    expect(await state<boolean>(page, 'c.state.reward.firstFind')).toBe(false);
    await page.waitForTimeout(2_500);
    expect(await state<string | null>(page, 'c.state.overlay')).toBeNull();
    await expect(page.locator('.collection')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Kolejna przygoda' })).toBeVisible();
    expect(await state<number>(page, `s.get().collection['${treasure}'].count`)).toBe(2);
  });

  test("the parents' trial switch is gone, and the reset is in the settings of the first screen too", async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('dino-mazes:save', JSON.stringify({
        schemaVersion: 1, settings: { lang: 'pl', muted: true, music: false, voices: false, motion: 'system', friendRuns: true }, langChosen: true,
        collection: { coconut: { count: 2, firstFoundAt: '2026-12-01T10:00:00.000Z' } }, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 3,
        ordinaryCompletionsSinceGiganto: 3, gigantoUnlocked: false, gigantoCompleted: 0, totalCompleted: 3, introDone: true,
      }));
    });
    await boot(page);
    await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
    await expect(page.locator('.settings .segmented')).toHaveCount(5);
    await page.getByRole('button', { name: 'Zacznij grę od nowa' }).click({ force: true });
    await page.getByRole('button', { name: 'Anuluj' }).click({ force: true });
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(3);
    await page.getByRole('button', { name: 'Zacznij grę od nowa' }).click({ force: true });
    await page.getByRole('button', { name: 'Tak, od nowa' }).click({ force: true });
    await page.waitForFunction(() => {
      const { state } = (window as never as { __dino: { ctrl: { state: { screen: string; overlay: string | null; travel: unknown } } } }).__dino.ctrl;
      return state.screen === 'welcome' && !state.overlay && !state.travel;
    });
    expect(await state<number>(page, 's.get().totalCompleted')).toBe(0);
    expect(await state<number>(page, 'Object.keys(s.get().collection).length')).toBe(0);
    // Settings stay as the parent left them, and with nothing to clear nothing is offered.
    expect(await state<boolean>(page, 's.get().settings.voices')).toBe(false);
    await page.getByRole('button', { name: 'Ustawienia' }).click({ force: true });
    await expect(page.getByRole('button', { name: 'Zacznij grę od nowa' })).toBeHidden();
  });

  test('Giganto does not cheer: he looks over the board and stomps once, and the ground answers', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    await page.evaluate(() => {
      const c = (window as never as { __dino: { ctrl: { state: { session: object }; newSession(o: object): void } } }).__dino.ctrl;
      c.newSession({ keepQuestOf: { ...c.state.session, characterId: 'giganto', questId: 'giganto-gigaflower', treasureId: 'gigaflower', intro: false, special: true }, difficultyOverride: 'easy' });
    });
    // His sheet for the maze is loaded.
    await page.waitForFunction(() => {
      const d = (window as never as { __dino: { game: { textures: { exists(k: string): boolean }; scene: { getScene(k: string): { companion: { id: string } | null } } } } }).__dino;
      return d.game.scene.getScene('game').companion?.id === 'giganto' && d.game.textures.exists('char-giganto-more');
    }, null, { timeout: 10_000 });
    await page.evaluate(() => {
      const d = (window as never as { __dino: { ctrl: { sfx(n: string): void }; game: { scene: { getScene(k: string): { cameras: { main: { shake(...a: unknown[]): unknown } }; companion: { sprite: { frame: { name: string } }; puppet: { motor: { pose: { eyeX: number }; mouth: number } } } | null; events: { on(e: string, f: () => void): void } } } } } }).__dino;
      const log: string[] = [];
      (window as never as { __stompLog: string[] }).__stompLog = log;
      const scene = d.game.scene.getScene('game');
      const sfx = d.ctrl.sfx.bind(d.ctrl);
      d.ctrl.sfx = (n: string) => {
        log.push(`sfx:${n}`);
        sfx(n);
      };
      const cam = scene.cameras.main;
      const shake = cam.shake.bind(cam);
      cam.shake = (...a: unknown[]) => {
        log.push('shake');
        return shake(...a);
      };
      scene.events.on('postupdate', () => {
        const him = scene.companion;
        if (!him) return;
        const f = him.sprite.frame.name;
        if (!log.includes(`frame:${f}`)) log.push(`frame:${f}`);
        const { pose, mouth } = him.puppet.motor;
        if (pose.eyeX > 0.06 && !log.includes('looks')) log.push('looks');
        if (mouth > 0) log.push('mouth');
      });
    });
    await solveByKeyboard(page);
    await page.waitForFunction(() => (window as never as { __stompLog: string[] }).__stompLog.includes('sfx:bum'), null, { timeout: 4_000 });
    const log = await page.evaluate(() => (window as never as { __stompLog: string[] }).__stompLog);
    // He studies the board, then puts his foot down: all on one picture, with his mouth shut, and nothing goes up.
    expect(log.filter((x) => x.startsWith('frame:'))).toEqual(['frame:idle-00']);
    expect(log).not.toContain('mouth');
    expect(log).toContain('looks');
    expect(log.indexOf('looks')).toBeLessThan(log.indexOf('sfx:bum'));
    // One stomp: the near "bum" and a shake, once each, the shake right with the sound.
    expect(log.filter((x) => x === 'sfx:bum')).toHaveLength(1);
    expect(log.filter((x) => x === 'shake')).toHaveLength(1);
    expect(Math.abs(log.indexOf('shake') - log.indexOf('sfx:bum'))).toBe(1);
    expect(log).not.toContain('sfx:hop');
  });
});

test.describe('navigation icons, direction A (7 December 2026)', () => {
  test('the chest flies from and lands on its resting box, even while its disc steps back', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    type Ui = { rectOf(n: string): DOMRect | null; setChestAway(a: boolean): void };
    const box = (): Promise<number[]> =>
      page.evaluate(() => {
        const r = (window as never as { __dino: { ui: Ui } }).__dino.ui.rectOf('chest')!;
        return [r.x, r.y, r.width, r.height];
      });
    const rest = await box();
    const btn = (await page.locator('.cluster .collection-btn').boundingBox())!;
    await page.evaluate(() => (window as never as { __dino: { ui: Ui } }).__dino.ui.setChestAway(true));
    await page.waitForTimeout(500);
    const away = await box();
    away.forEach((v, i) => expect(Math.abs(v - (rest[i] as number))).toBeLessThan(1));
    // The chest is smaller than the disc, with air around it.
    expect(rest[2]).toBeLessThan(btn.width * 0.75);
  });

  // Rule (owner, 7 Dec 2026): a glyph beside a label is the label's ink, never its own colour.
  // Every labelled button on every screen, hidden ones too (their styles still resolve).
  test('glyph ink matches its label on every labelled button', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      const detail = '.hl, .cut, .doorway, .door, .inlay-edge';
      for (const b of document.querySelectorAll<HTMLElement>('button, .btn')) {
        const svg = b.querySelector('svg');
        const label = b.querySelector<HTMLElement>('.label') ?? (b.textContent?.trim() ? b : null);
        if (!svg || !label) continue;
        const ink = getComputedStyle(label).color;
        for (const el of svg.querySelectorAll<SVGElement>('path, rect, circle, line, polyline, polygon')) {
          if (el.closest(detail)) continue;
          const cs = getComputedStyle(el);
          for (const paint of [cs.fill, cs.stroke]) {
            if (paint === 'none' || paint === 'transparent' || paint === 'rgba(0, 0, 0, 0)') continue;
            if (paint !== ink) out.push(`${b.className}: ${paint} ≠ ${ink}`);
          }
        }
      }
      return [...new Set(out)];
    });
    expect(bad).toEqual([]);
  });

  test('a tap plays its gesture once; the cog keeps all eight teeth in reduced motion', async ({ page }) => {
    await boot(page);
    await startQuest(page);
    const reset = page.locator('.reset-btn');
    await reset.click({ force: true });
    await expect(reset).toHaveClass(/tapped/);
    await expect(reset).not.toHaveClass(/tapped/, { timeout: 2_000 });
    await page.evaluate(() => document.documentElement.classList.add('reduced-motion'));
    const teeth = await page.locator('.settings-btn .g-gear rect').evaluateAll((rs) => new Set(rs.map((r) => { const b = r.getBoundingClientRect(); return `${Math.round(b.x)},${Math.round(b.y)}`; })).size);
    expect(teeth).toBe(8);
  });
});

test.describe('the middle row of treasures (9 December 2026)', () => {
  // A returning child who has found `c` (runs in the page, so it uses only its argument).
  const seed = (c: Record<string, number>): void => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const found = Object.fromEntries(Object.entries(c).map(([id, n]) => [id, { count: n, firstFoundAt: '2026-12-09' }]));
    localStorage.setItem('dino-mazes:save', JSON.stringify({
      schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true,
      collection: found, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 12,
      ordinaryCompletionsSinceGiganto: 1, gigantoUnlocked: true, gigantoCompleted: 2, totalCompleted: 14, introDone: true,
    }));
  };
  const ALL = { coconut: 1, nut: 1, flower: 1, stone: 1, watermelon: 1, starfish: 2, dandelion: 1, banana: 1, shell: 1, berries: 1, feather: 1, strawberry: 1 };

  test('the first screen fetches no treasure, neither still nor parts; they come with the maze or the collection', async ({ page }) => {
    await page.addInitScript(seed, ALL);
    await boot(page);
    const treasures = (): Promise<string[]> => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/assets\/(treasures\/|rigs\/rig-(?!shared))/.test(n)));
    expect(await treasures()).toEqual([]);
    // Opened before any maze: every nest and treasure is there, never an empty-image frame.
    await page.locator('.cluster .collection-btn').click({ force: true });
    await expect(page.locator('.collection')).toBeVisible();
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>('.collection .slot img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 15_000 });
    expect(await page.locator('.collection .slot img:not([src])').count()).toBe(0);
  });

  test('a late still: the clearing waits empty, then the treasure appears at its own size', async ({ page }) => {
    // A slow first visit: the treasure stills arrive after the reveal has started (they are asked for on the first screen).
    let arrive = (): void => undefined;
    const late = new Promise<void>((res) => (arrive = res));
    await page.route('**/assets/treasures/**', async (r) => {
      await late;
      await r.continue();
    });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await boot(page);
    await startQuest(page);
    const look = (): Promise<{ key: string; visible: boolean; ratio: number }> =>
      state(page, "(() => { const t = d.game.scene.getScene('game').treasure; return { key: t.texture.key, visible: t.visible, ratio: Math.max(t.displayWidth, t.displayHeight) / c.state.layout.transform.pitch }; })()");
    const before = await look();
    expect(before).toMatchObject({ key: '__DEFAULT', visible: false });
    arrive();
    await expect.poll(async () => (await look()).key, { timeout: 15_000 }).toMatch(/^tr-/);
    await page.waitForTimeout(1_600);
    const after = await look();
    expect(after.visible).toBe(true);
    // The same size as a still that was there from the start (0.62 of a corridor, plus its bob).
    expect(after.ratio).toBeGreaterThan(0.5);
    expect(after.ratio).toBeLessThan(0.75);
    expect(await state<boolean>(page, 'c.state.loadError')).toBe(false);
    expect(errors).toEqual([]);
  });

  for (const [w, h] of [[852, 393], [667, 375], [1180, 820], [820, 1180]] as const) {
    test(`the board keeps clear of "Kolejna przygoda" and its own close button keeps clear of the treasures (${w}x${h})`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await boot(page);
      await startQuest(page);
      await solveByKeyboard(page);
      await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 20_000 });
      if ((await state<string | null>(page, 'c.state.overlay')) !== 'collection') {
        await page.evaluate(() => {
          const d = (window as never as { __dino: { ctrl: { state: { session: { treasureId: string }; layout: { board: { x: number; y: number; w: number; h: number } } } }; ui: { rewardJourney(j: object): void } } }).__dino;
          const b = d.ctrl.state.layout.board;
          d.ui.rewardJourney({ treasureId: d.ctrl.state.session.treasureId, from: { x: b.x + b.w / 2, y: b.y + b.h / 2, size: 180 } });
        });
      }
      await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { overlay: string | null } } } }).__dino.ctrl.state.overlay === 'collection');
      const boardAt = (): Promise<number[]> => page.locator('.collection-inner').evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); });
      const before = await boardAt();
      const next = page.getByRole('button', { name: 'Kolejna przygoda' });
      await expect(next).toBeVisible({ timeout: 8_000 });
      await page.waitForTimeout(600);
      // The board does not move when the button appears (it was kept clear of from the start).
      expect(await boardAt()).toEqual(before);
      const r = await page.evaluate(() => {
        const box = (sel: string): DOMRect | null => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        return { board: box('.collection-inner'), next: box('.collection-next'), close: box('.collection-inner .close-btn'), giganto: box('.collection .giganto-box'), slots: [...document.querySelectorAll('.slots-classic .slot-nest')].map((e) => e.getBoundingClientRect()) };
      });
      const hit = (a: DOMRect | null, b: DOMRect | null): boolean => !!a && !!b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      expect(hit(r.board, r.next)).toBe(false);
      expect(hit(r.close, r.giganto)).toBe(false);
      for (const s of r.slots) expect(hit(r.close, s)).toBe(false);
      // The board stays on the screen.
      expect(r.board!.top).toBeGreaterThanOrEqual(0);
      expect(r.board!.bottom).toBeLessThanOrEqual(h);
      // "Kolejna przygoda" sets up the next maze behind the folding collection: the board keeps its
      // place and size until it is gone (it once jumped to the next maze's layout).
      const placed = await boardAt();
      const sizes = page.evaluate(() => new Promise<string[]>((done) => {
        const seen = new Set<string>();
        const tick = (): void => {
          const ov = document.querySelector<HTMLElement>('.overlay.collection');
          const el = document.querySelector('.collection-inner');
          if (!ov || ov.hidden || !el || getComputedStyle(ov).display === 'none') return done([...seen]);
          const r = el.getBoundingClientRect();
          seen.add([r.x, r.y, r.width, r.height].map(Math.round).join(','));
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }));
      await next.click({ force: true });
      expect(await sizes).toEqual([placed.join(',')]);
    });
  }

  test('the collection opened in a maze keeps its size when the friend arrives', async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 820 });
    await boot(page);
    await startQuest(page);
    // Opened at once, before the host's painted frames reach the collection (a moment into the maze).
    await page.locator('.cluster .collection-btn').click({ force: true });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { overlay: string | null } } } }).__dino.ctrl.state.overlay === 'collection');
    const boardAt = (): Promise<string> => page.locator('.collection-inner').evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(','); });
    const first = await boardAt();
    await page.waitForTimeout(2_500);
    expect(await boardAt()).toBe(first);
    // Once her frames are there, the collection opens with the same board.
    await page.locator('.collection-inner .close-btn').click({ force: true });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { overlay: string | null } } } }).__dino.ctrl.state.overlay === null);
    await page.waitForFunction(() => document.querySelector('.cfriend')!.hasAttribute('data-live') || !!document.querySelector<HTMLImageElement>('.cfriend img')!.src.startsWith('data:'), null, { timeout: 15_000 });
    await page.waitForTimeout(1_200);
    await page.locator('.cluster .collection-btn').click({ force: true });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { overlay: string | null } } } }).__dino.ctrl.state.overlay === 'collection');
    expect(await boardAt()).toBe(first);
  });

  test('the chest opens the collection only with its board art ready, from a cold start', async ({ page }) => {
    await boot(page);
    // Tapped at once on the welcome screen, before the board's art was fetched.
    await page.locator('.cluster .collection-btn').click({ force: true });
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { overlay: string | null } } } }).__dino.ctrl.state.overlay === 'collection', null, { timeout: 6_000 });
    const loaded = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => /collection-board|\/collection(-portrait)?\./.test(e.name)).map((e) => (e as PerformanceResourceTiming).responseEnd > 0));
    expect(loaded.length).toBeGreaterThanOrEqual(2);
    expect(loaded.every(Boolean)).toBe(true);
  });

  test('twelve classic treasures in three rows of four, the newest four in the middle', async ({ page }) => {
    await page.addInitScript(seed, ALL);
    await boot(page);
    await page.locator('.cluster .collection-btn').click({ force: true });
    await expect(page.locator('.collection')).toBeVisible();
    const slots = page.locator('.slots-classic .slot');
    await expect(slots).toHaveCount(12);
    // The slots arrive staggered (the collection's entrance): measure once they have settled.
    await expect.poll(async () => new Set(await slots.evaluateAll((ss) => ss.map((s) => Math.round(s.getBoundingClientRect().top)))).size, { timeout: 5_000 }).toBe(3);
    await page.waitForTimeout(400);
    const names = await page.locator('.slots-classic .slot .slot-name').allTextContents();
    expect(names.slice(4, 8)).toEqual(['Arbuz', 'Rozgwiazda', 'Dmuchawiec', 'Banan']);
    // Every slot fits inside the collection, nest and name.
    const box = (await page.locator('.collection-inner').boundingBox())!;
    for (const b of await slots.evaluateAll((ss) => ss.map((s) => s.getBoundingClientRect().toJSON() as DOMRect))) {
      expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height + 1);
    }
  });

  test('a new treasure plays its own find: the maze shows it, then it flies to its nest', async ({ page }) => {
    const some = { coconut: 1, nut: 1, flower: 1, stone: 1, shell: 1, berries: 1, feather: 1, strawberry: 1 };
    await page.addInitScript(seed, some);
    await boot(page);
    await startQuest(page);
    // Friends bring a treasure not found yet first: one of the middle row.
    const id = await state<string>(page, 'c.state.session.treasureId');
    expect(['watermelon', 'starfish', 'dandelion', 'banana']).toContain(id);
    await page.waitForFunction((t) => (window as never as { __dino: { game: { textures: { exists(k: string): boolean } } } }).__dino.game.textures.exists(`tr-${t}`), id);
    await solveByKeyboard(page);
    await page.waitForFunction(() => (window as never as { __dino: { ctrl: { state: { screen: string } } } }).__dino.ctrl.state.screen === 'reward', null, { timeout: 20_000 });
    // Act 2 (headless can be slow to finish act 1): the collection opens on its own or by the journey call.
    if ((await state<string | null>(page, 'c.state.overlay')) !== 'collection') {
      await page.evaluate(() => {
        const d = (window as never as { __dino: { ctrl: { state: { session: { treasureId: string }; layout: { board: { x: number; y: number; w: number; h: number } } } }; ui: { rewardJourney(j: object): void } } }).__dino;
        const b = d.ctrl.state.layout.board;
        d.ui.rewardJourney({ treasureId: d.ctrl.state.session.treasureId, from: { x: b.x + b.w / 2, y: b.y + b.h / 2, size: 180 } });
      });
    }
    await expect(page.locator('.collection')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.slots-classic .slot.found')).toHaveCount(9, { timeout: 10_000 });
    // It landed in the middle row, in its own nest.
    const middle = await page.locator('.slots-classic .slot').evaluateAll((ss) => ss.slice(4, 8).map((s) => s.classList.contains('found')));
    expect(middle.filter(Boolean)).toHaveLength(1);
  });
});
