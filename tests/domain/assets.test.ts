/**
 * Runtime art (tools/art/v3.py): every animation frame the game asks for exists
 * in the atlas it is looked up in, atlases respect the 2048 px edge, and the
 * per-screen GPU memory estimate stays within PRD §9 (96 MiB).
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/data/assetManifest.json';
import { ASSETS } from '../../src/game/assets';
import { RIG_ATLAS_KEY } from '../../src/game/rigData';
import { VISITOR_KINDS } from '../../src/game/visitorPath';
import { UNUSED_AT_RUNTIME } from '../../vite.config';

type Atlas = { textures: Array<{ image: string; size: { w: number; h: number }; frames: Array<{ filename: string; trimmed: boolean; sourceSize: { w: number; h: number }; frame: { w: number; h: number } }> }> };
const ROOT = resolve(__dirname, '../..');
const atlas = (path: string): Atlas => JSON.parse(readFileSync(resolve(ROOT, 'public', path), 'utf8')) as Atlas;
const names = (a: Atlas): Set<string> => new Set(a.textures.flatMap((t) => t.frames.map((f) => f.filename)));
const MiB = 2 ** 20;
const chars = manifest.characters as Record<string, {
  atlases: Record<'idle' | 'wave' | 'more' | 'stage', string> & { stageExtra?: string };
  decodedBytes: Record<'idle' | 'wave' | 'more' | 'stage', number> & { stageExtra?: number };
  extraFrames?: Partial<Record<'wave' | 'more' | 'stageExtra', string[]>>;
  frameWidth: number;
  frameHeight: number;
  stage: { frameWidth: number; frameHeight: number };
  sequences: Record<string, string[]>;
  stageSequences: Record<string, string[]>;
}>;

describe('character atlases (V3)', () => {
  for (const [id, c] of Object.entries(chars)) {
    it(`${id}: every sequence frame is in the atlas it is looked up in, at the shared frame size`, () => {
      const groupOf = (f: string): 'idle' | 'wave' | 'more' => (f.startsWith('idle-') ? 'idle' : f.startsWith('encouragement-') ? 'wave' : 'more');
      const corner = { idle: atlas(c.atlases.idle), wave: atlas(c.atlases.wave), more: atlas(c.atlases.more) };
      for (const [seq, frames] of Object.entries(c.sequences)) {
        expect(frames.length, seq).toBe(seq === 'talk' ? 4 : 8);
        for (const f of frames) expect(names(corner[groupOf(f)]).has(f), `${seq} ${f}`).toBe(true);
      }
      const stage = atlas(c.atlases.stage);
      for (const f of Object.values(c.stageSequences).flat()) expect(names(stage).has(f), f).toBe(true);
      for (const [a, size] of [
        [corner.idle, c],
        [corner.wave, c],
        [corner.more, c],
        [stage, c.stage],
      ] as const) {
        for (const t of a.textures) {
          expect(t.size.w).toBeLessThanOrEqual(2048);
          expect(t.size.h).toBeLessThanOrEqual(2048);
          for (const f of t.frames) {
            expect(f.trimmed).toBe(true);
            expect(f.sourceSize).toEqual({ w: size.frameWidth, h: size.frameHeight });
          }
        }
      }
    });
  }

  for (const [id, c] of Object.entries(chars)) {
    if (!c.extraFrames) continue;
    it(`${id}: the painted pilot frames are in their atlases, on the friend's frame canvas`, () => {
      const extra = c.extraFrames ?? {};
      for (const g of ['wave', 'more'] as const) for (const f of extra[g] ?? []) expect(names(atlas(c.atlases[g])).has(f), `${g} ${f}`).toBe(true);
      if (extra.stageExtra?.length) {
        expect(c.atlases.stageExtra).toBeTruthy();
        const a = atlas(c.atlases.stageExtra as string);
        expect([...names(a)].sort()).toEqual(extra.stageExtra.slice().sort());
        for (const t of a.textures) {
          expect(Math.max(t.size.w, t.size.h)).toBeLessThanOrEqual(2048);
          for (const f of t.frames) expect(f.sourceSize).toEqual({ w: c.stage.frameWidth, h: c.stage.frameHeight });
        }
      }
    });
  }

  it('trailer art: HD backdrops within budget, items at their sizes', () => {
    const m = manifest as unknown as {
      backgrounds: Record<string, { image: string; width: number; height: number; bytes: number }>;
      trailer?: { paw?: { width: number; height: number }; minis?: Record<string, { width: number; height: number }>; nests?: Record<'empty' | 'gold' | 'goldLarge', { width: number; height: number }> };
    };
    for (const key of ['jungleHd', 'collectionHd']) {
      const b = m.backgrounds[key];
      if (!b) continue;
      expect(b.width).toBe(2400);
      expect(b.bytes).toBeLessThanOrEqual(450 * 1024);
      expect(readFileSync(resolve(ROOT, 'public', b.image)).length).toBe(b.bytes);
    }
    const t = m.trailer;
    if (t?.paw) expect(Math.max(t.paw.width, t.paw.height)).toBe(128);
    for (const v of Object.values(t?.minis ?? {})) expect(Math.max(v.width, v.height)).toBe(192);
    if (t?.nests) {
      // The empty and the lit nest swap in place: one canvas.
      expect(t.nests.gold).toMatchObject({ width: t.nests.empty.width, height: t.nests.empty.height });
      for (const v of Object.values(t.nests)) expect(Math.max(v.width, v.height)).toBe(256);
    }
  });

  it('the intro folder holds what the opening draws, and nothing of an opening that is gone', () => {
    // The frames in the atlases: "the hill opening" below.
    const drawn = [manifest.intro.titleSign.image, manifest.intro.vine.image, manifest.intro.vine.stem.image].map((p) => p.replace('assets/intro/', ''));
    for (const name of ['hill', 'hill-close', 'hill-close-s']) drawn.push(`${name}.json`, ...atlas(`assets/intro/${name}.json`).textures.map((t) => t.image));
    expect(readdirSync(resolve(ROOT, 'public/assets/intro')).filter((f) => !f.startsWith('.')).sort()).toEqual(drawn.sort());
  });
});

const rigs = ASSETS.rigs!;
const treasureIds = Object.keys(manifest.treasures);

describe('painted parts: one shared atlas, one per treasure (26 December 2026)', () => {
  it('every part, pose and master is in the atlas its asset names, on its canvas', () => {
    for (const [id, a] of Object.entries(rigs.assets)) {
      const file = rigs.atlases[a.atlas];
      expect(file, `${id}: ${a.atlas}`).toBeDefined();
      const sizes = new Map(atlas(file!.atlas).textures.flatMap((t) => t.frames.map((f) => [f.filename, f.sourceSize] as const)));
      for (const f of [...a.parts.map((p) => p.frame), ...Object.values(a.poses ?? {}), ...(a.master ? [a.master] : [])]) expect(sizes.get(f), f).toEqual({ w: a.canvas[0], h: a.canvas[1] });
    }
  });

  it('a treasure has an atlas of its own; what plays outside one maze is in the shared one', () => {
    const own = treasureIds.map((id) => rigs.assets[id]?.atlas);
    expect(own).toEqual(treasureIds.map((id) => `rig-${id}`));
    expect(Object.keys(rigs.atlases).sort()).toEqual([RIG_ATLAS_KEY, ...own].sort());
    for (const id of ['butterfly', 'banana-plant', 'fern', 'monstera', 'confetti', 'pointer', ...VISITOR_KINDS]) expect(rigs.assets[id]?.atlas, id).toBe(RIG_ATLAS_KEY);
    for (const [id, a] of Object.entries(rigs.assets)) if (!treasureIds.includes(id)) expect(a.atlas, id).toBe(RIG_ATLAS_KEY);
    // Frames the worlds draw by name from the shared atlas (the gully's dandelion seeds).
    const shared = names(atlas(rigs.atlases[RIG_ATLAS_KEY]!.atlas));
    const drawn = [...readFileSync(resolve(ROOT, 'src/game/worldLife.ts'), 'utf8').matchAll(/RIG_ATLAS_KEY, '([^']+)'/g)].map((m) => m[1]!);
    expect(drawn).toContain('dandelion/seed');
    for (const f of drawn) expect(shared.has(f), f).toBe(true);
  });

  it('the manifest tells the true size of each atlas, and no page is over 2048 px', () => {
    for (const [key, file] of Object.entries(rigs.atlases)) {
      const pages = atlas(file.atlas).textures;
      expect(pages.reduce((n, t) => n + t.size.w * t.size.h * 4, 0), key).toBe(file.decodedBytes);
      for (const t of pages) expect(Math.max(t.size.w, t.size.h), key).toBeLessThanOrEqual(2048);
    }
  });
});

describe('offline and size (9 December 2026)', () => {
  it('every atlas of painted parts is there and precached for offline play', () => {
    for (const file of Object.values(rigs.atlases)) {
      for (const f of [file.atlas, ...atlas(file.atlas).textures.map((t) => `assets/rigs/${t.image}`)]) {
        expect(readFileSync(resolve(ROOT, 'public', f)).length, f).toBeGreaterThan(0);
        expect(UNUSED_AT_RUNTIME.some((re) => re.test(f)), f).toBe(false);
      }
    }
  });

  it('every image the game draws is precached for offline play (none matches UNUSED_AT_RUNTIME)', () => {
    const images: string[] = [];
    const walk = (v: unknown, key: string): void => {
      if (typeof v === 'string' && key === 'image' && /\.webp$/.test(v)) images.push(v);
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
    };
    // The cream pill is the one UI plate the game no longer uses.
    const ui = Object.fromEntries(Object.entries((manifest as unknown as { ui: Record<string, unknown> }).ui).filter(([k]) => k !== 'cream-pill'));
    walk({ ...manifest, ui }, '');
    expect(images.length).toBeGreaterThan(30);
    for (const img of images) expect(UNUSED_AT_RUNTIME.some((re) => re.test(img)), img).toBe(false);
  });

  it('the collection scene and board stay within their budgets', () => {
    const m = manifest as unknown as { backgrounds: Record<string, { image: string } | undefined>; ui: Record<string, { image: string } | undefined> };
    const size = (a: { image: string } | undefined): number => (a ? readFileSync(resolve(ROOT, 'public', a.image)).length : 0);
    expect(size(m.backgrounds['collection'])).toBeLessThanOrEqual(260 * 1024);
    expect(size(m.backgrounds['collectionPortrait'])).toBeLessThanOrEqual(260 * 1024);
    expect(size(m.ui['collection-board'])).toBeLessThanOrEqual(200 * 1024);
  });
});

describe('the hill opening', () => {
  it('its atlases hold the pieces it is put together from, within the 2048 px edge', () => {
    const head = ['back', 'brow', 'iris', 'jaw', 'lid', 'ridge', 'spike', 'white'];
    for (const [name, pieces] of [['hill', ['fly/body', 'fly/fore', 'fly/hind']], ['hill-close', head], ['hill-close-s', head]] as const) {
      const a = atlas(`assets/intro/${name}.json`);
      expect([...names(a)].sort(), name).toEqual(pieces);
      for (const t of a.textures) expect(Math.max(t.size.w, t.size.h), name).toBeLessThanOrEqual(2048);
    }
  });

  it('downloads at most 0.4 MB of pictures of its own', () => {
    const size = (n: string): number => statSync(resolve(ROOT, 'public/assets/intro', n)).size;
    expect(size('hill-0.webp') + size('hill-close-0.webp') + size('hill.json') + size('hill-close.json')).toBeLessThanOrEqual(0.4e6);
  });
});

describe("the first screen's own place", () => {
  const { falls, hibiscus, sunbird, bytes } = manifest.welcome;

  it('is on disk as the manifest says, and adds at most 260 KB to the first load', () => {
    for (const p of [falls.wide, falls.tall, hibiscus, sunbird]) expect(readFileSync(resolve(ROOT, 'public', p.image)).length, p.image).toBe(p.bytes);
    expect(readdirSync(resolve(ROOT, 'public/assets/welcome')).filter((f) => !f.startsWith('.'))).toHaveLength(4);
    // One of the two pictures is asked for; an app that is installed keeps both.
    expect(bytes).toBe(falls.wide.bytes + falls.tall.bytes + hibiscus.bytes + sunbird.bytes);
    expect(bytes).toBeLessThanOrEqual(260_000);
  });

  it('knows its water: every patch of it lies inside the picture', () => {
    for (const { width, height, hang, water, pond } of [falls.wide, falls.tall]) {
      expect(hang).toBeLessThan(height * 0.1);
      for (const [x, y, w, h] of [water, ...pond] as number[][]) {
        expect(Math.min(x!, y!)).toBeGreaterThanOrEqual(0);
        expect(x! + w!).toBeLessThanOrEqual(width);
        expect(y! + h!).toBeLessThanOrEqual(height);
      }
    }
  });
});

describe('GPU memory per screen (PRD §9: ≤ 96 MiB)', () => {
  const img = (v: { width: number; height: number }): number => v.width * v.height * 4;
  const largest = (sizes: number[], n: number): number => sizes.sort((a, b) => b - a).slice(0, n).reduce((a, v) => a + v, 0);
  // Phaser textures that live for the whole session (the collection backdrop is DOM; the ground is
  // only read by the board painter, on the CPU).
  const baseline =
    img(manifest.backgrounds.jungle) +
    Object.values(manifest.foliage).reduce((a, v) => a + img(v), 0) +
    // The painted parts that play outside one maze (loaded at boot).
    rigs.atlases[RIG_ATLAS_KEY]!.decodedBytes +
    // Treasures, each a still and its painted parts: the maze's own, one in flight to the collection
    // and one that arrived late after the maze changed (scene.ts releaseTreasures frees the rest).
    largest(Object.values(manifest.treasures).map(img), 3) +
    largest(treasureIds.map((id) => rigs.atlases[rigs.assets[id]!.atlas]!.decodedBytes), 3);
  // The first screen has its own place instead of the ground: the larger of its two pictures.
  const falls = Math.max(img(manifest.welcome.falls.wide), img(manifest.welcome.falls.tall));
  // Seconds into a maze the sharp jungle replaces the soft one and the stage chest's layers arrive.
  const inMaze = img(manifest.backgrounds.jungleHd) - img(manifest.backgrounds.jungle) + 3 * img(manifest.chest.stage);
  const BOARD = 2048 * 2048 * 4; // painted maze texture, capped at 2048 px
  const ids = Object.keys(chars);
  const sum = (id: string, groups: Array<'idle' | 'wave' | 'more' | 'stage' | 'stageExtra'>): number => groups.reduce((a, g) => a + (chars[id]?.decodedBytes[g] ?? 0), 0);

  it('welcome with the opening playing, treasures of a maze still there', () => {
    const cast = ids.reduce((a, id) => a + sum(id, ['idle']), 0);
    const size = (n: string): number => atlas(`assets/intro/${n}.json`).textures.reduce((a, t) => a + t.size.w * t.size.h * 4, 0);
    // The jungle before the leaves is there in place of the mazes' ground (firstPlace.ts), which waits off the GPU.
    const opening = size('hill') + size('hill-close') + 1536 * 1024 * 4 - img(manifest.backgrounds.jungle);
    expect((baseline + cast + opening) / MiB).toBeLessThanOrEqual(96);
  });

  /** Decoded size of a WebP with an alpha channel (its VP8X header). */
  const webp = (path: string): number => {
    const b = readFileSync(resolve(ROOT, 'public', path));
    expect(b.toString('latin1', 12, 16), path).toBe('VP8X');
    return (b.readUIntLE(24, 3) + 1) * (b.readUIntLE(27, 3) + 1) * 4;
  };
  const sheets = (path: string): number => atlas(path).textures.reduce((a, t) => a + t.size.w * t.size.h * 4, 0);

  it("the hill opening's worst moment, the page's own pictures included", () => {
    // It only plays as the game starts: no treasure has been loaded yet.
    const game =
      Object.values(manifest.foliage).reduce((a, v) => a + img(v), 0) +
      rigs.atlases[RIG_ATLAS_KEY]!.decodedBytes +
      // The bending pictures, with an arm for those who have one. A second page holds painted frames for
      // the collection: it stays off the GPU (puppet.ts).
      ids.reduce((a, id) => {
        const { size } = atlas(`assets/characters/${id}/${id === 'giganto' ? 'puppet/puppet' : 'arm/arm'}.json`).textures[0]!;
        return a + size.w * size.h * 4;
      }, 0);
    // The clearing behind the leaves is drawn by the game here, not by the page. While the close-up
    // is there the first screen's own place is not (openingHill.ts `bring`), and the mazes' ground never is.
    const first = ['hill', 'hill-close'].reduce((a, n) => a + sheets(`assets/intro/${n}.json`), 1536 * 1024 * 4);
    const back = sheets('assets/intro/hill.json') + falls;
    const { entry, chest } = manifest;
    const page = [...entry.left, ...entry.right].map((l) => l.image).concat('assets/intro/title-sign.webp', 'assets/intro/vine.webp', 'assets/intro/vine-stem.webp', manifest.welcome.hibiscus.image, manifest.welcome.sunbird.image, chest.base, chest.lid, chest.open).reduce((a, p) => a + webp(p), 0);
    expect((game + first + page) / MiB, 'the first opening').toBeLessThanOrEqual(96);
    expect((game + back + page) / MiB, 'the return').toBeLessThanOrEqual(96);
  });

  it('quest intro (stage pose + corner idle for the reveal), worst friend', () => {
    // The stage breakdowns (stageExtra) join the stage pose once it is on screen.
    const worst = Math.max(...ids.map((id) => sum(id, ['stage', 'stageExtra', 'idle'])));
    expect((baseline + inMaze + BOARD + worst) / MiB).toBeLessThanOrEqual(96);
  });

  it('play and reward (full corner set), worst friend', () => {
    const worst = Math.max(...ids.map((id) => sum(id, ['idle', 'wave', 'more'])));
    expect((baseline + inMaze + BOARD + worst) / MiB).toBeLessThanOrEqual(96);
  });

  // (Who has one: by the file. The game's own list would change the manifest these tests read.)
  const mazeSheet = (id: string): string | undefined => ['arm/both', 'jaw/jaw'].map((f) => `assets/characters/${id}/${f}.json`).find((f) => existsSync(resolve(ROOT, 'public', f)));
  it.each(ids.filter(mazeSheet))('the solve, and the treasure board with %s beside it on a canvas of its own', (id) => {
    const { size } = atlas(mazeSheet(id)!).textures[0]!;
    const picture = size.w * size.h * 4;
    // (Her picture in the maze is a second time on the GPU for the board's canvas, which is at most this large: ui/figureView.ts.)
    const canvas = 2 * 1024 * 1024 * 4;
    expect((baseline + inMaze + BOARD + 2 * picture + canvas) / MiB).toBeLessThanOrEqual(96);
    expect(2 * picture).toBeLessThan(sum(id, ['more']));
  });
});
