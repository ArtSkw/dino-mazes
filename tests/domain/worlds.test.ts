import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/data/assetManifest.json';
import { distToSegment } from '../../src/domain/geometry';
import { gridCandidates, generateMaze, nodePos, phoneGridCandidates, profileFor } from '../../src/domain/maze';
import { createRng } from '../../src/domain/rng';
import type { Maze } from '../../src/domain/types';
import { fitAccents, rimRuns, sprigSpots, wallRoom, type BoardImages } from '../../src/game/boardPainter';
import { parseWorldPolicy, WORLD_ORDER, worldFor, WORLDS, type WorldId } from '../../src/game/worlds';
import { UNUSED_AT_RUNTIME } from '../../vite.config';
import { LUMINANCE_FILE, lookHash, type Luminance } from '../boardLook';

const ROOT = resolve(__dirname, '../..');
const NEW: WorldId[] = ['shallows', 'glade', 'gully'];

describe('which world a maze is played in', () => {
  it('the switch takes a world or auto, and nothing else', () => {
    for (const id of [...WORLD_ORDER, 'auto']) expect(parseWorldPolicy(id)).toBe(id);
    for (const bad of [null, '', 'Jungle', 'desert', 'toString', '0']) expect(parseWorldPolicy(bad)).toBeNull();
  });

  it('a named world stays, whatever the progress', () => {
    for (const id of WORLD_ORDER) for (const done of [0, 3, 9]) expect(worldFor(id, { gigantoCompleted: done })).toBe(id);
  });

  it("auto: each of Giganto's finished mazes leads one world on, and round again", () => {
    const at = (done: number): WorldId => worldFor('auto', { gigantoCompleted: done });
    expect([0, 1, 2, 3, 4, 5, 8].map(at)).toEqual(['jungle', 'shallows', 'glade', 'gully', 'jungle', 'shallows', 'jungle']);
  });

  it("auto: the reward of Giganto's maze stays in the world the maze was in", () => {
    // The award counts at the solve; the world may not change under the reward.
    expect(worldFor('auto', { gigantoCompleted: 0 }, { special: true, status: 'ready' })).toBe('jungle');
    expect(worldFor('auto', { gigantoCompleted: 1 }, { special: true, status: 'solved' })).toBe('jungle');
    expect(worldFor('auto', { gigantoCompleted: 1 }, { special: false, status: 'solved' })).toBe('shallows');
    expect(worldFor('auto', { gigantoCompleted: 1 }, null)).toBe('shallows');
  });
});

describe('path and wall read at a glance (CIE L* of the painted board)', () => {
  const measured = JSON.parse(readFileSync(LUMINANCE_FILE, 'utf8')) as Record<WorldId, Luminance>;
  for (const id of WORLD_ORDER) {
    it(`${id}: the path is at least 35 L* lighter than the wall`, () => {
      const { look, wall, path } = measured[id];
      expect(look, 'the look has changed: measure it again with UPDATE_LUMINANCE=1 npx playwright test worlds -g "as painted"').toBe(lookHash(WORLDS[id]));
      expect(path - wall).toBeGreaterThanOrEqual(35);
    });
  }

  it('gully: warm stone and warm clay stay apart (wall at most 62, path at least 90)', () => {
    expect(measured.gully.wall).toBeLessThanOrEqual(62);
    expect(measured.gully.path).toBeGreaterThanOrEqual(90);
  });
});

/** Width and height in a WebP's header: a lossy frame (VP8), or the canvas of an extended file (VP8X). */
function pictureSize(path: string): { width: number; height: number } {
  const b = readFileSync(resolve(ROOT, 'public', path));
  return b.toString('latin1', 12, 16) === 'VP8X' ? { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 } : { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
}

describe('what stands and lives on the wall', () => {
  const mazes: Maze[] = [...gridCandidates('expert', true), ...phoneGridCandidates(false)].flatMap((g) => Array.from({ length: 25 }, (_, i) => generateMaze(`wall-${i}`, profileFor('expert', g))));
  const stampsOf = (id: WorldId, maze: Maze, seed: string): Array<{ art: string; x: number; y: number; size: number; aspect: number }> => {
    const { board, files } = WORLDS[id];
    const images = Object.fromEntries(Object.entries(files).map(([role, f]) => [role, pictureSize(f)])) as unknown as BoardImages;
    const out: ReturnType<typeof stampsOf> = [];
    const rng = createRng(seed);
    fitAccents(maze, board, images, rng, rimRuns(maze, board.lizards ?? 0, rng), (rule, p, size) => {
      const { width, height } = images[rule.art]!;
      out.push({ art: rule.art, ...p, size, aspect: height / width });
    });
    return out;
  };

  for (const id of NEW) {
    it(`${id}: every single stamp stands whole on the wall, never over a path`, () => {
      const shore = WORLDS[id].board.accents.fit!.shore;
      for (const maze of mazes) {
        // One assertion per board: one for each point of each outline takes seconds.
        const over = stampsOf(id, maze, maze.layoutHash).filter((s) =>
          Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2).some((t) => !(wallRoom(maze, { x: s.x + (Math.cos(t) * s.size) / 2, y: s.y + (Math.sin(t) * s.size * s.aspect) / 2 }) > shore - 0.02)),
        );
        expect(over).toEqual([]);
      }
    });
  }

  it('jungle: the sprigs hang over the path from a straight edge, clear of its middle, the treasure and the way in', () => {
    for (const maze of mazes.filter((_, i) => i % 5 === 0)) {
      const sprigs = sprigSpots(maze, WORLDS.jungle.life.sprigs!);
      expect(sprigs).toEqual(sprigSpots(maze, WORLDS.jungle.life.sprigs!));
      expect(sprigs.length).toBeGreaterThan(4);
      expect(sprigs.length).toBeLessThan(70);
      const wrong = sprigs.filter((s) => {
        const tip = { x: s.x + Math.cos(s.angle) * 0.27, y: s.y + Math.sin(s.angle) * 0.27 };
        const middle = Math.min(...maze.corridors.map((c) => distToSegment(tip, nodePos(maze, c.from), nodePos(maze, c.to))));
        return wallRoom(maze, s) < 0 || wallRoom(maze, tip) > 0 || middle < 0.1 || Math.hypot(s.x - maze.goal.center.x, s.y - maze.goal.center.y) < 1;
      });
      expect(wrong).toEqual([]);
    }
  });

  it('shallows: at most 0.8 of the channel, and about 40 % fewer than the first version (70 on a 9x9 board)', () => {
    const boards = mazes.filter((m) => m.width === 9 && m.height === 9);
    let count = 0;
    for (const maze of boards) {
      for (const s of stampsOf('shallows', maze, maze.layoutHash)) {
        count++;
        // The narrow side is what crosses the channel.
        expect(s.size * Math.min(1, s.aspect)).toBeLessThanOrEqual(0.8 * 2 * wallRoom(maze, s) + 1e-6);
      }
    }
    expect(count / boards.length).toBeGreaterThan(35);
    expect(count / boards.length).toBeLessThan(45);
  });

  it('gully: cairns are about 0.45 of a cell where the wall is wide enough', () => {
    const cairns = mazes.flatMap((m) => stampsOf('gully', m, m.layoutHash)).filter((s) => s.art === 'stampB');
    expect(cairns.filter((s) => s.size >= 0.42).length / cairns.length).toBeGreaterThan(0.5);
    expect(Math.min(...cairns.map((s) => s.size))).toBeGreaterThan(0.34);
  });

  it('gully: two lizards with room to bask and run, one beside the way to the treasure', () => {
    let met = 0;
    for (const maze of mazes) {
      const runs = rimRuns(maze, 2, createRng(maze.layoutHash));
      expect(runs.length).toBe(2);
      const way = maze.metrics.solution.map((n) => nodePos(maze, n));
      const { x, y } = runs[0]!.home;
      if (way.some((p) => Math.hypot(p.x - x, p.y - y) < 1.6)) met++;
      const stamps = stampsOf('gully', maze, maze.layoutHash);
      for (const { home, hole } of rimRuns(maze, 2, createRng(maze.layoutHash))) {
        expect(Math.hypot(home.x - maze.entrance.outside.x, home.y - maze.entrance.outside.y)).toBeGreaterThanOrEqual(2.6);
        // In the middle of the rim: half a lizard's width inside both edges.
        for (const p of [home, hole]) expect(wallRoom(maze, p)).toBeGreaterThan(0.24);
        for (const s of stamps) for (const k of [0, 0.5, 1]) expect(Math.hypot(s.x - home.x - (hole.x - home.x) * k, s.y - home.y - (hole.y - home.y) * k)).toBeGreaterThan(0.41);
      }
    }
    expect(met / mazes.length).toBeGreaterThan(0.9);
  });
});

describe("the worlds' pictures", () => {
  it('are all there and precached: a child offline can walk into the next world', () => {
    let bytes = 0;
    for (const id of NEW) {
      for (const path of Object.values(WORLDS[id].files)) {
        const file = resolve(ROOT, 'public', path);
        expect(existsSync(file), path).toBe(true);
        expect(UNUSED_AT_RUNTIME.some((re) => re.test(path)), path).toBe(false);
        bytes += statSync(file).size;
      }
    }
    expect(bytes).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it('cost the GPU no more than the jungle pictures they replace', () => {
    const size = (path: string): number => {
      const { width, height } = pictureSize(path);
      return width * height * 4;
    };
    const jungle = manifest.backgrounds.jungle.width * manifest.backgrounds.jungle.height * 4;
    // Live stamps, the creatures and the moth: a few small canvases.
    const SMALL = 1024 * 1024;
    for (const id of NEW) {
      const { files } = WORLDS[id];
      const own = [files.backdrop, files.fern, files.monstera, files.banana].reduce((a, f) => a + size(f as string), SMALL);
      expect(own, id).toBeLessThanOrEqual(jungle + SMALL + 2 * 1024 * 1024);
    }
  });
});
