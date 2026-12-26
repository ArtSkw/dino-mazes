/**
 * The places a maze can be played in: one table (palette, pictures, how the
 * board is painted, what lives there, what answers the child's line).
 *
 * The jungle's numbers are today's board, unchanged: boardPainter draws every
 * world from this data. Gameplay geometry never comes from here; a world only
 * dresses the walls and paths the validated maze already has.
 *
 * Offline: the worlds' pictures are precached with the rest of the build
 * (≈ 2 MB in the background after the first visit, never on the way to the
 * first screen). A world changes with progress, so a child offline on a trip
 * must be able to walk into the next one; "cached at first use" would show a
 * flat fallback there. Nothing in vite.config.ts excludes them
 * (tests/domain/worlds.test.ts guards that). At runtime they load lazily, one
 * world at a time (worldArt.ts).
 */
import type { SaveV1, Session } from '../domain/types';
import { ASSETS } from './assets';

export type WorldId = 'jungle' | 'shallows' | 'glade' | 'gully';
/** The order Giganto leads through; after the last one, the jungle again. */
export const WORLD_ORDER: readonly WorldId[] = ['jungle', 'shallows', 'glade', 'gully'];
/** `auto` follows progress; a world's name stays in that world. */
export type WorldPolicy = WorldId | 'auto';

export function parseWorldPolicy(value: string | null): WorldPolicy | null {
  return value === 'auto' || (WORLD_ORDER as readonly (string | null)[]).includes(value) ? (value as WorldPolicy) : null;
}

/**
 * The world a maze belongs to. Giganto is the doorman: each of his finished
 * mazes ends a world. The award is counted at the solve, so his own solved
 * maze (still on screen, or restored after a reload) counts itself out: the
 * world never changes under the reward.
 */
export function worldFor(policy: WorldPolicy, save: Pick<SaveV1, 'gigantoCompleted'>, session?: Pick<Session, 'special' | 'status'> | null): WorldId {
  if (policy !== 'auto') return policy;
  const done = save.gigantoCompleted - (session?.special && session.status === 'solved' ? 1 : 0);
  return WORLD_ORDER[Math.max(0, done) % WORLD_ORDER.length] as WorldId;
}

/** The pictures of a world by the part they play (the jungle's names for them in brackets). */
export type ArtRole =
  | 'backdrop'
  | 'ground'
  /** Seamless wall material (the jungle has none: its hedge is all stamps). */
  | 'wall'
  | 'wallA'
  | 'wallB'
  /** The accent (flowers) and the quiet stamp (rocks). */
  | 'stampA'
  | 'stampB'
  | 'fern'
  | 'monstera'
  | 'banana';

type Range = [number, number];

/** A scatter of stamps on the wall. Sizes in cells, turns in radians. */
export interface StampRule {
  art: ArtRole;
  /** Upper end of this stamp's share of the roll (the first rule reached wins). */
  upTo: number;
  size: Range;
  /** Leaves turn any way; water and stones keep the painting's light (top left). */
  turn: Range;
  /** Drawn by the scene as its own small sprite, so it can answer the line. */
  live?: boolean;
  /** The picture a live stamp opens into (a closed bud's flower). */
  opens?: ArtRole;
  /** Each stamp takes one of these tones (laid over it) and a soft shadow, so two of the same picture never match. */
  tones?: string[];
}

/** One pass of colour over a picture, top left to bottom right. */
export interface Grade {
  mode: 'color' | 'multiply' | 'overlay';
  stops: Array<[number, string]>;
}

export interface BoardLook {
  /** Wall colour, top left to bottom right (all of it until the wall picture is here). */
  base: [string, string];
  /** Cells one repeat of the wall picture spans. */
  tile: number;
  /** A tone over the wall picture (keeps the wall well under the path). */
  tone?: string;
  /** The dense cover of the wall (leaves, tufts, stones), over a jittered grid. */
  cover: { rules: StampRule[]; step: number; jitter: number; alpha: Range } | null;
  /** Or stamps stacked like stones: staggered rows from the top, each one leaning on the row above. `stretch`: width and height vary on their own, so one picture gives many stones and none turns against the light. */
  stack?: { rules: StampRule[]; step: number; jitter: number; stretch: Range };
  /** Single stamps on the wall's thickest spots. `fit`: kept whole on the wall, `shore` cells clear of its edge, at most `share` of its width, `apart` cells from the next. */
  accents: { rules: StampRule[]; fit?: { shore: number; share: number; apart: number } };
  /** Lizards that live on the rim. */
  lizards?: number;
  /** Light across the wall, top left to bottom right. */
  light: Array<[number, string]>;
  /** Lines along every path, widest first; `grow` in cells beyond the path's edge. */
  edge: Array<{ grow: number; color: string }>;
  /** Keep those lines inside the block and give the entrance outside it this quiet rim instead. */
  stubRim?: string;
  /** The same line around the outside of the block. */
  frame?: { width: number; color: string };
  /** Uneven dabs along the edge (foam). */
  dabs?: { grow: number; size: Range; step: number; color: string };
  /**
   * Raised walls (hedge, grass, stone) throw a shadow on the path; sunken ones
   * (water) take the sand's shadow, and the pool lies in a bank of path sand
   * (`bank` cells wide, `shore` the wet line around it) instead of standing up.
   */
  relief: { kind: 'raised'; block: string; wall: string } | { kind: 'sunken'; bank: number; shore: string; shade: string };
  /** The path until its picture is here, and the wash that calms it. */
  path: string;
  wash: string;
  clearing: { glow: [string, string, string]; pebble: [number, number, number] };
  prints: string;
}

/** What moves on its own. Counts; everything is off or still with reduced motion. */
export interface WorldLifeSpec {
  /** `moth`: in the pale colours of the night. */
  butterflies: { count: number; moth?: true };
  sunSpots: boolean;
  fallingLeaves: boolean;
  visitors: boolean;
  dragonflies?: number;
  fish?: number;
  fireflies?: number;
  fluff?: number;
}

/** The one thing that answers the child's line. */
export type Interaction =
  /** Rings run from the fingertip into the water. */
  | { kind: 'ripples'; everyMs: number }
  /** The line is a lantern: buds in reach open and glow. */
  | { kind: 'lantern'; reach: number; holdMs: number }
  /** Loose stones in reach rock, two swings and still, and shed a few grains. */
  | { kind: 'wobble'; reach: number; degrees: number };

export interface World {
  id: WorldId;
  files: Partial<Record<ArtRole, string>>;
  palette: { wallLight: string; wallDark: string; path: string; accent: string };
  board: BoardLook;
  /** The hour that never changes here, laid into the pictures as they load (worldArt.ts). Without it the backdrop follows the clock. */
  grade?: { backdrop: Grade[]; plants: Grade[]; wall: Grade[] };
  /** Grains under the drawing tip. */
  dust: number[];
  life: WorldLifeSpec;
  touch: Interaction | null;
}

const TURN: Range = [0, Math.PI * 2];
/** Sandstone as it comes: as painted, in shade, sunlit, redder. */
const STONE_TONES = ['rgba(0,0,0,0)', 'rgba(104,30,16,0.3)', 'rgba(255,196,120,0.2)', 'rgba(150,40,40,0.2)', 'rgba(92,40,48,0.24)', 'rgba(240,140,70,0.18)'];
const foliage = (name: string): string => ASSETS.foliage[name]?.image ?? '';
const art = (id: WorldId): World['files'] => {
  const at = (name: string): string => `assets/worlds/${id}/${name}.webp`;
  return {
    backdrop: at('backdrop'),
    ground: at('ground'),
    wall: at('wall'),
    wallA: at('wall-a'),
    wallB: at('wall-b'),
    stampA: at('stamp-a'),
    stampB: at('stamp-b'),
    fern: at('plant-fern'),
    monstera: at('plant-monstera'),
    banana: at('plant-banana'),
  };
};

export const WORLDS: Record<WorldId, World> = {
  jungle: {
    id: 'jungle',
    files: {
      backdrop: ASSETS.backgrounds.jungle.image,
      ground: ASSETS.backgrounds.ground.image,
      wallA: foliage('hedge-a'),
      wallB: foliage('hedge-b'),
      stampA: foliage('flower-bush'),
      stampB: foliage('rocks'),
      fern: foliage('fern'),
      monstera: foliage('monstera'),
      banana: foliage('banana-plant'),
    },
    palette: { wallLight: '#3f8a2e', wallDark: '#2c6a26', path: '#d8b46a', accent: '#e2543f' },
    board: {
      base: ['#3f8a2e', '#2c6a26'],
      tile: 4,
      cover: {
        rules: [
          { art: 'wallA', upTo: 0.5, size: [0.52, 0.72], turn: TURN },
          { art: 'wallB', upTo: 1, size: [0.52, 0.72], turn: TURN },
        ],
        step: 0.36,
        jitter: 0.12,
        alpha: [0.85, 1],
      },
      accents: {
        rules: [
          { art: 'stampA', upTo: 0.11, size: [0.3, 0.4], turn: [-0.6, 0.6] },
          { art: 'stampB', upTo: 0.16, size: [0.26, 0.34], turn: [-0.6, 0.6] },
        ],
      },
      light: [
        [0, 'rgba(255,240,180,0.16)'],
        [0.55, 'rgba(255,240,180,0)'],
        [1, 'rgba(10,40,10,0.18)'],
      ],
      edge: [{ grow: 0.035, color: 'rgba(22, 52, 18, 0.55)' }],
      relief: { kind: 'raised', block: 'rgba(30, 50, 10, 0.45)', wall: 'rgba(28, 60, 16, 0.42)' },
      path: '#d8b46a',
      wash: 'rgba(255, 246, 214, 0.22)',
      clearing: { glow: ['rgba(255, 236, 160, 0.75)', 'rgba(255, 226, 140, 0.25)', 'rgba(255, 226, 140, 0)'], pebble: [150, 140, 120] },
      prints: 'rgba(150, 105, 50, 0.38)',
    },
    dust: [0xb88a4a, 0xa77a3c, 0xc99a55],
    life: { butterflies: { count: 3 }, sunSpots: true, fallingLeaves: true, visitors: true },
    touch: null,
  },

  shallows: {
    id: 'shallows',
    files: art('shallows'),
    palette: { wallLight: '#5cc6c0', wallDark: '#2e8f99', path: '#f6e3b4', accent: '#f2789f' },
    board: {
      base: ['#2e8f99', '#237a86'],
      tile: 5,
      tone: 'rgba(0, 54, 78, 0.2)',
      cover: null,
      accents: {
        rules: [
          { art: 'stampA', upTo: 0.09, size: [0.3, 0.46], turn: [-0.25, 0.25], live: true },
          { art: 'wallA', upTo: 0.21, size: [0.3, 0.54], turn: [-0.3, 0.3], live: true },
          { art: 'wallB', upTo: 0.31, size: [0.3, 0.54], turn: [-0.3, 0.3], live: true },
          { art: 'stampB', upTo: 0.37, size: [0.24, 0.38], turn: [-0.1, 0.1] },
        ],
        // Whole on the open water, inside the foam.
        fit: { shore: 0.066, share: 0.8, apart: 1.05 },
      },
      light: [
        [0, 'rgba(150,240,225,0.12)'],
        [0.5, 'rgba(150,240,225,0)'],
        [1, 'rgba(0,50,70,0.14)'],
      ],
      stubRim: 'rgba(150, 104, 52, 0.4)',
      edge: [
        { grow: 0.06, color: '#3aa3a6' },
        { grow: 0.044, color: '#fff6e2' },
        { grow: 0.03, color: '#d8b478' },
      ],
      dabs: { grow: 0.034, size: [0.004, 0.034], step: 0.02, color: '#fff6e2' },
      relief: { kind: 'sunken', bank: 0.15, shore: '#d8b478', shade: 'rgba(0, 48, 66, 0.5)' },
      path: '#f6e3b4',
      wash: 'rgba(255, 244, 214, 0.3)',
      clearing: { glow: ['rgba(255, 226, 140, 0.5)', 'rgba(255, 220, 130, 0.22)', 'rgba(255, 220, 130, 0)'], pebble: [214, 176, 150] },
      prints: 'rgba(150, 105, 50, 0.34)',
    },
    dust: [0xd9b478, 0xc79f60, 0xe8cc94],
    life: { butterflies: { count: 0 }, sunSpots: true, fallingLeaves: false, visitors: false, dragonflies: 2, fish: 3 },
    touch: { kind: 'ripples', everyMs: 140 },
  },

  glade: {
    id: 'glade',
    files: art('glade'),
    // (DIRECTION's #5e7f62 / #33524e taken into the dusk: beside the jungle the green read as the same place.)
    palette: { wallLight: '#5f6c98', wallDark: '#343f6c', path: '#f4ddbc', accent: '#ffd96b' },
    board: {
      base: ['#4c5a86', '#343f6c'],
      tile: 4,
      cover: {
        rules: [
          { art: 'wallA', upTo: 0.5, size: [0.5, 0.68], turn: [-0.35, 0.35] },
          { art: 'wallB', upTo: 1, size: [0.5, 0.68], turn: [-0.35, 0.35] },
        ],
        step: 0.4,
        jitter: 0.12,
        alpha: [0.9, 1],
      },
      accents: {
        rules: [
          { art: 'wallA', upTo: 0.3, size: [0.38, 0.46], turn: [-0.2, 0.2], live: true, opens: 'stampA' },
          { art: 'stampB', upTo: 0.36, size: [0.32, 0.4], turn: [-0.12, 0.12] },
        ],
        fit: { shore: 0.016, share: 1, apart: 0 },
      },
      light: [
        [0, 'rgba(255,190,170,0.14)'],
        [0.5, 'rgba(120,110,190,0.04)'],
        [1, 'rgba(28,20,72,0.2)'],
      ],
      stubRim: 'rgba(92, 70, 94, 0.4)',
      edge: [{ grow: 0.035, color: 'rgba(30, 26, 66, 0.66)' }],
      relief: { kind: 'raised', block: 'rgba(38, 30, 60, 0.42)', wall: 'rgba(44, 36, 66, 0.4)' },
      path: '#f4ddbc',
      wash: 'rgba(255, 244, 224, 0.26)',
      clearing: { glow: ['rgba(255, 214, 120, 0.55)', 'rgba(255, 208, 120, 0.24)', 'rgba(255, 208, 120, 0)'], pebble: [168, 146, 158] },
      prints: 'rgba(120, 84, 66, 0.36)',
    },
    grade: {
      // The low sun stays in the top left corner; the rest of the meadow is already blue.
      backdrop: [
        { mode: 'color', stops: [[0, 'rgba(112,100,180,0)'], [0.24, 'rgba(112,100,180,0.42)'], [1, 'rgba(98,88,176,0.6)']] },
        { mode: 'multiply', stops: [[0, 'rgba(255,240,230,0.6)'], [0.25, 'rgba(250,244,255,0.5)'], [1, 'rgba(250,244,255,0.5)']] },
      ],
      plants: [
        { mode: 'color', stops: [[0, 'rgba(88,92,170,0.5)'], [1, 'rgba(78,78,166,0.66)']] },
        { mode: 'multiply', stops: [[0, 'rgba(226,220,250,0.7)'], [1, 'rgba(190,182,238,0.8)']] },
      ],
      wall: [
        { mode: 'color', stops: [[0, 'rgba(78,90,154,0.68)'], [1, 'rgba(78,90,154,0.68)']] },
        { mode: 'multiply', stops: [[0, 'rgba(190,190,236,0.8)'], [1, 'rgba(190,190,236,0.8)']] },
      ],
    },
    dust: [0xc9a27a, 0xb58d68, 0xdcb890],
    life: { butterflies: { count: 1, moth: true }, sunSpots: false, fallingLeaves: false, visitors: false, fireflies: 12 },
    touch: { kind: 'lantern', reach: 1.5, holdMs: 4000 },
  },

  gully: {
    id: 'gully',
    files: art('gully'),
    palette: { wallLight: '#e08a4e', wallDark: '#a9552f', path: '#fbebd0', accent: '#3fb8a0' },
    board: {
      base: ['#c4703e', '#a9552f'],
      tile: 4,
      tone: 'rgba(86, 28, 14, 0.3)',
      cover: null,
      stack: {
        rules: [
          { art: 'wallA', upTo: 0.42, size: [0.4, 0.96], turn: [-0.26, 0.26], tones: STONE_TONES },
          { art: 'wallB', upTo: 1, size: [0.4, 0.96], turn: [-0.26, 0.26], tones: STONE_TONES },
        ],
        step: 0.42,
        jitter: 0.15,
        stretch: [0.78, 1.34],
      },
      accents: {
        rules: [
          { art: 'stampA', upTo: 0.09, size: [0.3, 0.4], turn: [-0.2, 0.2] },
          { art: 'stampB', upTo: 0.34, size: [0.44, 0.48], turn: [0, 0], live: true },
        ],
        fit: { shore: 0.006, share: 1, apart: 1.25 },
      },
      lizards: 2,
      light: [
        [0, 'rgba(255,214,150,0.12)'],
        [0.5, 'rgba(255,214,150,0)'],
        [1, 'rgba(70,16,20,0.2)'],
      ],
      stubRim: 'rgba(140, 82, 50, 0.4)',
      edge: [{ grow: 0.04, color: '#5d2c1b' }],
      frame: { width: 0.035, color: '#6e3420' },
      relief: { kind: 'raised', block: 'rgba(84, 36, 20, 0.45)', wall: 'rgba(96, 42, 24, 0.38)' },
      path: '#fbebd0',
      wash: 'rgba(255, 243, 220, 0.62)',
      clearing: { glow: ['rgba(255, 220, 130, 0.55)', 'rgba(255, 212, 124, 0.24)', 'rgba(255, 212, 124, 0)'], pebble: [196, 128, 92] },
      prints: 'rgba(150, 92, 56, 0.34)',
    },
    dust: [0xd8b48c, 0xc79c72, 0xe8ccaa],
    life: { butterflies: { count: 0 }, sunSpots: true, fallingLeaves: false, visitors: false, fluff: 5 },
    touch: { kind: 'wobble', reach: 1, degrees: 14 },
  },
};

/**
 * The glade in a warmer dusk (?dusk=warm, dev server only): teal walls, a rosy
 * path, plants that keep more of their own green. A function, so the build
 * drops it with its only caller until one of the two dusks is chosen.
 */
export function warmDusk(cold: World): World {
  return {
    ...cold,
    palette: { wallLight: '#3f6466', wallDark: '#2c4a52', path: '#f0d6d0', accent: '#ffd96b' },
    board: {
      ...cold.board,
      base: ['#35575b', '#2c4a52'],
      light: [
        [0, 'rgba(255,196,150,0.16)'],
        [0.5, 'rgba(190,120,140,0.05)'],
        [1, 'rgba(40,20,56,0.18)'],
      ],
      stubRim: 'rgba(104, 66, 78, 0.4)',
      edge: [{ grow: 0.035, color: 'rgba(24, 36, 48, 0.66)' }],
      relief: { kind: 'raised', block: 'rgba(52, 30, 48, 0.42)', wall: 'rgba(60, 34, 50, 0.4)' },
      path: '#f0d6d0',
      wash: 'rgba(238, 208, 214, 0.6)',
    },
    grade: {
      // Overlay: the pale ground turns rosy while the dark leaves keep their green; then half a dusk over both.
      backdrop: [
        { mode: 'overlay', stops: [[0, 'rgba(122,144,166,0)'], [0.24, 'rgba(122,144,166,0.6)'], [1, 'rgba(120,146,172,0.7)']] },
        { mode: 'color', stops: [[0, 'rgba(150,132,146,0)'], [0.24, 'rgba(150,132,146,0.3)'], [1, 'rgba(136,120,150,0.36)']] },
        { mode: 'multiply', stops: [[0, 'rgba(255,238,226,0.6)'], [0.25, 'rgba(250,244,250,0.4)'], [1, 'rgba(240,234,250,0.4)']] },
      ],
      // Half of the cold dusk.
      plants: [
        { mode: 'color', stops: [[0, 'rgba(88,92,170,0.25)'], [1, 'rgba(78,78,166,0.33)']] },
        { mode: 'multiply', stops: [[0, 'rgba(226,220,250,0.35)'], [1, 'rgba(190,182,238,0.4)']] },
      ],
      wall: [
        { mode: 'color', stops: [[0, 'rgba(56,102,114,0.7)'], [1, 'rgba(56,102,114,0.7)']] },
        { mode: 'multiply', stops: [[0, 'rgba(166,190,200,0.85)'], [1, 'rgba(166,190,200,0.85)']] },
      ],
    },
  };
}
