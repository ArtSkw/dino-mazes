/**
 * Giganto's walk to the next place (docs/TRAILER_POLISH.md decision 22), as numbers: when his feet
 * land, where the camera is, which pictures lie how deep. No drawing and no clock of its own: every
 * value follows from the ms since the leaves began to part.
 *
 * Lengths are px of his painting, as in giantWalk.ts: x right, y down, y 0 the ground under his near
 * foot. `x 0` is where the hips are at the first contact.
 */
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
}

/** Where such a plant stands: left edge, top edge and width, as a layer's. `shape`: its picture's height / width. */
export function plantAt(plant: Plant, shot: Shot, aspect: number, shape: number): { x: number; y: number; w: number } {
  const h = shot.w / aspect;
  const w = plant.size * Math.sqrt(shot.w * h);
  return { x: plant.across * shot.w + shot.x * plant.depth - w / 2, y: shot.y + h / 2 - Math.min(plant.shows * h, w * shape), w };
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
  /** The colour the sky goes on in above its picture. */
  sky: number;
  /** The light on him: [ms, 0xrrggbb]. */
  light: ReadonlyArray<readonly [number, number]>;
  /** Sunbeams that fall behind him: left edge, top edge and width, as a layer's. The last of them is gone by `clears` ms, and so is the green dusk under the trees. */
  beams: ReadonlyArray<{ depth: number; x: number; y: number; w: number; much: number }>;
  clears: number;
  /** Beyond this x he steps into water. */
  shore: number;
  lands: Shoreline;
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
    beams: 'assets/intro/light-shafts.webp',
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
  sky: 0x29b5f8,
  light: [[0, 0xeef0c6], [1400, 0xf5f4d8], [3000, 0xfbfaf0], [4200, 0xffffff]],
  beams: [
    { depth: 0.95, x: -1250, y: -1500, w: 2300, much: 0.34 },
    { depth: 1.1, x: -350, y: -1560, w: 1900, much: 0.26 },
  ],
  clears: 4200,
  shore: 1690,
  // (Its way down to the lower edge, 0.37 between the reeds, is left under water: a pool with such a tail is a speech bubble.)
  lands: { shape: 1.5, shore: [0.413, 0.421, 0.407, 0.407, 0.389, 0.404, 0.372, 0.355, 0.316, 0.262, 0.273, 0.245, 0.253, 0.268, 0.272, 0.276, 0.280, 0.281, 0.280, 0.266, 0.255, 0.257, 0.274, 0.257, 0.327, 0.367, 0.374, 0.408, 0.431, 0.433, 0.456, 0.420, 0.415, 0.428, 0.439, 0.441, 0.425, 0.440, 0.422, 0.388, 0.368, 0.339, 0.329, 0.298, 0.286, 0.261, 0.250, 0.249, 0.249, 0.242, 0.249, 0.264, 0.281, 0.308, 0.316, 0.329, 0.363, 0.378, 0.400, 0.418, 0.453, 0.427, 0.445, 0.425] },
};

/** Drawn into the GPU at this share of their size: light has no edges. */
export const SOFT: Readonly<Record<string, number>> = { beams: 0.5 };

/** The routes that have their film; the others keep the short way behind the leaves. */
export const ROUTES: readonly Route[] = [JUNGLE_SHALLOWS];
export const routeFor = (from: WorldId, to: WorldId): Route | null => ROUTES.find((r) => r.from === from && r.to === to) ?? null;
