import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/data/assetManifest.json';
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
      const b = readFileSync(resolve(ROOT, 'public', path));
      // WebP: a lossy frame (VP8), or the canvas of an extended file (VP8X).
      const [w, h] = b.toString('latin1', 12, 16) === 'VP8X' ? [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1] : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
      return w * h * 4;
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
