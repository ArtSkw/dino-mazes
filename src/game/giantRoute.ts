/**
 * Giganto's walk to the next place (docs/TRAILER_POLISH.md decision 22), as numbers: when his feet
 * land, where the camera is, which pictures lie how deep. No drawing and no clock of its own: every
 * value follows from the ms since the leaves began to part.
 *
 * Lengths are px of his painting, as in giantWalk.ts: x right, y down, y 0 the ground under his near
 * foot. `x 0` is where the hips are at the first contact.
 */
import type { Cover } from './giantCover';
import type { Into } from './giantStep';
import { along, standAt, type Gait, type GiantRig } from './giantWalk';
import type { Shoreline, Tide } from './giantWash';
import type { WorldId } from './worlds';

/** One picture of the scenery. */
export interface Layer {
  name: string;
  /** How much of the camera's way it moves, 1: it stands on his ground. At the horizon's own (`HORIZON`) it lies beyond the ground. */
  depth: number;
  /** Its corner and size, seen with the camera at x 0. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** A wide screen sees more of it than there is: there it is larger, from its lower left corner. */
  fills?: true;
  /** Only a tall screen sees that high. */
  high?: true;
  flip?: true;
  /** It stands before him, its foot on the lower edge: a landing foot makes it rock. */
  front?: true;
  /** The hour laid over its picture, 0xrrggbb. */
  tint?: number;
  /** Between these ms it comes over what lies behind it: the same sky in another light. */
  comes?: readonly [number, number];
}

/**
 * A plant between him and us. It is set by the moment (ms) it is seen best, in shares of that
 * picture, so it frames every screen the same way. A picture that sees lower takes it down with it: its
 * foot never shows.
 */
export interface Plant {
  name: string;
  depth: number;
  at: number;
  /** Its middle, from the middle of the picture (of the width). */
  across: number;
  /** Its width (of the picture's size: the root of width × height). */
  size: number;
  /** At most so much of the picture's height is it. */
  shows: number;
  /** It leans in the wind about its foot, by so many degrees. */
  sways: number;
  flip?: true;
  tint?: number;
}

/** Where such a plant stands: left edge, top edge and width, as a layer's. `shape`: its picture's height / width. */
export function plantAt(plant: Plant, shot: Shot, aspect: number, shape: number): { x: number; y: number; w: number } {
  const h = shot.w / aspect;
  const w = plant.size * Math.sqrt(shot.w * h);
  return { x: plant.across * shot.w + shot.x * plant.depth - w / 2, y: shot.y + h / 2 - Math.min(plant.shows * h, w * shape), w };
}

/** So much of a plant may lie behind a later one, of the narrower one's width. */
const CROWDED = 0.35;

/**
 * The plants that stand on a screen of this shape. Each is placed by its own moment, so on some
 * screens two would grow out of one spot: there the earlier one is left out. Those of one moment are
 * a group and stay together.
 */
export function standing(plants: readonly Plant[], shot: (p: number) => Shot, aspect: number, until: number): readonly Plant[] {
  const place = new Map(plants.map((p) => [p, plantAt(p, shot(p.at), aspect, 1)]));
  /** What the screen sees of it then, left and right. */
  const seen = (plant: Plant, s: Shot): [number, number] => {
    const { x, w } = place.get(plant)!;
    const left = x + s.x * (1 - plant.depth);
    return [Math.max(left, s.x - s.w / 2), Math.min(left + w, s.x + s.w / 2)];
  };
  const meets = (a: Plant, b: Plant): boolean => {
    const least = CROWDED * Math.min(place.get(a)!.w, place.get(b)!.w);
    for (let t = 0; t < until; t += 40) {
      const [[al, ar], [bl, br]] = [seen(a, shot(t)), seen(b, shot(t))];
      if (Math.min(ar, br) - Math.max(al, bl) > least) return true;
    }
    return false;
  };
  return plants.filter((p) => !plants.some((q) => q.at > p.at && meets(p, q)));
}

/** A piece of the ground's painting: its corner and size, seen with the camera at `seen`. */
export interface Ground {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Route {
  from: WorldId;
  to: WorldId;
  /** Pictures by name, under public/. */
  images: Readonly<Record<string, string>>;
  /** Far to near. */
  layers: readonly Layer[];
  plants: readonly Plant[];
  /** Laid over each other from the first; the top of the first is the horizon. */
  ground: readonly Ground[];
  /** The camera's x their painting was made from. */
  seen: number;
  /** The colour the sky goes on in above its picture: [ms, 0xrrggbb]. */
  sky: ReadonlyArray<readonly [number, number]>;
  /** The light on him: [ms, 0xrrggbb]. */
  light: ReadonlyArray<readonly [number, number]>;
  /** How much of the shade he walks in, 0 to 1: keys [ms, share]. */
  under: ReadonlyArray<readonly [number, number]>;
  /** The colour of that shade, darkest at the rim of the picture. */
  shade: number;
  /** Sunbeams that fall behind him there: left edge, top edge and width, as a layer's. */
  beams: ReadonlyArray<{ depth: number; x: number; y: number; w: number; much: number; flip?: true }>;
  /** Between these x light plays on water. */
  glints?: readonly [number, number];
  /** Between these x the ground keeps his prints. */
  prints: readonly [number, number];
  /** What his last step goes into. */
  into: Into;
  /** What covers the picture then and opens on the live place: the water, back to its painted shore, or pieces. */
  lands: Shoreline | Cover;
}

/** How much of the camera's way the ground moves at the height `y`: little at the horizon, more towards us, and all of it, as one rigid strip, between his two feet. */
export function groundDepth(route: Route, rig: GiantRig, y: number): number {
  const horizon = route.ground[0]!.y;
  const [back, front] = stripOf(rig);
  if (y < back) return HORIZON + ((1 - HORIZON) * (y - horizon)) / (back - horizon);
  // It speeds up as it comes nearer, but never so much that a tall picture runs past its end.
  return y > front ? 1 + NEAREST * (1 - Math.exp(((HORIZON - 1) * (y - front)) / (-horizon * NEAREST))) : 1;
}
export const HORIZON = 0.16;
const NEAREST = 0.6;

/**
 * Where the height `y` of the ground's painting lies on a screen that sees down to `lowest`. A tall
 * screen sees more of the near ground than was painted: it is drawn out downwards, more and more, as
 * ground is that lies at our feet and is seen from above.
 */
export function groundAt(route: Route, rig: GiantRig, lowest: number, y: number): number {
  const [, front] = stripOf(rig);
  const [first] = route.ground;
  const painted = first!.y + first!.h - front;
  const more = Math.max(0, lowest - front - painted);
  return y > front ? y + more * ((y - front) / painted) ** 2 : y;
}

/** The lowest height the camera sees on its whole way; `aspect`: the screen's width / height. */
export function lowestSeen(shot: (p: number) => Shot, end: number, aspect: number): number {
  let y = 0;
  for (let p = 0; p <= end; p += 50) y = Math.max(y, shot(p).y + shot(p).w / aspect / 2);
  return y;
}

/** From behind his far foot to before his near one. */
export const stripOf = (rig: GiantRig): readonly [number, number] => [-rig.farther - 24, 26];

/** His steps before the leaves part are walked too, so the first one seen is no beginning. */
const BEFORE = 2;
/** The first contact, ms after the leaves begin to part: felt more than seen. */
const FIRST = 100;
/** Steps seen: jaw, dry sand, ferns, the last dry one, water. */
export const STEPS = 5;

export interface Beats extends Tide {
  /** ms of the contacts. */
  contacts: number[];
}

/** One calm picture of him instead of the film: the moment it shows, how long, and the dissolve after it, ms. */
export const STILL = { at: 1560, ms: 1100, fade: 200 } as const;

export function beatsFor(gait: Gait): Beats {
  const contacts = Array.from({ length: STEPS }, (_, k) => FIRST + k * gait.stepMs);
  const last = contacts[STEPS - 1]!;
  return { contacts, swell: last + 430, covered: last + 850, end: last + 1450 };
}

/** The time of giantWalk.ts at `p` ms of the passage. */
export const walkTime = (gait: Gait, p: number): number => p - FIRST + BEFORE * gait.stepMs;
/** His eyes go by a clock of their own: as the leaves part his lid rises, and he looks at the child. */
export const eyeTime = (gait: Gait, p: number): number => walkTime(gait, p) + 388;
/** Its world, seen from this passage's x 0. */
export const walkOrigin = (gait: Gait): number => BEFORE * gait.step;
/** Where the pad of the k-th step seen stands. */
export const padAt = (rig: GiantRig, gait: Gait, k: number): { x: number; y: number } => {
  const s = standAt(rig, gait, k + BEFORE);
  return { x: s.x - walkOrigin(gait), y: k % 2 === 0 ? 0 : -rig.farther };
};

/** What the screen shows: the middle of the picture, and how many px of his painting it is wide. */
export interface Shot {
  x: number;
  y: number;
  w: number;
}

/** From the tip of his tail to his snout, the middle of that and the middle of his head, seen from the hips; `top`: his crest. */
export function spanOf(rig: GiantRig): { length: number; middle: number; top: number; head: { x: number; y: number } } {
  const tail = Math.min(...rig.tail.map((q) => q.x));
  const snout = rig.neck[1].x + rig.head;
  return { length: snout - tail, middle: (snout + tail) / 2 - rig.near.hip.x, top: rig.neck[1].y - 0.42 * rig.head, head: { x: rig.neck[1].x + 0.46 * rig.head - rig.near.hip.x, y: rig.neck[1].y + 0.1 * rig.head - rig.ground } };
}

/** How he is framed on screens of one shape. A new screen, or another place for him, is a row here and no code. */
export interface Framing {
  /** For pictures up to this shape (width / height). */
  upTo: number;
  /** The whole of him, tail and all: his length takes this share of the width, unless his height would take more than that share of the height. */
  length: number;
  height: number;
  /** The ground under his near foot, from the top of the picture: with all of him in it, and close to the foot. */
  floor: number;
  footFloor: number;
  /** Close on his head, and close on his foot: at least so many head lengths across, and so many down. */
  head: readonly [number, number];
  foot: readonly [number, number];
  /** While he walks beside us: this share of the widest picture, and the camera so much of it ahead of him. */
  beside: number;
  ahead: number;
}

export const FRAMINGS: readonly Framing[] = [
  // An upright phone, an upright tablet, a tablet, a phone on its side and wide windows.
  { upTo: 0.62, length: 0.95, height: 0.8, floor: 0.7, footFloor: 0.7, head: [1.75, 1], foot: [1.95, 1], beside: 0.74, ahead: 0.13 },
  { upTo: 1.05, length: 0.93, height: 0.8, floor: 0.74, footFloor: 0.7, head: [1.8, 1.3], foot: [2.2, 1.6], beside: 0.84, ahead: 0.1 },
  { upTo: 1.8, length: 0.9, height: 0.8, floor: 0.81, footFloor: 0.7, head: [1.95, 1.4], foot: [2.4, 1.65], beside: 0.95, ahead: 0.06 },
  { upTo: Infinity, length: 0.86, height: 0.8, floor: 0.88, footFloor: 0.72, head: [2, 1.15], foot: [2.4, 1.6], beside: 0.95, ahead: 0.05 },
];

/** The row for a screen of this shape, with its widths in px of his painting. */
export function framing(rig: GiantRig, aspect: number): Framing & { wide: number; close: number; low: number } {
  const f = FRAMINGS.find((q) => aspect <= q.upTo)!;
  const across = ([w, h]: readonly [number, number]): number => rig.head * Math.max(w, h * aspect);
  return { ...f, wide: Math.max(spanOf(rig).length / f.length, ((rig.ground - spanOf(rig).top) / f.height) * aspect), close: across(f.head), low: across(f.foot) };
}

/**
 * The camera on a screen of this shape: close on his head, back until the tip of his tail is in the
 * picture, beside him, and down to the foot that steps into the water.
 */
export function cameraFor(rig: GiantRig, gait: Gait, aspect: number): (p: number) => Shot {
  const { contacts, swell, end } = beatsFor(gait);
  const [, dry, ferns, bank, water] = contacts as [number, number, number, number, number];
  const span = spanOf(rig);
  const speed = gait.step / gait.stepMs;
  const hips = (p: number): number => speed * (p - FIRST);
  const { floor, footFloor, wide, close, low, ahead, beside: share } = framing(rig, aspect);
  const beside = share * wide;
  const onGround = (w: number, at = floor): number => (w / aspect) * (0.5 - at);
  const foot = padAt(rig, gait, 4).x + 0.12 * rig.head;

  const w = along([[0, Math.log(close)], [370, Math.log(close * 1.03)], [dry - 60, Math.log(wide)], [ferns - 200, Math.log(wide)], [bank - 150, Math.log(beside)], [water - 120, Math.log(low)], [swell, Math.log(low * 0.95)], [end, Math.log(low * 0.9)]]);
  const lead = along([[0, span.head.x + 0.02 * close], [370, span.head.x + 0.02 * close], [dry - 60, span.middle], [ferns - 200, span.middle], [bank, span.middle + ahead * wide]]);
  const y = along([[0, span.head.y + 0.05 * close], [370, span.head.y + 0.05 * close], [dry - 60, onGround(wide)], [ferns - 200, onGround(wide)], [bank - 150, onGround(beside)], [water - 120, onGround(low, footFloor)], [end, onGround(low * 0.9, footFloor)]]);
  // He walks out of the camera's hands: it leaves his pace for the place where the foot will land.
  const leaves = along([[bank + 80, 0], [water - 60, 1]]);
  return (p) => ({ w: Math.exp(w(p)), x: (1 - leaves(p)) * (hips(p) + lead(p)) + leaves(p) * foot, y: y(p) });
}

/** His rig (tools/art/giant.py). */
export const FIGURE = 'assets/passage/giganto.json';
const PASSAGE = 'assets/passage/jungle-shallows/';

/** The jungle ends at the lagoon. */
const JUNGLE_SHALLOWS: Route = {
  from: 'jungle',
  to: 'shallows',
  images: {
    giant: 'assets/passage/giganto.webp',
    far: `${PASSAGE}far.webp`,
    bank: `${PASSAGE}bank.webp`,
    crown: `${PASSAGE}crown.webp`,
    ground: `${PASSAGE}ground.webp`,
    shore: `${PASSAGE}shore.webp`,
    splash: `${PASSAGE}splash.webp`,
    foam: `${PASSAGE}foam.webp`,
    beams: 'assets/passage/beams.webp',
    water: `${PASSAGE}water.webp`,
    fern: 'assets/foliage/fern.webp',
    monstera: 'assets/foliage/monstera.webp',
    banana: 'assets/foliage/banana-plant.webp',
    reeds: 'assets/worlds/shallows/plant-fern.webp',
    lotus: `${PASSAGE}lotus.webp`,
    leaf: 'assets/worlds/shallows/plant-monstera.webp',
  },
  layers: [
    { name: 'far', depth: 0.16, x: -960, y: -1800, w: 2600, h: 1500, fills: true },
    // Where the beach ends, far away.
    { name: 'banana', depth: 0.3, x: 26, y: -586, w: 300, h: 270 },
    { name: 'fern', depth: 0.3, x: 231, y: -548, w: 230, h: 244 },
    { name: 'banana', depth: 0.3, x: 366, y: -574, w: 280, h: 252 },
    // (A wide screen looks past its left end: there the trees go on as their own mirror.)
    { name: 'bank', depth: 0.9, x: -3458, y: -1732, w: 2560, h: 1756, flip: true },
    { name: 'bank', depth: 0.9, x: -900, y: -1732, w: 2560, h: 1756 },
    // Leaves over the fold, or it shows as leaves with two like halves.
    { name: 'monstera', depth: 0.9, x: -1850, y: -1180, w: 1070, h: 1003, flip: true },
    { name: 'crown', depth: 0.9, x: -900, y: -4087, w: 2560, h: 2560, high: true },
  ],
  plants: [
    { name: 'monstera', depth: 1.5, at: 1400, across: -0.46, size: 0.44, shows: 0.3, sways: 1.4 },
    { name: 'fern', depth: 1.5, at: 1400, across: 0.44, size: 0.32, shows: 0.17, sways: 2.4 },
    { name: 'banana', depth: 1.6, at: 4000, across: -0.42, size: 0.38, shows: 0.17, sways: 2, flip: true },
    { name: 'leaf', depth: 1.35, at: 5400, across: -0.44, size: 0.4, shows: 0.24, sways: 1.2 },
    { name: 'reeds', depth: 1.3, at: 5400, across: 0.5, size: 0.52, shows: 0.62, sways: 1.8 },
    { name: 'lotus', depth: 1.5, at: 5400, across: 0.3, size: 0.42, shows: 0.33, sways: 1.2 },
  ],
  ground: [
    { name: 'ground', x: -1400, y: -364, w: 4682, h: 1070 },
    { name: 'shore', x: 1316, y: -364, w: 1358, h: 802 },
  ],
  seen: 1000,
  sky: [[0, 0x29b5f8]],
  light: [[0, 0xeef0c6], [1400, 0xf5f4d8], [3000, 0xfbfaf0], [4200, 0xffffff]],
  under: [[1260, 1], [4200, 0]],
  shade: 0x06241a,
  beams: [
    { depth: 0.95, x: -1250, y: -1500, w: 2300, much: 0.34 },
    { depth: 1.1, x: -350, y: -1560, w: 1900, much: 0.26 },
  ],
  glints: [1830, 4130],
  prints: [-Infinity, 1690],
  into: 'water',
  // (Its way down to the lower edge, 0.37 between the reeds, is left under water: a pool with such a tail is a speech bubble.)
  lands: { shape: 1.5, shore: [0.413, 0.421, 0.407, 0.407, 0.389, 0.404, 0.372, 0.355, 0.316, 0.262, 0.273, 0.245, 0.253, 0.268, 0.272, 0.276, 0.280, 0.281, 0.280, 0.266, 0.255, 0.257, 0.274, 0.257, 0.327, 0.367, 0.374, 0.408, 0.431, 0.433, 0.456, 0.420, 0.415, 0.428, 0.439, 0.441, 0.425, 0.440, 0.422, 0.388, 0.368, 0.339, 0.329, 0.298, 0.286, 0.261, 0.250, 0.249, 0.249, 0.242, 0.249, 0.264, 0.281, 0.308, 0.316, 0.329, 0.363, 0.378, 0.400, 0.418, 0.453, 0.427, 0.445, 0.425] },
};

const HERE = {
  /** The far sky and the row of hills, the bank he walks along, and what is above it on tall screens. */
  far: { name: 'far', depth: HORIZON, x: -1480, y: -1932, w: 3160, h: 1580 },
  hills: { name: 'hills', depth: 0.45, x: -1420, y: -1000, w: 3420, h: 660 },
  bank: { name: 'bank', depth: 0.9, x: -1280, y: -1615, w: 3840, h: 1639 },
  crown: { name: 'crown', depth: 0.9, x: -900, y: -3535, w: 3040, h: 2400, high: true },
} as const satisfies Record<string, Layer>;
const GROUND: readonly Ground[] = [
  { name: 'ground', x: -1400, y: -364, w: 4682, h: 1070 },
  { name: 'shore', x: 1316, y: -364, w: 1358, h: 802 },
];
const shared = { giant: 'assets/passage/giganto.webp', beams: 'assets/passage/beams.webp' };
const own = (way: string, names: readonly string[]): Record<string, string> => Object.fromEntries(names.map((n) => [n, `assets/passage/${way}/${n}.webp`]));
const SCENERY = ['hills', 'bank', 'crown', 'ground', 'shore', 'sheet'] as const;
/** One sky in two lights: the evening comes, and goes, while he walks. */
const SKIES = { day: 'assets/passage/day.webp', evening: 'assets/passage/evening.webp' };
/** The glade's evening on its plants. */
const EVENING = 0xe6dcf4;

/** The reeds end in tall grass, and the day in the glade's evening. */
const SHALLOWS_GLADE: Route = {
  from: 'shallows',
  to: 'glade',
  images: {
    ...shared,
    ...SKIES,
    ...own('shallows-glade', [...SCENERY, 'grass-1', 'grass-2', 'grass-3']),
    reeds: 'assets/worlds/shallows/plant-fern.webp',
    leaf: 'assets/worlds/shallows/plant-monstera.webp',
    wheat: 'assets/worlds/glade/plant-fern.webp',
    toadstool: 'assets/worlds/glade/plant-monstera.webp',
    bells: 'assets/worlds/glade/plant-banana.webp',
  },
  layers: [
    { ...HERE.far, name: 'day' },
    { ...HERE.far, name: 'evening', comes: [700, 3900] },
    HERE.hills,
    HERE.bank,
    HERE.crown,
    { name: 'grass-1', depth: 1, x: 1440, y: -150, w: 330, h: 230, front: true, tint: EVENING },
    { name: 'grass-2', depth: 1, x: 2010, y: -220, w: 380, h: 300, front: true, flip: true, tint: EVENING },
    { name: 'grass-1', depth: 1, x: 1640, y: -78, w: 280, h: 168, front: true, flip: true, tint: EVENING },
    { name: 'grass-1', depth: 1, x: 1810, y: -44, w: 250, h: 150, front: true, tint: EVENING },
    { name: 'grass-3', depth: 1, x: 1950, y: -110, w: 290, h: 214, front: true, tint: EVENING },
  ],
  plants: [
    { name: 'reeds', depth: 1.5, at: 1400, across: -0.46, size: 0.44, shows: 0.34, sways: 1.8 },
    { name: 'leaf', depth: 1.5, at: 1400, across: 0.42, size: 0.34, shows: 0.2, sways: 1.4 },
    { name: 'wheat', depth: 1.6, at: 4000, across: -0.42, size: 0.4, shows: 0.24, sways: 2.4, flip: true, tint: EVENING },
    { name: 'toadstool', depth: 1.35, at: 5400, across: -0.44, size: 0.42, shows: 0.28, sways: 0.6, tint: EVENING },
    { name: 'bells', depth: 1.3, at: 5400, across: 0.46, size: 0.5, shows: 0.5, sways: 1.8, tint: EVENING },
  ],
  ground: GROUND,
  seen: 1000,
  sky: [[700, 0x36b0ed], [3900, 0x6187df]],
  light: [[0, 0xffffff], [1400, 0xffffff], [3600, 0xfff0e2], [5000, 0xffe2d4]],
  under: [[1600, 0], [4600, 1]],
  shade: 0x46245a,
  beams: [{ depth: 0.95, x: 700, y: -1500, w: 2300, much: 0.3, flip: true }],
  glints: [-2600, -500],
  prints: [-420, 1250],
  into: 'grass',
  lands: { sheet: 'sheet', pieces: ['grass-1', 'grass-2', 'grass-1', 'grass-3', 'grass-1'], size: 0.4, turns: 'up', tint: EVENING },
};

/** The grass ends between red rocks, and the evening in a bright day. */
const GLADE_GULLY: Route = {
  from: 'glade',
  to: 'gully',
  images: {
    ...shared,
    ...SKIES,
    ...own('glade-gully', [...SCENERY, 'puff-1', 'puff-2', 'puff-3']),
    wheat: 'assets/worlds/glade/plant-fern.webp',
    toadstool: 'assets/worlds/glade/plant-monstera.webp',
    agave: 'assets/worlds/gully/plant-fern.webp',
    cactus: 'assets/worlds/gully/plant-monstera.webp',
    aloe: 'assets/worlds/gully/plant-banana.webp',
  },
  layers: [{ ...HERE.far, name: 'evening' }, { ...HERE.far, name: 'day', comes: [900, 4000] }, HERE.hills, HERE.bank, HERE.crown],
  plants: [
    { name: 'wheat', depth: 1.5, at: 1400, across: -0.46, size: 0.44, shows: 0.32, sways: 2, tint: EVENING },
    { name: 'toadstool', depth: 1.5, at: 1400, across: 0.44, size: 0.34, shows: 0.2, sways: 0.6, tint: EVENING },
    { name: 'agave', depth: 1.6, at: 4000, across: -0.42, size: 0.4, shows: 0.2, sways: 1.2, flip: true },
    { name: 'cactus', depth: 1.35, at: 5400, across: -0.44, size: 0.4, shows: 0.26, sways: 0.5 },
    { name: 'aloe', depth: 1.3, at: 5400, across: 0.47, size: 0.46, shows: 0.5, sways: 1.6 },
  ],
  ground: GROUND,
  seen: 1000,
  sky: [[900, 0x6187df], [4000, 0x36b0ed]],
  light: [[0, 0xffe6da], [1400, 0xffecdf], [3600, 0xfffaf0], [5000, 0xffffff]],
  under: [[900, 1], [3900, 0]],
  shade: 0x46245a,
  beams: [{ depth: 0.95, x: -1250, y: -1500, w: 2300, much: 0.24 }],
  prints: [560, Infinity],
  into: 'stones',
  lands: { sheet: 'sheet', pieces: ['puff-2', 'puff-3'], size: 0.62, turns: 'roll', settles: { shape: 1.5, shore: [0.396, 0.393, 0.414, 0.421, 0.395, 0.387, 0.371, 0.328, 0.297, 0.286, 0.286, 0.267, 0.258, 0.259, 0.340, 0.335, 0.332, 0.335, 0.340, 0.258, 0.258, 0.272, 0.286, 0.314, 0.316, 0.336, 0.359, 0.379, 0.413, 0.435, 0.419, 0.419, 0.428, 0.441, 0.435, 0.405, 0.411, 0.428, 0.430, 0.406, 0.383, 0.362, 0.319, 0.306, 0.294, 0.270, 0.259, 0.250, 0.250, 0.258, 0.263, 0.280, 0.284, 0.288, 0.303, 0.340, 0.374, 0.392, 0.422, 0.421, 0.428, 0.444, 0.406, 0.432] } },
};

/** The red rocks end under the jungle's trees. */
const GULLY_JUNGLE: Route = {
  from: 'gully',
  to: 'jungle',
  images: {
    ...shared,
    ...own('gully-jungle', ['far', ...SCENERY, 'leaf-1', 'leaf-2', 'leaf-3']),
    agave: 'assets/worlds/gully/plant-fern.webp',
    cactus: 'assets/worlds/gully/plant-monstera.webp',
    fern: 'assets/foliage/fern.webp',
    monstera: 'assets/foliage/monstera.webp',
    banana: 'assets/foliage/banana-plant.webp',
  },
  layers: [
    HERE.far,
    HERE.hills,
    HERE.bank,
    HERE.crown,
    { name: 'fern', depth: 1, x: 1550, y: -190, w: 230, h: 244, front: true },
    { name: 'fern', depth: 1, x: 2050, y: -250, w: 280, h: 297, front: true, flip: true },
    { name: 'fern', depth: 1, x: 1720, y: -120, w: 170, h: 180, front: true, flip: true },
    { name: 'fern', depth: 1, x: 1960, y: -140, w: 190, h: 201, front: true },
  ],
  plants: [
    { name: 'agave', depth: 1.5, at: 1400, across: -0.46, size: 0.44, shows: 0.28, sways: 1.2 },
    { name: 'cactus', depth: 1.5, at: 1400, across: 0.44, size: 0.32, shows: 0.18, sways: 0.5 },
    { name: 'fern', depth: 1.6, at: 4000, across: -0.42, size: 0.36, shows: 0.2, sways: 2.2, flip: true },
    { name: 'monstera', depth: 1.35, at: 5400, across: -0.44, size: 0.44, shows: 0.28, sways: 1.4 },
    { name: 'banana', depth: 1.3, at: 5400, across: 0.47, size: 0.5, shows: 0.46, sways: 1.6 },
  ],
  ground: GROUND,
  seen: 1000,
  sky: [[0, 0x42aaec]],
  light: [[0, 0xffffff], [2400, 0xfffaf0], [3900, 0xf5f4d8], [5200, 0xeef0c6]],
  under: [[2200, 0], [4700, 1]],
  shade: 0x06241a,
  beams: [
    { depth: 0.95, x: 560, y: -1500, w: 2300, much: 0.34, flip: true },
    { depth: 1.1, x: 1200, y: -1560, w: 1900, much: 0.26, flip: true },
  ],
  prints: [-Infinity, 1500],
  into: 'ferns',
  lands: { sheet: 'sheet', pieces: ['leaf-1', 'leaf-2', 'leaf-3', 'leaf-1', 'leaf-2'], size: 0.46, turns: 'in' },
};

/** All the ways there are. */
export const ROUTES: readonly Route[] = [JUNGLE_SHALLOWS, SHALLOWS_GLADE, GLADE_GULLY, GULLY_JUNGLE];
export const routeFor = (from: WorldId, to: WorldId): Route | null => ROUTES.find((r) => r.from === from && r.to === to) ?? null;
