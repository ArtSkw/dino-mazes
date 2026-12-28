/**
 * Where the leaves of the curtain stand (docs/TRAILER_POLISH.md decision 25, "giant leaves"): shut, a
 * little apart while the game waits for the first tap, and gone. Pure functions of the screen's size.
 *
 * One rule for every shape. The composition is drawn twice, for a tablet on its side and for a phone held
 * upright. A screen in between gets a mix of the two by its proportions, one beyond them the nearer one.
 * Places are shares of the screen; a leaf's size goes with the screen's middle size, √(width · height).
 *
 * Two dark banks at the back (`pool`, `bank`) close the screen by themselves, whatever the leaves in front
 * do; they are cut straight at their outer, top and bottom edges, which have to stay outside. A leaf turns
 * about its own hinge, the end it grows from.
 */
import { ASSETS, CURTAIN_LEAVES, type CurtainLeaf } from '../game/assets';

/** The leaf's hinge on the screen (px), the leaf's width (px, without its shadow) and how far it is turned clockwise (degrees). */
export interface LeafPlace {
  x: number;
  y: number;
  w: number;
  r: number;
}

/** Middle x and y, width, degrees clockwise, as drawn on the two screens. */
type Drawn = readonly [x: number, y: number, w: number, r: number];

type Swept = readonly [x: number, y: number, turn: number];

interface Leaf {
  /** What it turns about (shares of its width and height). */
  hinge: readonly [number, number];
  /** Its way out, and how far it turns on it. */
  out: readonly [x: number, y: number, turn: number];
  /** Its turn to go: 0 first, 1 last. (Coming in it is the other way round.) */
  late: number;
  /** Shut and waiting. */
  tablet: readonly [Drawn, Drawn];
  phone: readonly [Drawn, Drawn];
  /** In the opening's sweep, all leaves in one, tablet and phone: from its middle (shares of the middle size), down the screen, turned further by. */
  sweep: readonly [Swept, Swept];
}

const TABLET = [1180, 820] as const;
const PHONE = [390, 844] as const;

const FRONT: Record<Exclude<CurtainLeaf, 'pool' | 'bank'>, Leaf> = {
  oak: { hinge: [0.95, 1], out: [1, 0.12, 24], late: 0.7, tablet: [[655, 640, 440, -20], [1430, 560, 380, -8]], phone: [[292, 446, 322, -22], [560, 470, 280, -10]], sweep: [[0.1, 0.62, 0], [0.1, 0.6, 0]] },
  olive: { hinge: [0.02, 0.03], out: [-1, -0.3, 16], late: 0.6, tablet: [[205, 76, 697, -6], [32, 66, 526, -9]], phone: [[44, 75, 386, -8], [-42, 52, 288, -9]], sweep: [[0.2, 0.1, 0], [0.22, 0.09, 0]] },
  taro: { hinge: [0.69, 0], out: [1, -0.3, -26], late: 0.2, tablet: [[919, 118, 842, 9], [1144, 90, 674, 5]], phone: [[333, 140, 461, 18], [417, 140, 363, 7]], sweep: [[-0.12, 0.16, 0], [-0.04, 0.13, 0]] },
  copper: { hinge: [0.02, 1], out: [-0.4, 1, -24], late: 0.5, tablet: [[560, 640, 270, -12], [345, 600, 200, 14]], phone: [[158, 566, 176, -8], [124, 604, 132, 3]], sweep: [[0.34, 0.6, 0], [0.36, 0.62, 0]] },
  lotus: { hinge: [0.22, 0.7], out: [-1, 0.3, -20], late: 0.35, tablet: [[184, 825, 741, 8], [32, 767, 642, 6]], phone: [[5, 782, 417, -8], [-44, 728, 359, -2]], sweep: [[0.16, 0.92, 0], [0.2, 0.92, 0]] },
  fan: { hinge: [0.94, 1], out: [1, 0.25, 24], late: 0.1, tablet: [[946, 757, 843, -4], [1158, 700, 682, -4]], phone: [[319, 712, 505, -4], [432, 695, 398, -2]], sweep: [[-0.16, 0.86, 0], [-0.1, 0.86, 0]] },
  banana: { hinge: [0.04, 0.98], out: [-1, -0.2, -26], late: 0, tablet: [[363, 374, 1038, -6], [-39, 273, 885, 4]], phone: [[64, 427, 588, -23], [-91, 341, 524, -12]], sweep: [[0.16, 0.44, 0], [0.18, 0.41, -30]] },
};
const isFront = (name: CurtainLeaf): name is keyof typeof FRONT => name in FRONT;

/** The flower and the bird on the banana leaf, as shares of the leaf: middle x and y, width. [shut, waiting] */
const GUESTS = {
  flower: { turn: -9, tablet: [[0.433, 0.382, 0.143], [0.763, 0.464, 0.167]], phone: [[0.631, 0.37, 0.179], [0.824, 0.445, 0.2]] },
  bird: { turn: -31, tablet: [[0.873, 0.337, 0.129], [0.873, 0.337, 0.129]], phone: [[0.974, 0.333, 0.154], [0.974, 0.333, 0.154]] },
} as const;

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** The screen's middle size. */
export const middle = (vw: number, vh: number): number => Math.sqrt(vw * vh);
/** 0 the phone's composition, 1 the tablet's. */
const wide = (vw: number, vh: number): number => {
  const [p, t] = [Math.log(PHONE[0] / PHONE[1]), Math.log(TABLET[0] / TABLET[1])];
  return Math.min(1, Math.max(0, (Math.log(vw / vh) - p) / (t - p)));
};

/** Height over width. */
const tall = (name: CurtainLeaf): number => ASSETS.curtain[name].leaf[3] / ASSETS.curtain[name].leaf[2];

export const hinge = (name: CurtainLeaf): readonly [number, number] => (isFront(name) ? FRONT[name].hinge : [name === 'pool' ? 0.12 : 0.88, 0.5]);
export const late = (name: CurtainLeaf): number => (isFront(name) ? FRONT[name].late : 1);

/** From a leaf's middle to its hinge. */
function hung(name: CurtainLeaf, x: number, y: number, w: number, r: number): LeafPlace {
  const [u, v] = hinge(name);
  const [a, dx, dy] = [(r * Math.PI) / 180, (u - 0.5) * w, (v - 0.5) * w * tall(name)];
  return { x: x + dx * Math.cos(a) - dy * Math.sin(a), y: y + dx * Math.sin(a) + dy * Math.cos(a), w, r };
}

/** The dark banks: shut they lie over each other across the middle, waiting they only line the edges. */
function bank(name: 'pool' | 'bank', shut: boolean, vw: number, vh: number): LeafPlace {
  const side = name === 'pool' ? -1 : 1;
  const edge = side < 0 ? 0 : vw;
  const [, , pw, ph] = ASSETS.curtain[name].leaf;
  if (shut) {
    // Wide and high enough that the two seal the screen even turned a few degrees (the solid part of either is 375 px of its picture or more).
    const k = Math.max((vw * 0.53 + vh * 0.055) / 370, vh / 690);
    // Each reaches a little past the middle and no further: on a phone, where one is wider than the screen, they would shut too soon and part too late.
    const out = Math.max(vh * 0.05 + 16 * k, 370 * k - vw * 0.5 - vh * 0.045);
    return hung(name, edge - side * ((pw * k) / 2 - out), vh / 2, pw * k, 0);
  }
  const u = wide(vw, vh);
  const w = Math.max((vh * 1.14 * pw) / ph, vw * 0.41);
  return hung(name, edge - side * (vw * mix(side < 0 ? 0.389 : 0.371, 0.239, u) - w / 2), vh * (0.5 - 0.039 * (1 - u)), w, 0);
}

export function leafPlace(name: CurtainLeaf, state: 'shut' | 'waiting', vw: number, vh: number): LeafPlace {
  if (!isFront(name)) return bank(name, state === 'shut', vw, vh);
  const i = state === 'shut' ? 0 : 1;
  const [t, p, u] = [FRONT[name].tablet[i], FRONT[name].phone[i], wide(vw, vh)];
  // (Waiting on a low wide screen they stay clear of the button in its middle.)
  const size = mix(p[2] / middle(...PHONE), t[2] / middle(...TABLET), u) * (state === 'shut' ? middle(vw, vh) : Math.min(middle(vw, vh), 1.3 * vh));
  return hung(name, mix(p[0] / PHONE[0], t[0] / TABLET[0], u) * vw, mix(p[1] / PHONE[1], t[1] / TABLET[1], u) * vh, size, mix(p[3], t[3], u));
}

/** The corners of its picture, shadow and all, from its hinge. */
function corners(name: CurtainLeaf, { w, r }: LeafPlace): Array<[number, number]> {
  const { width, height, leaf } = ASSETS.curtain[name];
  const [u, v] = hinge(name);
  const k = w / leaf[2];
  const [ox, oy] = [leaf[0] + u * leaf[2], leaf[1] + v * leaf[3]];
  const [c, s] = [Math.cos((r * Math.PI) / 180), Math.sin((r * Math.PI) / 180)];
  return [[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => [((x! - ox) * c - (y! - oy) * s) * k, ((x! - ox) * s + (y! - oy) * c) * k]);
}

/** Out of the screen altogether from `from`, its own way, and a little further: it leaves at speed. */
export function leafGone(name: CurtainLeaf, from: LeafPlace, vw: number, vh: number): LeafPlace {
  const [ox, oy, turn] = isFront(name) ? FRONT[name].out : [name === 'pool' ? -1 : 1, 0, 0];
  const to = { ...from, r: from.r + turn };
  const at = corners(name, to);
  const xs = at.map(([x]) => from.x + x);
  const ys = at.map(([, y]) => from.y + y);
  const ways = [ox < 0 ? Math.max(...xs) / -ox : (vw - Math.min(...xs)) / ox, oy < 0 ? Math.max(...ys) / -oy : oy > 0 ? (vh - Math.min(...ys)) / oy : Infinity];
  const far = Math.max(0, Math.min(...ways)) * 1.08 + 8;
  return { ...to, x: from.x + ox * far, y: from.y + oy * far };
}

/**
 * On an upright screen, in the first opening: the round leaf and the fan side by side over the foot of the
 * screen, sinking a little (`sunk` 0 to 1) as the friends get smaller. The others: null.
 */
export function leafFoot(name: CurtainLeaf, sunk: number, vw: number, vh: number): LeafPlace | null {
  if (name !== 'lotus' && name !== 'fan') return null;
  const { w } = leafPlace(name, 'waiting', vw, vh);
  const reach = w / vw;
  const down = sunk * (0.11 - 0.1 * wide(vw, vh));
  return name === 'lotus' ? hung(name, vw * (0.45 - 0.23 * reach), vh * (0.93 + down), w, 0) : hung(name, vw * (0.3 + 0.5 * reach), vh * (0.94 + down), w, 6);
}

/**
 * All leaves in one, for the opening's sweep across the screen: the two banks back to back about the line
 * `seam`, the big leaves over the joint. `from` and `to`: how far they reach left and right of the line.
 */
export function leafSweep(name: CurtainLeaf, seam: number, vw: number, vh: number): LeafPlace {
  const rest = leafPlace(name, 'waiting', vw, vh);
  if (isFront(name)) {
    const [t, p] = FRONT[name].sweep;
    const [x, y, turn] = [0, 1, 2].map((n) => mix(p[n]!, t[n]!, wide(vw, vh))) as [number, number, number];
    return hung(name, seam + x * middle(vw, vh), y * vh, rest.w, rest.r + turn);
  }
  const lap = rest.w * 0.08;
  return hung(name, seam + (name === 'pool' ? 1 : -1) * (rest.w / 2 - lap), vh / 2, rest.w, 0);
}
export function sweepReach(vw: number, vh: number): { from: number; to: number } {
  const xs = CURTAIN_LEAVES.flatMap((name) => {
    const at = leafSweep(name, 0, vw, vh);
    return corners(name, at).map(([x]) => at.x + x);
  });
  return { from: -Math.min(...xs), to: Math.max(...xs) };
}

/** The picture's box on the page: its size, and where in it the hinge is. */
export function leafBox(name: CurtainLeaf, w: number): { width: number; height: number; x: number; y: number } {
  const { width, height, leaf } = ASSETS.curtain[name];
  const k = w / leaf[2];
  const [u, v] = hinge(name);
  return { width: width * k, height: height * k, x: (leaf[0] + u * leaf[2]) * k, y: (leaf[1] + v * leaf[3]) * k };
}

/** A guest on the banana leaf: its middle and width in the leaf picture's box (px), turned so that it stands as painted on the screen. */
export function guestAt(guest: keyof typeof GUESTS, state: 'shut' | 'waiting', vw: number, vh: number): { x: number; y: number; w: number; r: number } {
  const { w, r } = leafPlace('banana', state, vw, vh);
  const { leaf } = ASSETS.curtain.banana;
  const k = w / leaf[2];
  const i = state === 'shut' ? 0 : 1;
  const [t, p] = [GUESTS[guest].tablet[i], GUESTS[guest].phone[i]];
  const [x, y, size] = [0, 1, 2].map((n) => mix(p[n]!, t[n]!, wide(vw, vh))) as [number, number, number];
  return { x: (leaf[0] + x * leaf[2]) * k, y: (leaf[1] + y * leaf[3]) * k, w: size * w, r: GUESTS[guest].turn - r };
}
