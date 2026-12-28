import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { WorldId } from '../../src/game/worlds';
import { LUMINANCE_FILE, lookHash, type Luminance } from '../boardLook';

// (Playwright cannot import worlds.ts itself: its manifest is JSON.)
const WORLD_ORDER: readonly WorldId[] = ['jungle', 'shallows', 'glade', 'gully'];

type Pt = { x: number; y: number };
type Dino = {
  ctrl: {
    state: {
      screen: string;
      travel: unknown;
      world: WorldId;
      maze: { width: number; height: number; entranceNode: number; entrance: { outside: Pt }; metrics: { solution: number[] } } | null;
      layout: { transform: { ox: number; oy: number; pitch: number } };
    };
    closeOverlay(): void;
  };
  store: { get(): { totalCompleted: number; gigantoCompleted: number; introDone?: boolean } };
  game: { scene: { getScene(key: string): { textures: { getTextureKeys(): string[] }; life: { counts: Record<string, number> } | null; stageEmpty: boolean } } };
};
declare global {
  interface Window {
    __dino: Dino;
  }
}

/** A screen is up and no curtains are moving. */
const settled = (page: Page, screen: string): Promise<unknown> =>
  page.waitForFunction((s) => window.__dino?.ctrl.state.screen === s && !window.__dino.ctrl.state.travel, screen, { timeout: 30_000 });
const world = (page: Page): Promise<WorldId> => page.evaluate(() => window.__dino.ctrl.state.world);
/** Textures a world put on the GPU. */
const textures = (page: Page): Promise<string[]> => page.evaluate(() => window.__dino.game.scene.getScene('game').textures.getTextureKeys().filter((k) => k.startsWith('w-')));

/** The way to the treasure, on the screen. */
const wayIn = (page: Page): Promise<Pt[]> =>
  page.evaluate(() => {
    const { maze, layout } = window.__dino.ctrl.state;
    if (!maze) throw new Error('no maze');
    const t = layout.transform;
    return [maze.entranceNode, ...maze.metrics.solution].map((id) => {
      const p = id === maze.entranceNode ? maze.entrance.outside : { x: (id % maze.width) + 0.5, y: Math.floor(id / maze.width) + 0.5 };
      return { x: t.ox + p.x * t.pitch, y: t.oy + p.y * t.pitch };
    });
  });

async function solve(page: Page): Promise<void> {
  const [start, ...rest] = await wayIn(page);
  await page.mouse.move(start!.x, start!.y);
  await page.mouse.down();
  for (const p of rest) await page.mouse.move(p.x, p.y, { steps: 8 });
  await page.mouse.up();
}

test.describe('worlds (?world= holds one, dev server only)', () => {
  for (const id of WORLD_ORDER) {
    test(`${id}: a maze is solved there and the way home leads back to the jungle`, async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await page.goto(`?test&world=${id}`);
      await settled(page, 'welcome');
      expect(await world(page)).toBe('jungle');
      await page.getByRole('button', { name: 'Graj' }).click({ force: true });
      await settled(page, 'intro');
      expect(await world(page)).toBe(id);
      const loaded = await textures(page);
      if (id === 'jungle') expect(loaded).toEqual([]);
      // Every picture arrived: nothing here is the flat stand-in.
      else for (const role of ['backdrop', 'fern', 'monstera', 'banana']) expect(loaded).toContain(`w-${id}-${role}`);

      await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
      await settled(page, 'play');
      await solve(page);
      await settled(page, 'reward');
      expect(await page.evaluate(() => window.__dino.store.get().totalCompleted)).toBe(1);
      expect(await world(page), 'the reward stays in the world of its maze').toBe(id);
      expect(await page.evaluate(() => window.__dino.game.scene.getScene('game').life !== null), 'something lives here').toBe(true);

      await page.evaluate(() => window.__dino.ctrl.closeOverlay());
      await page.getByRole('button', { name: 'Ekran startowy' }).click({ force: true });
      await settled(page, 'welcome');
      await expect(page.getByRole('button', { name: 'Graj' })).toBeVisible();
      expect(await world(page)).toBe('jungle');
      await expect.poll(() => textures(page), { message: "the world's textures are released" }).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('shallows: the fish follow the line and never cross the sand', async ({ page }) => {
    await page.goto('?test&world=shallows');
    await settled(page, 'welcome');
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    await settled(page, 'intro');
    await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
    await settled(page, 'play');
    await page.evaluate(() => {
      type Fish = { at: Pt; tailAt: Pt };
      type Layer = { fish: Fish[]; isWater(x: number, y: number): boolean };
      const seen = { frames: 0, dry: 0, swum: 0 };
      const last: Pt[] = [];
      const frame = (): void => {
        const { life } = window.__dino.game.scene.getScene('game') as unknown as { life: { layers: Layer[] } | null };
        for (const l of life?.layers.slice(0, 1) ?? []) {
          l.fish.forEach((f, k) => {
            const middle = { x: (f.at.x + f.tailAt.x) / 2, y: (f.at.y + f.tailAt.y) / 2 };
            seen.frames++;
            if ([f.at, f.tailAt, middle].some((p) => !l.isWater(p.x, p.y))) seen.dry++;
            if (last[k]) seen.swum += Math.hypot(middle.x - last[k].x, middle.y - last[k].y);
            last[k] = middle;
          });
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      (window as unknown as { __fish: typeof seen }).__fish = seen;
    });
    const [start, ...rest] = await wayIn(page);
    await page.mouse.move(start!.x, start!.y);
    await page.mouse.down();
    for (const p of rest.slice(0, -1)) {
      await page.mouse.move(p.x, p.y, { steps: 24 });
      // At a child's pace: WebKit runs the whole way in a quarter of a second, too short for a fish to follow.
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => (window as unknown as { __fish: { frames: number; dry: number; swum: number } }).__fish);
    expect(seen.frames).toBeGreaterThan(100);
    expect(seen.swum, 'they do swim').toBeGreaterThan(1);
    expect(seen.dry).toBe(0);
  });

  for (const id of ['jungle', 'glade'] as const) {
    test(`${id}: the line is answered quietly, ${id === 'jungle' ? 'a leaf bends and comes back' : 'few flowers are open at once'}`, async ({ page }) => {
      await page.goto(`?test&world=${id}`);
      await settled(page, 'welcome');
      // The largest mazes: that is where it was too much.
      await page.evaluate(() => Object.assign(window.__dino.store.get(), { totalCompleted: 24, introDone: true }));
      await page.getByRole('button', { name: 'Graj' }).click({ force: true });
      await settled(page, 'intro');
      await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
      await settled(page, 'play');
      await page.waitForFunction(() => {
        const { life, board } = window.__dino.game.scene.getScene('game') as unknown as { life: { counts: { layers: number } } | null; board: { alpha: number } | null };
        return !!life?.counts.layers && board?.alpha === 1;
      });
      // On the game's own clock, at a child's pace.
      const seen = await page.evaluate(() => {
        const { ctrl, game } = window.__dino as unknown as { ctrl: { state: { maze: { width: number; metrics: { solution: number[] } } } }; game: { loop: { sleep(): void } } };
        type Life = { line(at: Pt | null, moved: boolean): void; update(now: number): void; counts: { open: number }; layers: Array<{ sprigs: Array<{ leaves: Array<{ off: number }> }> }>; host: { scene: { time: { now: number } } } };
        const { life } = window.__dino.game.scene.getScene('game') as unknown as { life: Life };
        game.loop.sleep();
        const { width, metrics } = ctrl.state.maze;
        const at = metrics.solution.map((n) => ({ x: (n % width) + 0.5, y: Math.floor(n / width) + 0.5 }));
        const bent = (): number => Math.max(0, ...life.layers.flatMap((l) => l.sprigs.flatMap((s) => s.leaves.map((f) => Math.abs(f.off)))));
        const clock = life.host.scene.time;
        const out = { rest: bent(), most: 0, open: 0, after: 0 };
        let now = clock.now;
        const tick = (): void => {
          now += 16.7;
          clock.now = now;
          life.update(now);
          out.most = Math.max(out.most, bent());
          out.open = Math.max(out.open, life.counts.open);
        };
        for (let i = 1; i < at.length; i++) {
          for (let k = 0; k < 20; k++) {
            life.line({ x: at[i - 1]!.x + ((at[i]!.x - at[i - 1]!.x) * k) / 20, y: at[i - 1]!.y + ((at[i]!.y - at[i - 1]!.y) * k) / 20 }, true);
            tick();
          }
        }
        for (let k = 0; k < 400; k++) tick();
        out.after = Math.max(bent(), life.counts.open);
        // A slow tablet: 20 frames a second, and the line lingers beside every leaf on the way.
        const slow = { most: 0 };
        for (const p of at) {
          for (let k = 0; k < 20; k++) {
            life.line({ x: p.x + (k % 2) * 0.1, y: p.y }, true);
            now += 50;
            clock.now = now;
            life.update(now);
            slow.most = Math.max(slow.most, bent());
          }
        }
        return { ...out, slow: slow.most };
      });
      expect(seen.rest).toBe(0);
      expect(seen.after).toBeLessThan(0.01);
      if (id === 'jungle') {
        expect(seen.most).toBeGreaterThan(0.2);
        expect(seen.most).toBeLessThan(1);
        expect(seen.slow, 'no leaf swings itself up').toBeLessThan(1.2);
      } else {
        expect(seen.open).toBeGreaterThan(0);
        expect(seen.open).toBeLessThanOrEqual(3);
      }
    });
  }

  test('a new world opens empty: the friend, then the quest, and "Szukajmy!" works from its first moment', async ({ page }) => {
    await page.goto('?test&world=shallows');
    await settled(page, 'welcome');
    // Every frame of the passage: what the child can see, and when.
    await page.evaluate(() => {
      const seen: Record<string, number> = {};
      const mark = (k: string, v: unknown): void => {
        if (v && !(k in seen)) seen[k] = performance.now();
      };
      const curtains = document.querySelector<HTMLElement>('.curtains')!;
      const card = document.querySelector<HTMLElement>('.intro')!;
      const frame = (): void => {
        const { state } = window.__dino.ctrl;
        const scene = window.__dino.game.scene.getScene('game');
        const arriving = (state.travel as { arriving?: true } | null)?.arriving;
        if (state.screen === 'intro' && !card.hidden && !curtains.hidden && !curtains.classList.contains('open')) mark('cardUnderCurtains', true);
        mark('parted', arriving && seen['parting'] && curtains.hidden);
        mark('parting', arriving && curtains.classList.contains('open'));
        mark('friend', seen['parted'] && !scene.stageEmpty);
        mark('card', state.screen === 'intro' && !card.hidden);
        if (seen['card'] && !seen['clicked']) {
          mark('clicked', true);
          card.querySelector<HTMLButtonElement>('.btn-go')!.click();
          mark('play', window.__dino.ctrl.state.screen === 'play');
        }
        if (!seen['play']) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      (window as unknown as { __seen: typeof seen }).__seen = seen;
    });
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    await settled(page, 'play');
    const seen = await page.evaluate(() => (window as unknown as { __seen: Record<string, number> }).__seen);
    expect(seen['cardUnderCurtains']).toBeUndefined();
    expect(seen['friend']! - seen['parted']!, 'a moment with nobody there').toBeGreaterThan(300);
    expect(seen['card']! - seen['friend']!, 'the card follows the friend').toBeGreaterThan(250);
    expect(seen['play'], 'the first click on it counts').toBeDefined();
    await solve(page);
    await settled(page, 'reward');
  });

  test('a tap on the empty place brings the friend and the quest at once', async ({ page }) => {
    await page.goto('?test&world=gully');
    await settled(page, 'welcome');
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    await page.waitForFunction(() => (window.__dino.ctrl.state.travel as { arriving?: true } | null)?.arriving && document.querySelector<HTMLElement>('.curtains')!.hidden && window.__dino.game.scene.getScene('game').stageEmpty);
    await expect(page.locator('.intro')).toBeHidden();
    const came = await page.evaluate(async () => {
      const from = performance.now();
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      while (document.querySelector<HTMLElement>('.intro')!.hidden) await new Promise(requestAnimationFrame);
      return { ms: performance.now() - from, travel: window.__dino.ctrl.state.travel, empty: window.__dino.game.scene.getScene('game').stageEmpty };
    });
    expect(came.ms).toBeLessThan(200);
    expect(came).toMatchObject({ travel: null, empty: false });
    await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
    await settled(page, 'play');
  });

  test('gully: the lizard by the way dashes off, looks out and comes back', async ({ page }) => {
    await page.goto('?test&world=gully');
    await settled(page, 'welcome');
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    await settled(page, 'intro');
    await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
    await settled(page, 'play');
    // The line comes up to it and stops there, as far as the lizard knows.
    const states = await page.evaluate(async () => {
      const { life } = window.__dino.game.scene.getScene('game') as unknown as { life: { line(at: Pt, moved: boolean): void; layers: Array<{ lizards: Array<{ run: { home: Pt } }> }>; counts: { lizards: string[] } } };
      const list: string[] = [life.counts.lizards[0]!];
      const from = performance.now();
      while (performance.now() - from < 12_000 && !(list.length > 1 && list.at(-1) === 'bask')) {
        if (list.length === 1) life.line(life.layers[0]!.lizards[0]!.run.home, true);
        await new Promise(requestAnimationFrame);
        if (life.counts.lizards[0] !== list.at(-1)) list.push(life.counts.lizards[0]!);
      }
      return list;
    });
    expect(states).toEqual(['bask', 'dash', 'hidden', 'peek', 'back', 'bask']);
  });

  test('a new child starts in the jungle and loads no other world', async ({ page }) => {
    await page.goto('?test');
    await settled(page, 'welcome');
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    await settled(page, 'intro');
    expect(await world(page)).toBe('jungle');
    expect(await textures(page)).toEqual([]);
  });

  test('off again while the curtains still part: they stay shut until the next place is there', async ({ page }) => {
    await page.goto('?test&world=shallows');
    await settled(page, 'welcome');
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    await settled(page, 'intro');
    await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
    await settled(page, 'play');
    const shown = await page.evaluate(async () => {
      const { ctrl } = window.__dino as unknown as { ctrl: { state: { screen: string; travel: unknown }; goHome(): void; play(): void } };
      const frame = (): Promise<unknown> => new Promise((r) => requestAnimationFrame(r));
      ctrl.goHome();
      while (ctrl.state.travel || ctrl.state.screen !== 'welcome') await frame();
      // The first moment the buttons work again.
      ctrl.play();
      const seen = new Set<boolean>();
      const from = performance.now();
      // Until the next place is there (from the first screen back to a maze it takes under a second).
      while (performance.now() - from < 1000 && ctrl.state.travel) {
        await frame();
        // The next ones come with the first frames.
        if (performance.now() - from > 450 && ctrl.state.travel) seen.add(!document.querySelector<HTMLElement>('.curtains')!.hidden);
      }
      return [...seen];
    });
    expect(shown).toEqual([true]);
  });

  test('pictures that failed at the door come in with the next maze', async ({ page }) => {
    let broken = true;
    await page.route(/\/worlds\/shallows\/.*\.webp/, (route) => (broken ? route.abort() : route.continue()));
    await page.goto('?test&world=shallows');
    await settled(page, 'welcome');
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    await settled(page, 'intro');
    expect(await world(page)).toBe('shallows');
    const painted = (): Promise<boolean> =>
      page.evaluate(() => {
        const { textures } = window.__dino.game.scene.getScene('game') as unknown as { textures: { get(k: string): { getSourceImage(): unknown } } };
        return textures.get('w-shallows-backdrop').getSourceImage() instanceof ImageBitmap;
      });
    expect(await painted()).toBe(false);
    broken = false;
    // Asked for with one maze, there for the one after it.
    for (let maze = 0; maze < 2; maze++) {
      await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
      await settled(page, 'play');
      await solve(page);
      await settled(page, 'reward');
      await page.getByRole('button', { name: 'Kolejna przygoda' }).click({ force: true, timeout: 15_000 });
      await settled(page, 'intro');
    }
    expect(await painted()).toBe(true);
    expect(await page.evaluate(() => window.__dino.game.scene.getScene('game').life !== null)).toBe(true);
  });

  test('code that never comes: the curtains open and the maze is played in the jungle', async ({ page }) => {
    await page.route(/worldLife\.ts/, () => undefined);
    await page.goto('?test&world=shallows');
    await settled(page, 'welcome');
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    await settled(page, 'intro');
    expect(await world(page)).toBe('jungle');
    await page.getByRole('button', { name: 'Szukajmy' }).click({ force: true });
    await settled(page, 'play');
  });

  for (const step of ['enterWorld', 'buildMaze'] as const) {
    test(`${step} fails behind the curtains: they open and the way home works`, async ({ page }) => {
      await page.goto('?test&world=shallows');
      await settled(page, 'welcome');
      await page.evaluate((name) => {
        const scene = window.__dino.game.scene.getScene('game') as unknown as Record<string, unknown>;
        scene[name] = () => {
          delete scene[name];
          throw new Error('on purpose');
        };
      }, step);
      await page.getByRole('button', { name: 'Graj' }).click({ force: true });
      await settled(page, 'intro');
      await expect(page.locator('.curtains')).toBeHidden();
      await page.evaluate(() => (window.__dino.ctrl as unknown as { goHome(): void }).goHome());
      await settled(page, 'welcome');
      expect(await world(page)).toBe('jungle');
    });
  }

  for (const [done, id] of [[1, 'shallows'], [2, 'glade'], [3, 'gully'], [4, 'jungle']] as const) {
    test(`after Giganto's maze number ${done} the game goes on in: ${id}`, async ({ page }) => {
      await page.addInitScript((gigantoCompleted) => {
        localStorage.setItem('dino-mazes:save', JSON.stringify({
          schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true,
          collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5 * gigantoCompleted,
          ordinaryCompletionsSinceGiganto: 0, gigantoUnlocked: true, gigantoCompleted, totalCompleted: 6 * gigantoCompleted, introDone: true,
        }));
      }, done);
      await page.goto('?test');
      await settled(page, 'welcome');
      expect((await page.evaluate(() => window.__dino.store.get())).gigantoCompleted, 'the save was read').toBe(done);
      await page.getByRole('button', { name: /^Graj/ }).click({ force: true });
      await settled(page, 'intro');
      expect(await world(page)).toBe(id);
    });
  }

  test('path and wall as painted: measured for the unit test (UPDATE_LUMINANCE=1 writes them)', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'one browser measures');
    const measured: Record<string, Luminance> = {};
    await page.goto('?test');
    await settled(page, 'welcome');
    for (const id of WORLD_ORDER) {
      const { wall, path, world } = await page.evaluate(
        async (id) => {
          // The copy the game itself runs on: a server that saw edits serves them under stamped addresses.
          const used = performance.getEntriesByType('resource').map((e) => e.name);
          const load = (m: string): Promise<never> => import(/* @vite-ignore */ used.find((u) => new URL(u).pathname.endsWith(m)) ?? m) as Promise<never>;
          const { paintBoard, wallRoom } = (await load('/src/game/boardPainter.ts')) as typeof import('../../src/game/boardPainter');
          const { loadWorldArt } = (await load('/src/game/worldArt.ts')) as typeof import('../../src/game/worldArt');
          const { generateMaze, profileFor } = (await load('/src/domain/maze.ts')) as typeof import('../../src/domain/maze');
          const { WORLDS } = (await load('/src/game/worlds.ts')) as typeof import('../../src/game/worlds');
          const { BUD_SIZE, SPRITES } = (await load('/src/game/worldSprites.ts')) as typeof import('../../src/game/worldSprites');
          const world = WORLDS[id];
          const maze = generateMaze('luminance', profileFor('expert', { cols: 9, rows: 9 }));
          const art = await loadWorldArt(id);
          const painted = paintBoard(maze, world.board, art, 72, 2);
          const g = painted.canvas.getContext('2d')!;
          // The stamps the scene draws itself belong to the wall too.
          for (const l of painted.live) {
            const img = art[l.art];
            if (!img) throw new Error(`${id} ${l.art} is missing`);
            const w = l.size * painted.scale;
            g.save();
            g.translate((l.x - painted.origin.x) * painted.scale, (l.y - painted.origin.y) * painted.scale);
            g.rotate(l.turn);
            g.drawImage(img, -w / 2, (-w * img.height) / img.width / 2, w, (w * img.height) / img.width);
            if (l.opens) {
              const bud = SPRITES['life-bud']();
              const b = w * BUD_SIZE;
              g.drawImage(bud, -b / 2, (-b * bud.height) / bud.width / 2, b, (b * bud.height) / bud.width);
            }
            g.restore();
          }
          const { data, width, height } = g.getImageData(0, 0, painted.canvas.width, painted.canvas.height);
          const lin = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
          const lStar = (i: number): number => {
            const y = 0.2126 * lin(data[i]! / 255) + 0.7152 * lin(data[i + 1]! / 255) + 0.0722 * lin(data[i + 2]! / 255);
            return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
          };
          const sum = { wall: [0, 0], path: [0, 0] };
          for (let y = 0; y < height; y += 3) {
            for (let x = 0; x < width; x += 3) {
              const p = { x: x / painted.scale + painted.origin.x, y: y / painted.scale + painted.origin.y };
              // Inside the block: the walls as far as they reach, and the paths between them.
              if (p.x < 0 || p.y < 0 || p.x > maze.width || p.y > maze.height) continue;
              const s = sum[wallRoom(maze, p) > 0 ? 'wall' : 'path'];
              s[0]! += lStar((y * width + x) * 4);
              s[1]! += 1;
            }
          }
          return { wall: sum.wall[0]! / sum.wall[1]!, path: sum.path[0]! / sum.path[1]!, world };
        },
        id,
      );
      measured[id] = { look: lookHash(world), wall: Math.round(wall * 10) / 10, path: Math.round(path * 10) / 10 };
      expect(path - wall, id).toBeGreaterThanOrEqual(35);
    }
    console.info(JSON.stringify(measured));
    if (process.env.UPDATE_LUMINANCE) writeFileSync(LUMINANCE_FILE, `${JSON.stringify(measured, null, 2)}\n`);
    const kept = JSON.parse(readFileSync(LUMINANCE_FILE, 'utf8')) as Record<string, Luminance>;
    for (const id of WORLD_ORDER) {
      expect(kept[id]?.look, id).toBe(measured[id]!.look);
      expect(Math.abs(kept[id]!.wall - measured[id]!.wall), id).toBeLessThan(1);
      expect(Math.abs(kept[id]!.path - measured[id]!.path), id).toBeLessThan(1);
    }
  });
});
