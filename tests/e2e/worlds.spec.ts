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
  store: { get(): { totalCompleted: number; gigantoCompleted: number } };
  game: { scene: { getScene(key: string): { textures: { getTextureKeys(): string[] }; life: { counts: Record<string, number> } | null } } };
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

test.describe('worlds behind ?world= (dev server only)', () => {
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
      expect(await page.evaluate(() => window.__dino.game.scene.getScene('game').life !== null)).toBe(id !== 'jungle');

      await page.evaluate(() => window.__dino.ctrl.closeOverlay());
      await page.getByRole('button', { name: 'Ekran startowy' }).click({ force: true });
      await settled(page, 'welcome');
      await expect(page.getByRole('button', { name: 'Graj' })).toBeVisible();
      expect(await world(page)).toBe('jungle');
      await expect.poll(() => textures(page), { message: "the world's textures are released" }).toEqual([]);
      expect(errors).toEqual([]);
    });
  }

  test('without the switch the game stays in the jungle', async ({ page }) => {
    await page.goto('?test');
    await settled(page, 'welcome');
    await page.getByRole('button', { name: 'Graj' }).click({ force: true });
    await settled(page, 'intro');
    expect(await world(page)).toBe('jungle');
    expect(await textures(page)).toEqual([]);
  });

  test('path and wall as painted: measured for the unit test (UPDATE_LUMINANCE=1 writes them)', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'one browser measures');
    const measured: Record<string, Luminance> = {};
    const looks = [...WORLD_ORDER, 'glade-warm'] as const;
    for (const look of looks) {
      const id = look === 'glade-warm' ? 'glade' : look;
      if (look === 'jungle' || look === 'glade-warm') {
        await page.goto(look === 'glade-warm' ? '?test&dusk=warm' : '?test');
        await settled(page, 'welcome');
      }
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
      measured[look] = { look: lookHash(world), wall: Math.round(wall * 10) / 10, path: Math.round(path * 10) / 10 };
      expect(path - wall, look).toBeGreaterThanOrEqual(35);
    }
    console.info(JSON.stringify(measured));
    if (process.env.UPDATE_LUMINANCE) writeFileSync(LUMINANCE_FILE, `${JSON.stringify(measured, null, 2)}\n`);
    const kept = JSON.parse(readFileSync(LUMINANCE_FILE, 'utf8')) as Record<string, Luminance>;
    for (const id of looks) {
      expect(kept[id]?.look, id).toBe(measured[id]!.look);
      expect(Math.abs(kept[id]!.wall - measured[id]!.wall), id).toBeLessThan(1);
      expect(Math.abs(kept[id]!.path - measured[id]!.path), id).toBeLessThan(1);
    }
  });
});
