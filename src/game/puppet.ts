/**
 * A friend as a mesh puppet (docs/TRAILER_POLISH.md decision 18).
 *
 * One sharp painted plate bends along a spine instead of swapping paintings:
 * the base never moves, the neck (or, with no neck, the whole upper body)
 * curves, the head rides on it as a rigid piece (a face is never stretched),
 * and there is no cut between them, so there is no seam. The irises are their
 * own small images under the painted lid line; the lids are the painted ones
 * (tools/art/puppet.py). Everything is one Mesh2D on one texture.
 *
 * One mechanism for every friend; what differs is a rig (what bends, in
 * puppet.json) and a row in MOVES (how far, in what temper). Three parts:
 * where a point of the plate goes for a pose (`bendPoint`), how the pose moves
 * in time (`Motor`), both pure and tested without a game, and the mesh that
 * draws them (`Puppet`), owned by the actor (actor.ts), which still decides
 * what the friend does. Painted reactions take over only from the rest pose,
 * where the mesh is the painting.
 */
import type Phaser from 'phaser';
import { nodeNeighbors, nodePos } from '../domain/maze';
import type { TrailEngine } from '../domain/trail';
import type { CharacterId, Point } from '../domain/types';
import { toScreen, type Layout } from '../platform/layout';
import { PLATE, type Eyes, type Step, stepStart } from './actorTiming';
import { across, type ArmAim, ArmMotor, type ArmRig, type ArmTemper, type Hand, inPicture, layHand, layUpper, type Piece, pieceLength, type Rib, shadeOf } from './arm';
import { ASSETS } from './assets';
import { Homing, lag, stepSpring, type Spring } from './spring';

const DEG = Math.PI / 180;

/** How one friend moves: `limit` says how far, everything else in what temper. */
export interface Moves {
  /** The furthest any pose goes: the bend and the head's own angle (rad), the neck's stretch and dip,
   *  the breath (fractions of its length and of the height), the irises' offset and growth. */
  limit: { bend: number; head: number; stretch: number; dip: number; breath: number; eye: number; iris: number };
  /** The body's spring: damping (the less, the more it swings past) and frequency (Hz). */
  spring: readonly [number, number];
  /** Irises: two filters this long, so they start and stop softly twice this far behind the finger. */
  eyeS: number;
  /** The body sets off this long after the eyes. */
  waitS: number;
  /** She looks in darts, from one still pose to the next: the body goes on only when the line is this
   *  far from where she looks (share of `reach`), and not sooner than this (s). */
  dart?: readonly [number, number];
  /** Every other pose has the head cocked, the crown away from the line (rad). */
  cock?: number;
  /** Time between looks around, and the length of each, against the painted friends' (GLANCE). */
  pace: number;
  /** How slowly and how seldom she blinks, against PUPPET_BLINK. */
  blink: number;
  breathS: number;
  /** Her own sway: two slow waves that never quite repeat. */
  sway: number;
  swayS: readonly [number, number];
  /** The upper half follows the lower one this late. */
  lagS: number;
  /** How much of the bend the head takes back. */
  counter: number;
  /** Bend toward a point straight to the side; leaves room for the sway under `limit.bend`. */
  reach: number;
  /** She grows or sinks this much toward a point high above or far below. */
  rise: number;
  /** The sympathetic dip: the head's tilt, how long it is held (s), and how much of the look the neck
   *  keeps meanwhile (it sinks toward the middle, not further out). */
  tilt: number;
  /** How deep that dip is, where a gesture may take her deeper (`limit.dip` is the bound of both). */
  dip?: number;
  dipS: number;
  keep: number;
  /** Back to the plate before a painting takes over (ms): from close by, from the furthest pose. */
  restMs: readonly [number, number];
  /** The press on the way there: slight, the neck comes down by itself. */
  press: number;
  /** How long the mouth takes after the voice (s), where a jaw has weight. */
  jawS?: number;
}

export const MOVES: Partial<Record<CharacterId, Moves>> = {
  // Dudek: calm. A long neck that follows, a head that stays level.
  bill: {
    limit: { bend: 14 * DEG, head: 8 * DEG, stretch: 0.06, dip: 0.15, breath: 0.015, eye: 0.04, iris: 0.1 },
    spring: [0.8, 1.2], eyeS: 0.075, waitS: 0.06, pace: 1, blink: 1,
    breathS: 3.6, sway: 2.5 * DEG, swayS: [7.2, 11.3], lagS: 0.12, counter: 0.6, reach: 12.5 * DEG, rise: 0.03, tilt: 6 * DEG, dip: 0.08, dipS: 0.6, keep: 1, restMs: [140, 280], press: 0.015,
  },
  // Miłka: dreamy. Her big eyes go first and furthest (the painter moved them 15 % of their width);
  // a good moment later the upper body floats after them, with the heavy head and its frill.
  tiny: {
    limit: { bend: 9 * DEG, head: 6.5 * DEG, stretch: 0.06, dip: 0.115, breath: 0.012, eye: 0.12, iris: 0.1 },
    spring: [0.88, 1.08], eyeS: 0.07, waitS: 0.04, pace: 1, blink: 1,
    breathS: 3.4, sway: 1.1 * DEG, swayS: [6.3, 9.7], lagS: 0.08, counter: 0.55, reach: 7 * DEG, rise: 0.03, tilt: 5.5 * DEG, dipS: 1, keep: 0.3, restMs: [120, 230], press: 0.02,
  },
  // Rudzia: quick and curious, a bird. She does not follow, she darts: there at once, the head cocked
  // for a moment, then quite still until the line has gone on; only her eyes keep up with it.
  mazu: {
    limit: { bend: 10.5 * DEG, head: 9 * DEG, stretch: 0.05, dip: 0.155, breath: 0.009, eye: 0.07, iris: 0.1 },
    spring: [0.85, 2.4], eyeS: 0.05, waitS: 0.015, dart: [0.4, 0.5], cock: 5 * DEG, pace: 1.1, blink: 1,
    breathS: 2.8, sway: 0.3 * DEG, swayS: [6.1, 9.1], lagS: 0.03, counter: 0.8, reach: 9 * DEG, rise: 0.03, tilt: 5 * DEG, dipS: 0.8, keep: 0.3, restMs: [110, 210], press: 0.022,
  },
  // Czupur: bouncy, a little clumsy. The thin neck swings well past where it was going, once, and the
  // tall crest comes along late.
  rocky: {
    limit: { bend: 11 * DEG, head: 8.5 * DEG, stretch: 0.06, dip: 0.14, breath: 0.013, eye: 0.11, iris: 0.1 },
    spring: [0.25, 1.4], eyeS: 0.085, waitS: 0.06, pace: 1.1, blink: 1,
    breathS: 2.7, sway: 1.5 * DEG, swayS: [4.3, 7.1], lagS: 0.17, counter: 0.2, reach: 5.6 * DEG, rise: 0.03, tilt: 6.5 * DEG, dipS: 0.9, keep: 0, restMs: [130, 250], press: 0.022,
  },
  // Giganto: hardly anything (decisions 9 and 12). The eye goes first; long after it one slow turn of
  // the whole mass, a heavy breath, a slow blink. No stretch, dip or wide eye: those limits are
  // a pixel, so that nothing divides by zero.
  giganto: {
    limit: { bend: 3 * DEG, head: 3 * DEG, stretch: 0.002, dip: 0.002, breath: 0.012, eye: 0.11, iris: 0.005 },
    spring: [0.92, 0.42], eyeS: 0.14, waitS: 0.06, pace: 2, blink: 1.7,
    breathS: 5.6, sway: 0.35 * DEG, swayS: [11.7, 17.9], lagS: 0.2, counter: 0.1, reach: 2.6 * DEG, rise: 0, tilt: 0, dipS: 0.6, keep: 1, restMs: [200, 340], press: 0.02, jawS: 0.09,
  },
};

/** The friends drawn as a bending picture: all of them. */
export const PUPPETS: ReadonlySet<CharacterId> = new Set(Object.keys(MOVES) as CharacterId[]);

// The puppet's layers load in place of the painted idle frames, under the same key, so
// loading and releasing stay as they are (characterTextures.ts) and nothing is held twice.
/** Friends whose sheet has an arm of its own (arm.ts). */
const ARMED: readonly CharacterId[] = ['rocky', 'tiny', 'mazu', 'bill'];
for (const id of PUPPETS) ASSETS.characters[id].atlases.idle = `assets/characters/${id}/${ARMED.includes(id) ? 'arm/arm' : 'puppet/puppet'}.json`;
// Who greets on the bending picture shows no painted wave: of those sheets only the half-open mouth is
// needed, and on the quest card the plate the picture is drawn over (tools/art/still.py).
for (const id of [...ARMED, 'giganto'] as const) {
  const { atlases } = ASSETS.characters[id];
  atlases.wave = `assets/characters/${id}/still/mouth.json`;
  atlases.stage = `assets/characters/${id}/still/stage.json`;
  delete atlases.stageExtra;
}

// ---------------------------------------------------------------------------
// The pose, and where it puts each point of the plate

interface Eye {
  width: number;
  iris: [number, number];
  /** The white ends at the friend's outline there: the iris's own half width, and its room to the right. */
  edge?: [number, number];
}

/** `rig` block of puppet.json: px on the friend's source canvas. */
export interface Rig {
  canvas: [number, number];
  spine: { x: number; chest: number; chin: number };
  /** One eye (`l`) for a friend seen from the side. */
  eyes: { l: Eye; r?: Eye };
  /** An arm that is a piece of its own (arm.ts); the plate has none there. */
  arm?: ArmRig;
  /** The other arm, which goes up only with the first: a cheer (reactions.ts). */
  other?: ArmRig;
  /** Points of the line where her two palms touch, as painted (`Piece.lay`). */
  meet?: Array<[number, number]>;
  /** A neck soft enough for a bow (`Nape`). */
  nape?: Nape;
  /**
   * The open mouth: the upper lip (y at even steps from `x[0]` to `x[1]`), and how far down the jaw reaches.
   * `ajar`: the least it opens (share of its height); the jaw is then where the closed one ends.
   * `inner`: the lower lip. With it nothing is ever squeezed: shut, the middle of the mouth is covered (`laughRows`).
   * Such a mouth can laugh, and `speaks` is the share of that which is a mouth open in speech: so far the chin she
   * stands with comes down, and only beyond it does the laughing jaw fade in over it (`jaw-0`.. on the sheet).
   */
  mouth?: { x: [number, number]; lip: number[]; bottom: number; ajar?: number; inner?: number[]; speaks?: number };
  /** Instead of such a mouth: a jaw of his own, which turns about `at`; between the two `back` (x) it goes along more and more. The upper teeth (`fangs`) lie over it. */
  jaw?: { at: [number, number]; back: [number, number] };
}

/**
 * A great head that hangs forward cannot bow with the spine: a level cut through it meets the jaw and the
 * shoulder at once. So it turns as one piece about `at`, and only a band across the neck gives way: at each
 * [x, top, bottom] everything above `top` belongs to the head, everything below `bottom` to the body.
 */
export interface Nape {
  at: [number, number];
  band: ReadonlyArray<readonly [x: number, top: number, bottom: number]>;
}

/** Everything that moves; all zero is the painted plate. Angles in radians, + leans right. */
export interface Pose {
  /** What the lower and the upper half of the spine add to its bend. */
  low: number;
  high: number;
  /** The head's own angle on screen. */
  head: number;
  /** Length of the bending part (fraction): + stretches, − dips. */
  stretch: number;
  /** Rise of everything above the base (fraction of its height). */
  breath: number;
  /** Irises: offset (fractions of the eye's width) and growth. */
  eyeX: number;
  eyeY: number;
  iris: number;
  /** The head goes down about the nape (rad), for a friend who has one. */
  bow: number;
}

export const REST: Readonly<Pose> = { low: 0, high: 0, head: 0, stretch: 0, breath: 0, eyeX: 0, eyeY: 0, iris: 0, bow: 0 };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
/** Smootherstep: no kink in curvature where a bend starts or ends. */
const smooth = (u: number): number => {
  const t = clamp(u, 0, 1);
  return t * t * t * (t * (6 * t - 15) + 10);
};

/** Holds `v` within ±`max` by easing toward it, so nothing stops dead at a limit. */
const soft = (v: number, max: number): number => v / (1 + (v / max) ** 4) ** 0.25;
/** Free up to `from` of its limit, then easing toward it: a spring that swings past is caught softly. */
const knee = (v: number, max: number, from: number): number => {
  const over = Math.abs(v) / max - from;
  return over <= 0 ? v : Math.sign(v) * max * (1 - (1 - from) * Math.exp(-over / (1 - from)));
};
/** A smooth hill along the neck: 0 at both ends, 1 at its top, which lies at a / (a + b). */
const hill = (s: number, a: number, b: number): number => (s ** a * (1 - s) ** b) / ((a / (a + b)) ** a * (b / (a + b)) ** b);

/**
 * Neck angle at `s` (0 chest … 1 chin). The head's turn builds up over the whole neck, never in a
 * hinge under the jaw, and the neck's own bend is one low hill on top of it: one clean curve a side.
 */
const angleAt = (p: Pose, s: number): number => p.head * smooth(s) + 0.5 * (p.low * hill(s, 1.3, 1.7) + p.high * hill(s, 1.7, 1.3));
/** Local stretch at `s`: spread along the neck, none at the chest and the chin; averages to `stretch`. */
const stretchAt = (p: Pose, s: number): number => (p.stretch * smooth(s / 0.3) * smooth((1 - s) / 0.3)) / 0.7;

/** A level line of the plate after the bend: its point on the spine, its direction and its width. */
interface Section {
  x: number;
  y: number;
  cos: number;
  sin: number;
  width: number;
}

const STEPS = 24;
/**
 * The spine of the pose drawn last: where it is at each step, and its pace there. Hundreds of points a frame stand on it
 * (arms, eyes, lids, mouth), so it is walked once a pose, not once a point.
 */
const walked = { spine: null as Rig['spine'] | null, head: 0, low: 0, high: 0, stretch: 0, x: new Float64Array(STEPS + 1), y: new Float64Array(STEPS + 1), dx: new Float64Array(STEPS + 1), dy: new Float64Array(STEPS + 1) };
function walk({ spine }: Rig, p: Pose): typeof walked {
  const w = walked;
  if (w.spine === spine && w.head === p.head && w.low === p.low && w.high === p.high && w.stretch === p.stretch) return w;
  Object.assign(w, { spine, head: p.head, low: p.low, high: p.high, stretch: p.stretch });
  const pace = (s: number): [number, number] => {
    const a = angleAt(p, s);
    const d = ((spine.chest - spine.chin) * (1 + stretchAt(p, s))) / STEPS;
    return [Math.sin(a) * d, -Math.cos(a) * d];
  };
  let [x, y] = [spine.x, spine.chest];
  let [dx, dy] = pace(0);
  for (let i = 0; i <= STEPS; i++) {
    [w.x[i], w.y[i], w.dx[i], w.dy[i]] = [x, y, dx, dy];
    if (i === STEPS) break;
    // Simpson's rule.
    const [mx, my] = pace((i + 0.5) / STEPS);
    const [nx, ny] = pace((i + 1) / STEPS);
    x += (dx + 4 * mx + nx) / 6;
    y += (dy + 4 * my + ny) / 6;
    [dx, dy] = [nx, ny];
  }
  return w;
}

export function sectionAt(rig: Rig, p: Pose, y: number): Section {
  const { x, chest, chin } = rig.spine;
  const lift = p.breath * (rig.canvas[1] - Math.max(y, chin));
  if (y >= chest) return { x, y: y - lift, cos: 1, sin: 0, width: 1 };
  const s = Math.min(1, (chest - y) / (chest - chin));
  // Between two steps: the curve that has their places and their paces.
  const w = walk(rig, p);
  const i = Math.min(STEPS - 1, Math.floor(s * STEPS));
  const t = s * STEPS - i;
  const on = (at: Float64Array, pace: Float64Array): number => {
    const [from, to, a, b] = [at[i], at[i + 1], pace[i], pace[i + 1]] as [number, number, number, number];
    return from + t * (a + t * (3 * (to - from) - 2 * a - b + t * (2 * (from - to) + a + b)));
  };
  const [sx, sy] = [on(w.x, w.dx), on(w.y, w.dy)];
  const a = y < chin ? p.head : angleAt(p, s);
  const above = Math.max(0, chin - y);
  return {
    x: sx + Math.sin(a) * above,
    y: sy - Math.cos(a) * above - lift,
    cos: Math.cos(a),
    sin: Math.sin(a),
    // A longer neck is a little slimmer, a shorter one fuller.
    width: y < chin ? 1 : 1 - 0.45 * stretchAt(p, s),
  };
}

/** How much of the head's bow a point takes along: 1 the head, 0 the body. */
export function bowAt({ band }: Nape, x: number, y: number): number {
  let i = 0;
  while (i + 2 < band.length && x > (band[i + 1] as Nape['band'][number])[0]) i++;
  const [a, b] = [band[i], band[i + 1]] as [Nape['band'][number], Nape['band'][number]];
  const t = smooth((x - a[0]) / (b[0] - a[0]));
  const top = a[1] + (b[1] - a[1]) * t;
  const bottom = a[2] + (b[2] - a[2]) * t;
  return smooth((bottom - y) / (bottom - top));
}

/** Write a bent point directly into a vertex buffer (zero object allocation on the hot path). */
function bendInto(rig: Rig, p: Pose, x: number, y: number, v: number[], i: number, kx: number, ky: number, ox: number, oy: number): void {
  if (p.bow && rig.nape) {
    const [nx, ny] = rig.nape.at;
    const a = p.bow * bowAt(rig.nape, x, y);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const rx = x - nx;
    const ry = y - ny;
    x = nx + rx * cos - ry * sin;
    y = ny + rx * sin + ry * cos;
  }
  const c = sectionAt(rig, p, y);
  const d = (x - rig.spine.x) * c.width;
  v[i] = (c.x + d * c.cos) * kx - ox;
  v[i + 1] = (c.y + d * c.sin) * ky - oy;
}

/** Where a pose puts a point of the plate (canvas px). */
export function bendPoint(rig: Rig, p: Pose, x: number, y: number): Point {
  if (p.bow && rig.nape) {
    const [nx, ny] = rig.nape.at;
    const a = p.bow * bowAt(rig.nape, x, y);
    [x, y] = [nx + (x - nx) * Math.cos(a) - (y - ny) * Math.sin(a), ny + (x - nx) * Math.sin(a) + (y - ny) * Math.cos(a)];
  }
  const c = sectionAt(rig, p, y);
  const d = (x - rig.spine.x) * c.width;
  return { x: c.x + d * c.cos, y: c.y + d * c.sin };
}

// ---------------------------------------------------------------------------
// Motion

/** Where the friend looks: bend (rad) and rise (fraction) of the neck, the irises (fractions of the eye's width). */
export interface Look {
  bend: number;
  rise: number;
  eyeX: number;
  eyeY: number;
}

/** Where a gesture puts the body (gestures.ts), in place of a look around: a look, and what a look alone cannot say. */
export interface Act extends Look {
  /** Length of the neck (fraction, within `limit`), instead of the look's own `rise`. */
  stretch?: number;
  /** Eyes wide open, 0..1. */
  wide?: number;
  /** The irises go this far up, higher than after any line (share of the eye's width): up at a gift. */
  sky?: number;
  /** The head tips to a side by itself (rad), whatever the neck does. */
  tilt?: number;
  /** The head goes down about the nape (rad). */
  bow?: number;
  /** One breath of his own: 1 the lungs full, 0 empty. Absent: breathing as always. */
  air?: number;
}

/** One step of a gesture's chart: the actor's own step (actorTiming.ts), and where the body goes from here on. */
export interface Beat extends Step {
  /** Absent: as before; null: let go. */
  act?: Act | null;
  /** The whole body dips once within this step (fraction of its height); below zero: it hops. */
  bob?: number;
  /** The arm, for a friend who has one of her own, and the other one: the same rule. */
  arm?: ArmAim | null;
  other?: ArmAim | null;
  /** The mouth from here on: 0 closed, 1 open as in speech, up to 2 laughing (for who has such a mouth). */
  mouth?: number;
  /** He breathes out through the nose: what grows in front of him stirs this much (1: his greeting). */
  puff?: number;
  /** Her closed eyes laugh, for a friend who has such lids. */
  laugh?: boolean;
}

/** A bow: as slow as the head is heavy (damping, Hz), and no further than this (rad). A breath of his own is this much deeper. */
const BOW = { spring: [0.94, 0.62], max: 9 * DEG, air: 2 } as const;

/** An arm that is up, or an open mouth, needs this long back to the plate (ms). */
const ARM_REST_MS = 200;

/** The same for every friend. */
const MOTION = {
  /** Ambient life returns this slowly after a painted reaction. */
  wakeS: 0.9,
} as const;

/** The blink on the puppet: 120 ms, every 3–6 s. */
export const PUPPET_BLINK = { half: 33, closed: 50, opening: 37, min: 3000, max: 6000 } as const;

/**
 * The press before a painted reaction (instead of actorTiming's `anticipation`), for a body already
 * in motion: it starts and lets go from a standstill, deepest when the painting takes over.
 */
export function press(t: number, holdMs: number, depth: number): number {
  const down = Math.max(110, holdMs);
  return -depth * (t < down ? smooth(t / down) : 1 - smooth((t - down) / 160));
}

/** Any two blinks stay at least this far apart (ms), from the eyes open to the next lid. */
export const BLINK_GAP = 600;

/**
 * One blink into a painted reaction, never two: a blink under way (or sleep) stays shut until the
 * painting opens the eyes; soon after one (`since` the lids were last seen, ms) the eyes stay open.
 */
export function oneBlink(lead: readonly Step[], lid: Eyes | null, since: number): Step[] {
  const shut = lid === 'idle-03' || lid === 'idle-04';
  if (!shut && since >= BLINK_GAP) return [...lead];
  return lead.map((s) => ({ frame: PLATE, ms: s.ms, eyes: shut ? 'idle-04' : undefined }));
}

/** Shut eyes open in one move: the half-lid is only passed (ms, a frame). Any longer, and right after a laugh she looks sleepy. */
export const LIDS_PASS = 17;
/** Lids wait shut at most this long for a move that shuts them itself (ms): longer looks drowsy. */
const LIDS_WAIT = 320;

/**
 * The same for a move on the bending picture that soon shuts the eyes: lids that are down stay shut until then, unless
 * it is long. Else they open, and stay open until `BLINK_GAP` is over: a blink is left out, a laugh only comes later.
 */
export function oneBlinkFirst(beats: Beat[], lid: Eyes | null, since: number): Beat[] {
  const from = beats.findIndex((s) => s.eyes);
  const before = from < 0 ? Infinity : stepStart(beats, from);
  if (lid && before <= LIDS_WAIT) return beats.map((s, i) => (i < from ? { ...s, eyes: 'idle-04' } : s));
  const [first, ...more] = beats;
  if (lid === 'idle-04' && first && first.ms > LIDS_PASS) return [{ ...first, ms: LIDS_PASS, eyes: 'idle-05' }, { frame: first.frame, ms: first.ms - LIDS_PASS }, ...oneBlinkFirst(more, null, first.ms)];
  if (before + (lid ? 0 : since) >= BLINK_GAP) return beats;
  const end = beats.findIndex((s, i) => i > from && !s.eyes);
  const to = end < 0 ? beats.length : end;
  const late = beats.findIndex((s, i) => i > from && i < to && s.laugh && stepStart(beats, i) + (lid ? 0 : since) >= BLINK_GAP);
  return beats.flatMap((s, i) => {
    if (i < from || i >= (late < 0 ? to : late)) return i === late && s.ms > 100 ? [{ frame: s.frame, ms: 50, eyes: 'idle-03' as const }, { ...s, ms: s.ms - 50 }] : [s];
    return [{ ...s, eyes: undefined, laugh: undefined }];
  });
}

const KEYS = Object.keys(REST) as Array<keyof Pose>;

/** The puppet's movement: give it what he looks at, step it, read `pose`. */
export class Motor {
  readonly pose: Pose = { ...REST };
  readonly moves: Moves;
  private readonly spring: (s: Spring, to: number, dt: number) => void;
  /** How much of a limit to aim for: the rest is room for the spring to swing past (`knee`). */
  private readonly full: number;
  /** Looking somewhere (the child's line), or null: idle. */
  look: Look | null = null;
  /** The treasure is close: the neck stretches, the eyes widen. */
  eager = false;
  /** Asleep: the head hangs a little and nothing follows the line. */
  asleep = false;
  /** A gesture is being played. The child's line and sleep come first. */
  act: Act | null = null;
  /** The arms, where they are pieces of their own. */
  readonly arm: ArmMotor | null;
  readonly other: ArmMotor | null;
  /** The mouth: how far it is to open, and how far it is. */
  gape = 0;
  mouth = 0;
  private t: number;
  private life = 0;
  private quiet = 0;
  private aim = 0;
  private bend: Spring = { x: 0, v: 0 };
  private late = 0;
  private stretch: Spring = { x: 0, v: 0 };
  private lean = 0;
  private tilt: Spring = { x: 0, v: 0 };
  private iris: Spring = { x: 0, v: 0 };
  private bow: Spring = { x: 0, v: 0 };
  /** His own breath: how full, and how much of it there is instead of the quiet one. */
  private air = { x: 0, on: 0 };
  private eye = { x1: 0, x2: 0, y1: 0, y2: 0, up1: 0, up2: 0 };
  /** Where the body looks: with `dart`, not always where the line is by now. */
  private held: Look | null = null;
  private heldFor = 0;
  private cocked = false;
  private dipFor = 0;
  private glanceFor = 0;
  private glanceTo: Look = { bend: 0, rise: 0, eyeX: 0, eyeY: 0 };
  private before: Pose = { ...REST };
  private lastDt = 1 / 60;
  /** On the way to the plate, or on it (then `t` ≥ `T`). */
  private rest: Homing<Pose> | null = null;
  /** It waits there for a painting. */
  private lingers = true;
  /** Reduced motion: one pose, and still. */
  private still: Partial<Pose> = {};

  constructor(id: CharacterId, phase = 0, arm?: ArmTemper, other?: ArmTemper) {
    this.moves = MOVES[id] as Moves;
    this.arm = arm ? new ArmMotor(arm) : null;
    this.other = other ? new ArmMotor(other) : null;
    const [zeta, hz] = this.moves.spring;
    this.spring = (s, to, dt) => stepSpring(s, to, dt, zeta, hz);
    this.full = Math.min(0.98, 0.995 / (1 + Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta))));
    this.t = phase;
  }

  /** The neck gives way and the head tilts, once: a wrong turn, a fresh start. */
  dip(): void {
    this.dipFor = this.moves.dipS;
  }

  /** A look around: at `to`, or somewhere to the `side` (1 right, -1 left). */
  glance(side: number, holdS: number, to?: Look): void {
    const { reach, limit } = this.moves;
    this.glanceTo = to ?? { bend: side * reach * (0.32 + Math.random() * 0.18), rise: 0, eyeX: side * limit.eye, eyeY: (Math.random() - 0.7) * 0.75 * limit.eye };
    this.glanceFor = holdS;
  }

  get glancing(): boolean {
    return this.glanceFor > 0;
  }

  /** How long the way back to the plate takes from here (ms). */
  restMs(): number {
    const arm = this.arm?.resting === false || this.other?.resting === false || this.mouth > 0 ? ARM_REST_MS : 0;
    if (this.rest) return Math.max(arm, (this.rest.T - this.rest.t) * 1000);
    const p = this.pose;
    const { limit, restMs } = this.moves;
    const far = Math.max(Math.abs(p.low + p.high) / limit.bend, Math.abs(p.stretch) / (this.moves.dip ?? limit.dip), Math.abs(p.head) / limit.head, Math.abs(p.bow) / BOW.max, p.breath / (limit.breath * 2));
    return Math.max(arm, restMs[0] + (restMs[1] - restMs[0]) * Math.min(1, far));
  }

  /** Ease back to the plate within `ms` and wait there for the painting. */
  toRest(ms: number): void {
    this.arm?.toRest(ms);
    this.other?.toRest(ms);
    this.gape = 0;
    if (this.rest) return;
    const speed = { ...REST } as Pose;
    for (const k of KEYS) speed[k] = (this.pose[k] - this.before[k]) / this.lastDt;
    this.rest = new Homing(this.pose, speed, REST, ms);
  }

  /** No painting comes: live on as soon as it is on the plate. */
  stay(): void {
    this.lingers = false;
  }

  /** At once, without moving: these arms, mouth and bow on the plate; whatever she was doing is over. */
  hold(arm: ArmAim | null, mouth: number, bow = 0, other: ArmAim | null = null, pose: Partial<Pose> = {}): void {
    this.act = null;
    this.arm?.snap(arm);
    this.other?.snap(other);
    this.gape = this.mouth = mouth;
    this.still = { ...pose, bow };
    Object.assign(this.pose, this.still);
  }

  /** From the plate, back to life: every movement starts from zero. */
  wake(): void {
    this.rest = null;
    this.lingers = true;
    this.life = this.quiet = this.aim = this.late = this.lean = this.dipFor = this.glanceFor = this.heldFor = 0;
    this.held = null;
    this.cocked = false;
    for (const s of [this.bend, this.stretch, this.tilt, this.iris, this.bow]) s.x = s.v = 0;
    this.air = { x: 0, on: 0 };
    this.eye = { x1: 0, x2: 0, y1: 0, y2: 0, up1: 0, up2: 0 };
    Object.assign(this.pose, REST, this.still);
    Object.assign(this.before, REST);
  }

  step(dt: number): Pose {
    const p = this.pose;
    if (dt <= 0) return p;
    this.t += dt;
    Object.assign(this.before, p);
    this.lastDt = dt;
    this.arm?.step(dt);
    this.other?.step(dt);
    this.mouth = lag(this.mouth, this.gape, dt, this.moves.jawS ?? 0.035);
    if (this.gape === 0 && this.mouth < 0.02) this.mouth = 0;
    const r = this.rest;
    if (r) {
      r.step(dt, p);
      // The painting never came (the reaction was dropped): live on.
      if (r.t > r.T + (this.lingers ? 0.2 : 0)) this.wake();
      return p;
    }

    const m = this.moves;
    const { limit } = m;
    const act = this.look || this.asleep ? null : this.act;
    const look = this.asleep ? null : (this.look ?? act ?? (this.glancing ? this.glanceTo : null));
    const dipping = this.dipFor > 0;
    this.dipFor = Math.max(0, this.dipFor - dt);
    this.glanceFor = Math.max(0, this.glanceFor - dt);
    const eager = this.eager && !!this.look && !dipping && !this.asleep;

    // Where the body goes: along with the line, or in darts.
    this.heldFor += dt;
    const was = this.held;
    if (!look) {
      this.held = null;
      this.cocked = false;
    } else if (!m.dart || !was || act) {
      this.held = look;
      this.cocked = !!m.cock;
    } else if (this.heldFor > m.dart[1] && Math.max(Math.abs(look.bend - was.bend) / m.reach, Math.abs(look.rise - was.rise) / m.rise) > m.dart[0]) {
      this.held = look;
      this.cocked = !this.cocked;
    }
    if (this.held !== was) this.heldFor = 0;
    if (dipping) this.cocked = false;
    const to = this.held;

    // The neck: a spring toward the look, its upper half a little later.
    this.aim = lag(this.aim, to ? clamp(to.bend, -m.reach, m.reach) * (dipping ? m.keep : 1) : 0, dt, m.waitS);
    this.spring(this.bend, this.aim, dt);
    this.late = lag(this.late, this.bend.x, dt, m.lagS);
    this.spring(this.stretch, dipping ? -(m.dip ?? limit.dip) * this.full : this.asleep ? -(m.dip ?? limit.dip) * 0.5 : eager ? limit.stretch * this.full : act?.stretch !== undefined ? clamp(act.stretch, -limit.dip * this.full, limit.stretch * this.full) : clamp(to?.rise ?? 0, -m.rise, m.rise), dt);
    const tilt = dipping ? m.tilt : this.asleep ? m.tilt * 0.6 : act?.tilt !== undefined ? clamp(act.tilt, -limit.head, limit.head) : this.cocked ? -Math.sign(to?.bend || 1) * (m.cock ?? 0) : 0;
    // From cocked one way to the other is far: a quick head sets off softly.
    this.lean = m.cock ? lag(this.lean, tilt, dt, 0.03) : tilt;
    this.spring(this.tilt, this.lean, dt);
    this.spring(this.iris, (eager ? 1 : (act?.wide ?? 0)) * limit.iris * this.full, dt);

    stepSpring(this.bow, clamp(act?.bow ?? 0, -BOW.max, BOW.max), dt, ...BOW.spring);
    this.air.x = lag(this.air.x, act?.air ?? 0, dt, 0.22);
    this.air.on = lag(this.air.on, act?.air === undefined ? 0 : 1, dt, 0.22);

    // Life of its own: breath and sway, the sway quieter while he watches.
    this.life = Math.min(1, this.life + dt / MOTION.wakeS);
    this.quiet = lag(this.quiet, look || dipping || this.asleep ? 1 : 0, dt, 0.5);
    const life = smooth(this.life);
    const wave = (t: number): number => 0.72 * Math.sin((2 * Math.PI * t) / m.swayS[0]) + 0.28 * Math.sin((2 * Math.PI * t) / m.swayS[1]);
    const sway = m.sway * life * (1 - 0.65 * this.quiet);

    const e = this.eye;
    e.x1 = lag(e.x1, look?.eyeX ?? 0, dt, m.eyeS);
    e.y1 = lag(e.y1, look?.eyeY ?? 0, dt, m.eyeS);
    e.x2 = lag(e.x2, e.x1, dt, m.eyeS);
    e.y2 = lag(e.y2, e.y1, dt, m.eyeS);
    e.up1 = lag(e.up1, act?.sky ?? 0, dt, m.eyeS);
    e.up2 = lag(e.up2, e.up1, dt, m.eyeS);

    const half = limit.bend / 2;
    p.low = knee((this.bend.x + sway * wave(this.t)) / 2, half, this.full);
    p.high = knee((this.late + sway * wave(this.t - m.lagS)) / 2, half, this.full);
    p.head = soft((p.low + p.high) * (1 - m.counter) + this.tilt.x, limit.head);
    p.stretch = knee(this.stretch.x, this.stretch.x > 0 ? limit.stretch : limit.dip, this.full);
    p.breath = limit.breath * (life * (0.5 - 0.5 * Math.cos((2 * Math.PI * this.t) / m.breathS)) * (1 - this.air.on) + BOW.air * this.air.x * this.air.on);
    p.bow = Math.abs(this.bow.x) < 1e-5 ? 0 : this.bow.x;
    p.eyeX = clamp(e.x2, -limit.eye, limit.eye);
    p.eyeY = clamp(e.y2, -limit.eye, limit.eye) - e.up2;
    p.iris = knee(Math.max(0, this.iris.x), limit.iris, this.full);
    return p;
  }
}

// ---------------------------------------------------------------------------
// What he watches

/** The child's line as the scene sees it (world px). */
export interface Watch {
  tip: Point;
  treasure: Point;
  /** In the last three cells of the way to the treasure. */
  close: boolean;
  /** The line has reached the end of a corridor that leads nowhere. */
  deadEnd: boolean;
}

/** The state of the line, or null when there is none to watch. */
export function watchTrail(engine: TrailEngine | null, layout: Layout | null, screen: string): Watch | null {
  const end = engine?.endpoint;
  if (!engine || !end || !layout || screen !== 'play') return null;
  const { maze, headNode } = engine;
  const head = nodePos(maze, headNode);
  const at = maze.metrics.solution.indexOf(headNode);
  const onlyBack = headNode !== maze.goal.cellId && nodeNeighbors(maze, headNode).every((n) => n === engine.previousNode);
  return {
    tip: toScreen(layout.transform, end),
    treasure: toScreen(layout.transform, maze.goal.center),
    close: at >= 0 && maze.metrics.solution.length - at <= 3,
    deadEnd: onlyBack && Math.hypot(end.x - head.x, end.y - head.y) < 0.4,
  };
}

/**
 * The look from a head at `from` to a point: in proportion to how far across the screen it is, so
 * he follows the line through the whole maze (all of it lies to one side of him), not only "over there".
 */
export function lookAt(m: Moves, from: Point, to: Point, screen: { w: number; h: number }): Look {
  const across = clamp((to.x - from.x) / (screen.w * 0.8), -1, 1);
  const down = clamp((to.y - from.y) / (screen.h * 0.8), -1, 1);
  return { bend: m.reach * across, rise: -m.rise * down, eyeX: m.limit.eye * across, eyeY: m.limit.eye * down };
}

// ---------------------------------------------------------------------------
// The mesh

const COLS = 8;
/** Rows: the rigid head and the still chest need few, the neck bends smoothly over many. */
const HEAD_ROWS = 2;
const NECK_ROWS = 30;
const CHEST_ROWS = 2;
/** Between the lip and the chin, where a mouth that laughs lowers the chin (px): over a tall row the nose would stretch with it. */
const LIP_ROW = 10;
/** A bow bends the picture across its width too, and across the head's lower edge. */
const BOW_COLS = 28;
const BOW_ROWS = 24;
/** A jaw of his own: its grid, and how far down it goes (rad; `Motor.mouth` 1). */
const JAW_COLS = 18;
const JAW_ROWS = 10;
const JAW_DOWN = 8 * DEG;
const LIDS: readonly Eyes[] = ['idle-03', 'idle-04', 'idle-05'];
/** The full-size layers are drawn down to this share of their pixels, then the half-size ones. */
const HALF_BELOW = 0.5;
/** He keeps watching this long after the line stops (ms), longer near the treasure. */
const WATCH_MS = 2600;
const WATCH_CLOSE_MS = 6000;
const DIP_EVERY_MS = 4000;

interface Quad {
  eye: Eye;
  /** A lid layer is folded to nothing unless it is the one on the eye. */
  lid: Eyes | 'laugh' | null;
  iris: boolean;
  /** Canvas px. */
  box: [number, number, number, number];
}

interface Layer {
  box: [number, number, number, number];
  uv: (x: number, y: number) => [number, number];
}

const span = (a: number, b: number, n: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / n);
const mouthX = (m: NonNullable<Rig['mouth']>, c: number): number => m.x[0] + ((m.x[1] - m.x[0]) * c) / (m.lip.length - 1);

/** A piece of the arm on the mesh: its cross-sections, or nothing. */
interface Strip {
  at: number;
  /** Its points, cross-section by cross-section. */
  n: number;
  points: () => Point[] | null;
  /** A piece with a half-size picture beside the full one: where each point is in either (`uv[Number(half)]`), which is on, and the length of the piece in its picture. */
  uv?: [number[], number[]];
  half?: boolean;
  span?: number;
}

/** Cross-sections: the upper arm bends at the shoulder, a hand at the wrist and the fingers. */
const UPPER_RIBS = 14;
const CORE_RIBS = 3;
const HAND_RIBS = 20;
/** Cells across an arm: with one, a bent piece's lines break at every triangle. */
const ARM_COLS = 8;
const SHADE_ROWS = 6;
/** The open mouth starts at this share of its height, about where the closed jaw ends (a beak has its own). */
const GAPE_MIN = 0.55;
const GAPE_ROWS = 4;
/** Every row of the mouth (y) in one column: `open` 0..1 (`Beat.mouth`), or absent: where it is in its picture. */
function mouthRows(m: NonNullable<Rig['mouth']>, c: number, open?: number): number[] {
  const lip = m.lip[c] as number;
  const least = m.ajar ?? GAPE_MIN;
  const k = open === undefined ? 1 : open && least + (1 - least) * Math.min(1, open);
  return Array.from({ length: GAPE_ROWS + 1 }, (_, r) => lip + (k * (m.bottom - lip) * r) / GAPE_ROWS);
}

/** The lines of both lips when they meet (px, from the top of `lip` to the bottom of `inner`), and each of them whole. */
const LIPS = 9;
const UPPER_LIP = 8;
const LOWER_LIP = 5;
/** What is between them is never pressed closer than this: a mouth not far open is dark inside, and the tongue comes up with more. */
const PRESSED = 1.6;
/** How much of the laugh the mouth is open, for `open` 0..2 (`Beat.mouth`). */
const laughShare = (m: NonNullable<Rig['mouth']>, open: number): number => {
  const speaks = m.speaks ?? 1;
  return open < 1 ? open * speaks : speaks + (1 - speaks) * Math.min(1, open - 1);
};
/** A mouth that laughs: the rows of what is between the lips and of the jaw under it (`at`), and where each is in the picture (`from`). */
export function laughRows(m: NonNullable<Rig['mouth']>, c: number, open: number): { at: number[]; from: number[] } {
  const lip = m.lip[c] as number;
  const inner = m.inner?.[c] as number;
  // Closed, all of it is folded away and the plate's own mouth shows.
  if (open === 0) return { at: LAUGH_ROWS.map(() => lip), from: LAUGH_ROWS.map(() => lip) };
  const lips = Math.min(LIPS, inner - lip);
  const tall = lips + laughShare(m, open) * (inner - lip - lips);
  const low = lip + tall;
  const part = Math.min(1, tall / (UPPER_LIP + LOWER_LIP));
  const under = lip + UPPER_LIP * part;
  const over = LOWER_LIP * part;
  const deep = Math.max(0, Math.min(inner - over - under, (low - over - under) * PRESSED));
  return { at: [lip, under, low - over, low - over, low, low, low + m.bottom - inner], from: [lip, under, under + deep, inner - over, inner, inner, m.bottom] };
}
/** Its rows, and those a strip of the picture starts from, the jaw first: upper lip, inside, lower lip lie over it. */
const LAUGH_ROWS = [0, 1, 2, 3, 4, 5, 6];
const LAUGH_STRIPS = [5, 0, 1, 3];
/** The rows from here on are the jaw's own picture. */
const JAW_ROW = 5;
/** The laughing jaw comes in over the chin between these two (`Beat.mouth`), by as many steps as the sheet has. */
const JAW_IN = [1, 1.5] as const;
/** The chin comes down whole as far as here (px under the lip); the throat gives way over so much below it. */
const CHIN = 50;
const THROAT = 90;

/** A named part of a sheet: where it lies there, and on the picture it was cut from (a Phaser frame is one). */
export type Part = Pick<Phaser.Textures.Frame, 'x' | 'y' | 'cutX' | 'cutY' | 'cutWidth' | 'cutHeight' | 'realWidth'>;
export interface Sheet {
  width: number;
  height: number;
  part(name: string): Part | null;
}

/** From the picture's px to where it is drawn: `x * kx - ox`. */
export interface Place {
  kx: number;
  ky: number;
  ox: number;
  oy: number;
}

/**
 * The bending picture itself: triangles on one sheet, laid where the pose puts them. Who draws them is not
 * its business: the game's mesh (`Puppet`), or the small picture beside the treasure board (figureView.ts).
 */
export class Figure {
  readonly motor: Motor;
  readonly rig: Rig;
  private readonly sheet: Sheet;
  /** x, y, u, v of every point, and the triangles, in pairs that share an edge (as Mesh2D wants them). */
  vertices: number[] = [];
  indices: number[] = [];
  private half: boolean | null = null;
  private rows: number[] = [];
  private cols: number[] = [];
  private quads: Quad[] = [];
  private strips: Strip[] = [];
  /** Where the mouth's vertices start (-1: none). */
  private mouthAt = -1;
  /** A mouth that laughs: its picture, and before it the jaw, fainter and fainter. */
  private jaws: Layer[] = [];
  /** A jaw of his own and the teeth over it: every point as painted, and how much of the jaw's turn it takes. */
  private hinged: Array<[x: number, y: number, turn: number]> = [];
  private hingedAt = 0;
  /** The lids on the eyes now; null: open. */
  lid: Eyes | null = null;
  /** While they are closed they laugh, if she has the lids for it. */
  laughs = false;
  private canLaugh = false;

  constructor(rig: Rig, motor: Motor, sheet: Sheet) {
    this.rig = rig;
    this.motor = motor;
    this.sheet = sheet;
  }

  /** Lay out the vertices, texture coordinates and triangles for the full or the half-size layers. */
  private build(half: boolean): void {
    this.half = half;
    const { sheet } = this;
    const own = half ? '@2' : '';
    const [cw] = this.rig.canvas;
    const { chest, chin } = this.rig.spine;
    const layer = (name: string, suffix = own): Layer => {
      const f = sheet.part(name + suffix) as Part;
      const k = f.realWidth / cw;
      return {
        box: [f.x / k, f.y / k, (f.x + f.cutWidth) / k, (f.y + f.cutHeight) / k],
        uv: (x, y) => [(f.cutX + x * k - f.x) / sheet.width, 1 - (f.cutY + y * k - f.y) / sheet.height],
      };
    };
    const vertices: number[] = [];
    /** Behind the body, and the body with all that lies on it. */
    const back: number[] = [];
    const front: number[] = [];
    const cell = (a: number, b: number, c: number, d: number, on = front): void => void on.push(a, b, c, 0, b, c, d, 0);

    const plate = layer('plate');
    const [x0, y0, x1, y1] = plate.box;
    const { nape } = this.rig;
    this.cols = [...span(x0, x1, nape ? BOW_COLS : COLS), x1];
    const lip = this.rig.mouth?.inner ? Math.min(chin, ...this.rig.mouth.lip) : chin;
    this.rows = [...span(y0, lip, nape ? BOW_ROWS : HEAD_ROWS), ...span(lip, chin, Math.ceil((chin - lip) / LIP_ROW)), ...span(chin, chest, NECK_ROWS), ...span(chest, y1, CHEST_ROWS), y1];
    for (const y of this.rows) for (const x of this.cols) vertices.push(0, 0, ...plate.uv(x, y));
    const n = this.cols.length;
    for (let r = 0; r + 1 < this.rows.length; r++) for (let c = 0; c + 1 < n; c++) cell(r * n + c, r * n + c + 1, (r + 1) * n + c, (r + 1) * n + c + 1);

    this.quads = [];
    const eyes = Object.entries(this.rig.eyes) as Array<[string, Eye]>;
    const quad = (name: string, eye: Eye, lid: Quad['lid'], iris: boolean): void => {
      const l = layer(name);
      const [a, b, c, d] = l.box;
      const i = vertices.length / 4;
      vertices.push(0, 0, ...l.uv(a, b), 0, 0, ...l.uv(c, b), 0, 0, ...l.uv(a, d), 0, 0, ...l.uv(c, d));
      cell(i, i + 1, i + 2, i + 3);
      this.quads.push({ eye, lid, iris, box: l.box });
    };
    for (const [side, eye] of eyes) quad(`iris-${side}`, eye, null, true);
    for (const [side, eye] of eyes) quad(`rim-${side}`, eye, null, false);
    for (const lid of LIDS) for (const [side, eye] of eyes) quad(`${lid}-${side}`, eye, lid, false);
    this.canLaugh = !!sheet.part('laugh-l');
    if (this.canLaugh) for (const [side, eye] of eyes) quad(`laugh-${side}`, eye, 'laugh', false);

    this.mouthAt = -1;
    const { mouth } = this.rig;
    if (mouth?.inner) {
      this.jaws = [];
      while (sheet.part(`jaw-${this.jaws.length}`)) this.jaws.push(layer(`jaw-${this.jaws.length}`));
      this.jaws.push(layer('mouth'));
      this.mouthAt = vertices.length;
      const first = vertices.length / 4;
      const w = mouth.lip.length;
      for (let i = 0; i < LAUGH_ROWS.length * w; i++) vertices.push(0, 0, 0, 0);
      for (const r of LAUGH_STRIPS) for (let c = 0; c + 1 < w; c++) cell(first + r * w + c, first + r * w + c + 1, first + (r + 1) * w + c, first + (r + 1) * w + c + 1);
    } else if (mouth) {
      const l = layer('mouth');
      this.mouthAt = vertices.length;
      const first = vertices.length / 4;
      const w = mouth.lip.length;
      const at = mouth.lip.map((_, c) => mouthRows(mouth, c));
      for (let r = 0; r <= GAPE_ROWS; r++) at.forEach((rows, c) => vertices.push(0, 0, ...l.uv(mouthX(mouth, c), rows[r] as number)));
      for (let r = 0; r < GAPE_ROWS; r++) for (let c = 0; c + 1 < w; c++) cell(first + r * w + c, first + r * w + c + 1, first + (r + 1) * w + c, first + (r + 1) * w + c + 1);
    }

    this.hinged = [];
    this.hingedAt = vertices.length;
    const { jaw } = this.rig;
    if (jaw) {
      const grid = (l: Layer, across: number, down: number, turn: (x: number) => number): void => {
        const [a, b, c, d] = l.box;
        const first = vertices.length / 4;
        const w = across + 1;
        for (const y of span(b, d, down).concat(d)) {
          for (const x of span(a, c, across).concat(c)) {
            vertices.push(0, 0, ...l.uv(x, y));
            this.hinged.push([x, y, turn(x)]);
          }
        }
        for (let r = 0; r < down; r++) for (let k = 0; k < across; k++) cell(first + r * w + k, first + r * w + k + 1, first + (r + 1) * w + k, first + (r + 1) * w + k + 1);
      };
      grid(layer('jaw'), JAW_COLS, JAW_ROWS, (x) => smooth((x - jaw.back[0]) / (jaw.back[1] - jaw.back[0])));
      grid(layer('fangs'), JAW_COLS, JAW_ROWS, () => 0);
    }

    this.strips = [];
    const { motor } = this;
    if (this.rig.arm && motor.arm) this.buildArm('arm', this.rig.arm, motor.arm, layer, vertices, (behind) => (a, b, c, d) => cell(a, b, c, d, behind ? back : front));
    if (this.rig.other && motor.other) this.buildArm('other', this.rig.other, motor.other, layer, vertices, (behind) => (a, b, c, d) => cell(a, b, c, d, behind ? back : front));

    this.vertices = vertices;
    this.indices = [...back, ...front];
  }

  /** An arm: a hand that goes behind the head and an arm that comes from behind the body go behind it, the rest over everything. */
  private buildArm(own: 'arm' | 'other', rig: ArmRig, arm: ArmMotor, layer: (name: string, suffix?: string) => Layer, vertices: number[], cells: (behind: boolean) => (a: number, b: number, c: number, d: number) => void): void {
    const half = this.half as boolean;
    const strip = (name: string, piece: Piece, n: number, lo: number, hi: number, behind: boolean, ribs: () => Rib[] | null): void => {
      const first = vertices.length / 4;
      const w = ARM_COLS + 1;
      const cell = cells(behind);
      const sides = span(-piece.half[0], piece.half[1], ARM_COLS).concat(piece.half[1]);
      const flat = inPicture(piece, n)
        .slice(lo, hi + 1)
        .flatMap((r) => sides.map((side) => across(r, side)));
      const uv = (suffix: string): number[] => flat.flatMap(((l) => (q: Point) => l.uv(q.x, q.y))(layer(`${own}-${name}`, suffix)));
      const small = uv('@2');
      const uvs: [number[], number[]] = [half ? small : uv(''), small];
      // Cache posed strip points across frames while the arm pose is unchanged (zero allocations at rest).
      let lHand: Hand | null = null;
      let lBehind = false;
      let lUp = NaN;
      let lUpper = NaN;
      let lFore = NaN;
      let lLower = NaN;
      let lHandA = NaN;
      let lFingers = NaN;
      let cached: Point[] | null = null;
      this.strips.push({
        at: vertices.length,
        n: flat.length,
        points: () => {
          const ap = arm.pose;
          const h = arm.hand;
          const b = arm.behind;
          if (h === lHand && b === lBehind && ap.up === lUp && ap.upper === lUpper && ap.fore === lFore && ap.lower === lLower && ap.hand === lHandA && ap.fingers === lFingers) return cached;
          lHand = h;
          lBehind = b;
          lUp = ap.up;
          lUpper = ap.upper;
          lFore = ap.fore;
          lLower = ap.lower;
          lHandA = ap.hand;
          lFingers = ap.fingers;
          const laid = ribs();
          cached = laid ? laid.slice(lo, hi + 1).flatMap((r) => sides.map((side) => across(r, side))) : null;
          return cached;
        },
        uv: uvs,
        half,
        span: ((pieceLength(piece) + piece.out[0] + piece.out[1]) * (hi - lo)) / n,
      });
      for (let i = 0; i < flat.length; i++) vertices.push(0, 0, uvs[0][i * 2] as number, uvs[0][i * 2 + 1] as number);
      for (let i = 0; i < hi - lo; i++) for (let c = 0; c < ARM_COLS; c++) cell(first + i * w + c, first + i * w + c + 1, first + (i + 1) * w + c, first + (i + 1) * w + c + 1);
    };
    const hands = Object.entries(rig.hands) as Array<[Hand, Piece]>;
    const split = (p: Piece): number => Math.round(((p.behind ?? 0) + p.out[0]) / ((pieceLength(p) + p.out[0] + p.out[1]) / HAND_RIBS));
    const on = (name: Hand, behind: boolean) => (): Rib[] | null => (arm.hand === name && (arm.behind && name !== 'rest') === behind ? layHand(rig, name, arm.pose, HAND_RIBS) : null);
    const always = (name: Hand) => (): Rib[] | null => (arm.hand === name ? layHand(rig, name, arm.pose, HAND_RIBS) : null);
    for (const [name, p] of hands) if (p.behind) strip(name, p, HAND_RIBS, split(p), HAND_RIBS, true, on(name, true));
    const upper = (): void => strip('upper', rig.upper, UPPER_RIBS, 0, UPPER_RIBS, !!rig.under, () => layUpper(rig, rig.upper, arm.pose, UPPER_RIBS));
    if (rig.under) upper();
    if (rig.shade) {
      const [a, b, c, d] = rig.shade;
      const l = layer(`${own}-shade`);
      const first = vertices.length / 4;
      const { from, to } = rig.hands.rest;
      const mid = { x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2 };
      const at = Array.from({ length: SHADE_ROWS + 1 }, (_, i) => b + ((d - b) * i) / SHADE_ROWS).flatMap((y) => [{ x: a, y }, { x: c, y }]);
      let lastK = -1;
      let cachedShade: Point[] | null = null;
      this.strips.push({
        at: vertices.length,
        n: at.length,
        points: () => {
          const k = shadeOf(arm.pose);
          if (k === lastK) return cachedShade;
          lastK = k;
          cachedShade = k > 0 ? at.map((q) => ({ x: mid.x + (q.x - mid.x) * k, y: mid.y + (q.y - mid.y) * k })) : null;
          return cachedShade;
        },
      });
      for (const q of at) vertices.push(0, 0, ...l.uv(q.x, q.y));
      for (let i = 0; i < SHADE_ROWS; i++) cells(false)(first + i * 2, first + i * 2 + 1, first + i * 2 + 2, first + i * 2 + 3);
    }
    if (!rig.under) upper();
    for (const [name, p] of hands) {
      if (p.behind) strip(name, p, HAND_RIBS, split(p), HAND_RIBS, false, on(name, false));
      strip(name, p, HAND_RIBS, 0, p.behind ? split(p) : HAND_RIBS, false, always(name));
    }
    // At rest the elbow is the painted one.
    const { core } = rig;
    if (core) strip('core', core, CORE_RIBS, 0, CORE_RIBS, false, () => (arm.raised ? layUpper(rig, core, arm.pose, CORE_RIBS) : null));
  }

  /** With a mouth that laughs, the chin of the plate comes down with the lower lip as far as speech goes: how far, at any point of it. */
  private chinDrop(): ((x: number, y: number) => number) | null {
    const { mouth: m } = this.rig;
    const open = this.motor.mouth;
    if (!m?.inner || !open) return null;
    const { lip, inner, x: [x0, x1] } = m;
    const k = laughShare(m, Math.min(1, open));
    const most = Math.max(...inner.map((y, c) => y - (lip[c] as number))) - LIPS;
    return (x, y) => {
      const s = ((x - x0) / (x1 - x0)) * (lip.length - 1);
      if (s <= 0 || s >= lip.length - 1) return 0;
      const c = Math.floor(s);
      const between = (of: number[]): number => (of[c] as number) + ((of[c + 1] as number) - (of[c] as number)) * (s - c);
      const top = between(lip);
      if (y <= top + LIPS / 2) return 0;
      const f = Math.max(0, Math.min(1, 1 - (y - top - CHIN) / THROAT));
      // Under the lip as the lip goes; the chin itself comes down broad and round.
      const round = Math.min(1, (y - top) / CHIN);
      const goes = Math.max(0, between(inner) - top - LIPS) * (1 - round) + most * Math.sin((Math.PI * s) / (lip.length - 1)) * round;
      return k * goes * f * f * (3 - 2 * f);
    };
  }

  /** Every point where the pose puts it. `rest`: how tall she stands on the screen (device px). True: the triangles are new. */
  lay({ kx, ky, ox, oy }: Place, rest: number): boolean {
    const p = this.motor.pose;
    const [, ch] = this.rig.canvas;
    const half = rest < ch * HALF_BELOW;
    const fresh = half !== this.half;
    if (fresh) this.build(half);
    const v = this.vertices;
    const spine = this.rig.spine.x;
    const drop = this.chinDrop();
    let i = 0;
    for (const y of this.rows) {
      const c = sectionAt(this.rig, p, y);
      for (const x of this.cols) {
        const down = drop?.(x, y) ?? 0;
        if (p.bow || down) {
          bendInto(this.rig, p, x, y + down, v, i, kx, ky, ox, oy);
          i += 4;
          continue;
        }
        const d = (x - spine) * c.width;
        v[i] = (c.x + d * c.cos) * kx - ox;
        v[i + 1] = (c.y + d * c.sin) * ky - oy;
        i += 4;
      }
    }
    const put = (x: number, y: number): void => {
      bendInto(this.rig, p, x, y, v, i, kx, ky, ox, oy);
      i += 4;
    };
    const lid = this.lid === 'idle-04' && this.laughs && this.canLaugh ? 'laugh' : this.lid;
    const eyeW = this.rig.eyes.l.width;
    const putQuadCorner = (q: Quad, x: number, y: number, folded: boolean): void => {
      if (!q.iris) {
        put(folded ? q.box[0] : x, folded ? q.box[1] : y);
        return;
      }
      const e = q.eye;
      // Both eyes turn by the same distance, or he would squint; at the edge of the ball an iris narrows.
      const dx = p.eyeX * eyeW;
      const wide = e.edge ? Math.min(1 + p.iris, (e.edge[1] - dx) / e.edge[0]) : 1 + p.iris;
      put(e.iris[0] + (x - e.iris[0]) * wide + dx, e.iris[1] + (y - e.iris[1]) * (1 + p.iris) + p.eyeY * eyeW);
    };
    for (const q of this.quads) {
      const [a, b, c, d] = q.box;
      const folded = q.lid !== null && q.lid !== lid;
      putQuadCorner(q, a, b, folded);
      putQuadCorner(q, c, b, folded);
      putQuadCorner(q, a, d, folded);
      putQuadCorner(q, c, d, folded);
    }
    if (this.rig.mouth?.inner && this.mouthAt >= 0) {
      const { mouth } = this.rig;
      const { mouth: open } = this.motor;
      const last = this.jaws.length - 1;
      const [a, b] = JAW_IN;
      const inside = this.jaws[last] as Layer;
      const jaw = this.jaws[Math.round(last * Math.max(0, Math.min(1, (open - a) / (b - a))))] as Layer;
      i = this.mouthAt;
      const cols = mouth.lip.map((_, c) => laughRows(mouth, c, open));
      for (const r of LAUGH_ROWS) {
        cols.forEach(({ at, from }, c) => {
          const x = mouthX(mouth, c);
          [v[i + 2], v[i + 3]] = (r < JAW_ROW ? inside : jaw).uv(x, from[r] as number);
          put(x, at[r] as number);
        });
      }
    } else if (this.rig.mouth && this.mouthAt >= 0) {
      const { mouth } = this.rig;
      i = this.mouthAt;
      const at = mouth.lip.map((_, c) => mouthRows(mouth, c, this.motor.mouth));
      for (let r = 0; r <= GAPE_ROWS; r++) at.forEach((rows, c) => put(mouthX(mouth, c), rows[r] as number));
    }
    if (this.rig.jaw) {
      const [jx, jy] = this.rig.jaw.at;
      const a = JAW_DOWN * this.motor.mouth;
      i = this.hingedAt;
      for (const [x, y, turn] of this.hinged) {
        const [cos, sin] = [Math.cos(a * turn), Math.sin(a * turn)];
        put(jx + (x - jx) * cos - (y - jy) * sin, jy + (x - jx) * sin + (y - jy) * cos);
      }
    }
    for (const strip of this.strips) {
      const { at, n, uv } = strip;
      i = at;
      const line = strip.points();
      if (!line) {
        // Folded away into one point.
        for (; i < at + n * 4; i += 4) v[i] = v[i + 1] = 0;
        continue;
      }
      for (const q of line) put(q.x, q.y);
      if (!uv) continue;
      // Turned toward the child a hand is a short one, and its full-size picture would lose lines between the pixels.
      const stride = ARM_COLS + 1;
      let long = 0;
      let prev: Point | null = null;
      for (let k = ARM_COLS / 2; k < line.length; k += stride) {
        const cur = line[k] as Point;
        if (prev) long += Math.hypot(cur.x - prev.x, cur.y - prev.y);
        prev = cur;
      }
      const small = half || (rest / ch) * (long / (strip.span as number)) < HALF_BELOW;
      if (small === strip.half) continue;
      strip.half = small;
      const from = uv[Number(small)] as number[];
      for (let k = 0; k < n; k++) {
        v[at + k * 4 + 2] = from[k * 2] as number;
        v[at + k * 4 + 3] = from[k * 2 + 1] as number;
      }
    }
    return fresh;
  }
}

/** The figure in the game: one Mesh2D, laid where the actor's sprite is. */
export class Puppet extends Figure {
  private readonly scene: Phaser.Scene;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly mesh: Phaser.GameObjects.Mesh2D;
  private shown = false;
  private still = false;
  private watched: Watch | null = null;
  private tip: Point = { x: 0, y: 0 };
  private movedAt = -Infinity;
  private dippedAt = -Infinity;

  constructor(scene: Phaser.Scene, id: CharacterId, sprite: Phaser.GameObjects.Sprite, key: string, arm?: ArmTemper, nape?: Nape) {
    const texture = scene.textures.get(key);
    const { rig } = texture.customData as { rig: Rig };
    super(nape ? { ...rig, nape } : rig, new Motor(id, Math.random() * 60, rig.arm && arm, rig.other && arm), sheetOf(texture));
    this.scene = scene;
    this.sprite = sprite;
    // Painted frames on a page of their own are for the collection's picture book: with the mesh on
    // screen nothing draws them, so they stay off the GPU.
    for (const page of texture.source.slice(1)) {
      if (page.glTexture) (scene.renderer as Phaser.Renderer.WebGL.WebGLRenderer).deleteTexture(page.glTexture);
      page.glTexture = null;
    }
    this.mesh = scene.add.mesh2d(0, 0, key, [], []).setVisible(false);
  }

  /** The plate is on screen as the mesh (not a painted frame). */
  get active(): boolean {
    return this.shown;
  }

  /** The greeting is played on the bending picture: with an arm of its own, or with a bow. */
  get greets(): boolean {
    return !!this.motor.arm || !!this.rig.nape;
  }

  /** Her other arm is a piece too, or his jaw is: everything beside a greeting is on the bending picture as well (reactions.ts). */
  get cheers(): boolean {
    return !!this.motor.other || !!this.rig.jaw;
  }

  /** He is following the child's line right now. */
  get watching(): boolean {
    return this.motor.look !== null;
  }

  /** Where his head is on screen, at the height of the eyes. */
  get head(): Point {
    const [cw, ch] = this.rig.canvas;
    const s = this.sprite;
    return { x: s.x + (this.rig.spine.x / cw - s.originX) * s.displayWidth, y: s.y + (this.rig.eyes.l.iris[1] / ch - s.originY) * s.displayHeight };
  }

  /** Take over from the painted frames (at the plate), with these lids. */
  show(lid: Eyes | null): void {
    this.lid = lid;
    if (this.shown) return;
    this.shown = true;
    this.motor.wake();
    this.motor.hold(null, 0);
    this.scene.cameras.main.ignore(this.sprite);
  }

  /** A painted frame takes over. */
  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.sprite.cameraFilter &= ~this.scene.cameras.main.id;
    this.mesh.setVisible(false);
  }

  /** The child starts a stroke: look at it from now on. True when he was not looking yet. */
  attend(now: number): boolean {
    const news = this.still ? now - this.movedAt > WATCH_MS : !this.watching;
    this.movedAt = now;
    return news;
  }

  /** What the child draws, once a frame. */
  watch(w: Watch | null, now: number): void {
    const was = this.watched;
    this.watched = w;
    if (!w) return;
    if (!was || Math.hypot(w.tip.x - this.tip.x, w.tip.y - this.tip.y) > 1) {
      // A line that is simply there (a maze continued) is not news.
      if (was) this.movedAt = now;
      this.tip = w.tip;
    }
    if (w.deadEnd && was && !was.deadEnd) this.sympathise(now);
  }

  /** The dip, at most once every few seconds. */
  sympathise(now: number): void {
    if (!this.shown || this.still || now - this.dippedAt < DIP_EVERY_MS) return;
    this.dippedAt = now;
    this.motor.dip();
  }

  /** Every frame: move, then lay the mesh where the sprite is. `still`: reduced motion; `taken`: what she does now is for the child, not for the line. */
  update(now: number, dtMs: number, asleep: boolean, still: boolean, taken = false): void {
    if (!this.shown) return;
    this.still = still;
    const m = this.motor;
    if (still) m.wake();
    else {
      const w = this.watched;
      m.asleep = asleep;
      if (w && !asleep && !taken && now - this.movedAt < (w.close ? WATCH_CLOSE_MS : WATCH_MS)) {
        m.look = lookAt(m.moves, this.head, w.close ? w.treasure : w.tip, { w: window.innerWidth, h: window.innerHeight });
        m.eager = w.close;
      } else {
        m.look = null;
        m.eager = false;
      }
      m.step(dtMs / 1000);
    }
    this.draw();
  }

  destroy(): void {
    this.mesh.destroy();
  }

  private draw(): void {
    const s = this.sprite;
    const m = this.mesh;
    m.setVisible(s.visible);
    if (!s.visible) return;
    const [cw, ch] = this.rig.canvas;
    const rest = ((s.getData('baseScale') as number | undefined) ?? s.scaleY) * s.height * this.scene.cameras.main.zoom;
    // Canvas px → the sprite's own space (its frame size and origin).
    if (this.lay({ kx: s.width / cw, ky: s.height / ch, ox: s.originX * s.width, oy: s.originY * s.height }, rest)) {
      m.vertices = this.vertices;
      m.indices = this.indices;
      // The triangles already come in pairs that share an edge.
      m.indicesOrdered = this.indices;
      m.useOrderedIndices = true;
    }
    m.setPosition(s.x, s.y).setScale(s.scaleX, s.scaleY).setRotation(s.rotation).setAlpha(s.alpha).setScrollFactor(s.scrollFactorX, s.scrollFactorY);
    if (m.depth !== s.depth) m.setDepth(s.depth);
  }
}

/** A loaded sheet, as the figure reads it. */
const sheetOf = (texture: Phaser.Textures.Texture): Sheet => {
  const { width, height } = texture.source[0] as Phaser.Textures.TextureSource;
  return { width, height, part: (name) => (texture.has(name) ? texture.get(name) : null) };
};
