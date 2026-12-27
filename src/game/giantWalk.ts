/**
 * Giganto's walk (docs/TRAILER_POLISH.md decision 22): where every joint of his painting is at any
 * moment, and how the painting bends across a joint. Pure functions of time, no game, no state, no
 * spring: the same millisecond always gives the same pose.
 *
 * Nothing here knows how long his legs are. The joints are read off the painting (`GiantRig`), and
 * the step's length and time follow from the leg. Three rules carry the weight:
 *  - the ground owns the foot: while a foot stands, its pad is a constant of the world, and the leg
 *    is solved from the hip down to it (never the other way round, or it would skate);
 *  - the hips sink after the contact and rise slowly;
 *  - everything hung on the hips repeats what they did, later the further away it is.
 *
 * Painting and world share one scale and one direction: x right (he walks right), y down, angles
 * clockwise. The world's y 0 is the sand under the near foot.
 */
import type { Point } from '../domain/types';

const TAU = 2 * Math.PI;
const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// What is measured on the painting

/** `ball`: where the toes hinge. `tip`: the end of the longest claw, on the ground. */
export interface LegRig {
  hip: Point;
  knee: Point;
  ankle: Point;
  ball: Point;
  tip: Point;
}

export interface ArmRig {
  shoulder: Point;
  elbow: Point;
  wrist: Point;
  /** The end of the longest finger. */
  tip: Point;
}

export interface GiantRig {
  /** Nape to snout, px: the measure his legs are compared with. */
  head: number;
  /** y of the sand under the near foot. */
  ground: number;
  /** The far foot stands this much higher on the picture (it is further away). */
  farther: number;
  near: LegRig;
  far: LegRig;
  nearArm: ArmRig;
  farArm: ArmRig;
  /** From where the neck leaves the shoulders to where the skull sits on it. */
  neck: readonly [Point, Point];
  /** From the root to the tip, the last point is the tip itself. */
  tail: readonly Point[];
  /** The hanging belly: its centre and half axes. */
  belly: { x: number; y: number; rx: number; ry: number };
}

// ---------------------------------------------------------------------------
// The temper of the walk

/**
 * A smooth curve round one cycle through [phase, value] keys, never past a key (nothing here may
 * look springy), and flat between two equal ones.
 */
export function cyclic(keys: ReadonlyArray<readonly [number, number]>): (phase: number) => number {
  const n = keys.length;
  const at = (i: number): readonly [number, number] => {
    const [p, v] = keys[((i % n) + n) % n]!;
    return [p + Math.floor(i / n), v];
  };
  const rise = (i: number): number => (at(i + 1)[1] - at(i)[1]) / (at(i + 1)[0] - at(i)[0]);
  const slope = keys.map((_, i) => {
    const a = rise(i - 1);
    const b = rise(i);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (phase) => {
    let p = phase - Math.floor(phase);
    if (p < keys[0]![0]) p += 1;
    let i = n - 1;
    while (keys[i]![0] > p) i--;
    return between(at(i), at(i + 1), slope[i]!, slope[(i + 1) % n]!, p);
  };
}

/** The same through keys in order that do not repeat: still before the first and after the last. */
export function along(keys: ReadonlyArray<readonly [number, number]>): (at: number) => number {
  const rise = keys.slice(1).map((k, i) => (k[1] - keys[i]![1]) / (k[0] - keys[i]![0]));
  const slope = keys.map((_, i) => {
    const [a, b] = [rise[i - 1] ?? 0, rise[i] ?? 0];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x) => {
    const i = keys.findLastIndex((k) => k[0] <= x);
    if (i < 0) return keys[0]![1];
    if (i === keys.length - 1) return keys[i]![1];
    return between(keys[i]!, keys[i + 1]!, slope[i]!, slope[i + 1]!, x);
  };
}

/** The cubic between two keys that leaves and arrives with these slopes. */
function between([p0, v0]: readonly [number, number], [p1, v1]: readonly [number, number], s0: number, s1: number, p: number): number {
  const h = p1 - p0;
  const u = (p - p0) / h;
  const w = 1 - u;
  return v0 * w * w * (1 + 2 * u) + v1 * u * u * (3 - 2 * u) + h * u * w * (w * s0 - u * s1);
}

/** The share of a leg's own cycle its foot stands: over half, so for a moment both feet carry him. */
const STAND = 0.62;
/** Then the toes peel off the sand, claws last. */
const PEELED = STAND + 0.1;
/** The toes of the arriving foot are down this soon after its pad. */
const SLAP = 0.04;

export const WALK = {
  /** A step takes this long (ms) when hip to sole is `perHead` head lengths; a longer leg swings
   *  slower, with the root of its length, as a pendulum does. */
  stepMs: 880,
  /** And he takes it slower than that: the heaviest animal in the jungle is never in a hurry. */
  calm: 0.85,
  perHead: 0.9,
  /** One step, in hip heights. */
  step: 0.7,
  /** He walks this much lower than he was painted (of the hip height): a giant never straightens up. */
  crouch: 0.025,
  /** The hips over one step (0: a contact), of the hip height: down fast, up slowly. */
  hips: cyclic([[0, -0.004], [0.2, -0.046], [0.52, -0.01], [0.8, 0.02]]),
  /** They run ahead of the camera as he falls onto the foot and are held up by it (of a step). */
  surge: 0.028,
  /** The hip of the leg in front is itself in front (of the hip height); that of the swinging leg hangs. */
  twist: 0.045,
  hang: 0.012,
  /**
   * The foot's long bone leans back from upright by this much (deg) over the leg's own cycle. In the
   * swing it trails and comes forward late: upright under the knee it would push the leg into a tight fold.
   */
  lean: cyclic([[0, 37], [0.1, 45], [0.32, 40], [0.46, 24], [STAND, -8], [PEELED, -34], [0.79, -43], [0.87, -25], [0.95, 28]]),
  /** The toes against the ground (deg, clockwise: claws down). Exactly flat while they stand. */
  toes: cyclic([[0, -9], [SLAP, 0], [STAND, 0], [PEELED, 19], [0.77, 22], [0.86, 6], [0.95, -9]]),
  /** How high the pad passes over the sand, of the hip height. */
  clear: 0.02,
  /** The speed it comes down with, hip heights per cycle. */
  land: 0.9,
  /** How late the parts repeat the hips (of a step) and how much of it. */
  chest: { late: 0.075, much: 0.95 },
  neck: { late: 0.2, deg: 1.3 },
  /** The skull keeps nearly level: it takes back most of what the neck and the back do. */
  skull: { late: 0.26, keeps: 0.4 },
  /**
   * `sway`: on top of that a slow wave runs down it once in two steps, as the hips turn (of the hip
   * height, at the tip); it takes `runs` steps from the root, and the tip is lowest `down` of a step
   * after the near foot has landed.
   */
  tail: { late: 0.47, much: 1.9, sway: 0.062, runs: 0.9, down: 0.66 },
  arm: { late: [0.13, 0.2, 0.27], deg: [2, 3, 4], swing: 2.5 },
  belly: { late: 0.1, much: 0.55 },
} as const;

/** A leg is never stretched beyond this share of its bones: a locked knee snaps. */
const STRAIGHT = 0.985;

const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const len = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);
const dirOf = (a: Point, b: Point): number => Math.atan2(b.y - a.y, b.x - a.x);
/** The shortest way round. */
const wrap = (a: number): number => a - TAU * Math.round(a / TAU);
export function turned(p: Point, angle: number): Point {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}
const smooth = (u: number): number => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};

export type Side = 'near' | 'far';
const SIDES: readonly Side[] = ['near', 'far'];

export interface Gait {
  stepMs: number;
  /** Ground covered by one step, px. */
  step: number;
  /** Hips over the sand on average, px. */
  hips: number;
}

const hipHeight = (rig: GiantRig): number => rig.ground - rig.near.hip.y;

/** `tempo` and `stride`: the author's sliders, 1 is how he walks. */
export function gaitFor(rig: GiantRig, tempo = 1, stride = 1): Gait {
  const H = hipHeight(rig);
  const gait = (step: number): Gait => ({ stepMs: (WALK.stepMs * Math.sqrt(H / rig.head / WALK.perHead)) / WALK.calm / tempo, step, hips: H * (1 - WALK.crouch) });
  const reaches = (step: number): boolean => stretch(rig, gait(step)) <= STRAIGHT;
  let step = WALK.step * H * stride;
  if (!reaches(step)) {
    // Longer than his legs: the longest step they do reach.
    let low = 0;
    for (let i = 0; i < 24; i++) {
      const mid = (low + step) / 2;
      if (reaches(mid)) low = mid;
      else step = mid;
    }
    step = low;
  }
  return gait(step);
}

/** The most a leg is stretched anywhere in the walk, 1: straight. */
export function stretch(rig: GiantRig, gait: Gait): number {
  let most = 0;
  for (let i = 0; i < 120; i++) {
    const t = (i / 60) * gait.stepMs;
    const b = body(rig, gait, t);
    for (const side of SIDES) {
      const l = rig[side];
      most = Math.max(most, len(hipAt(rig, gait, b, side, t), footAt(rig, gait, side, t).ankle) / (len(l.hip, l.knee) + len(l.knee, l.ankle)));
    }
  }
  return most;
}

// ---------------------------------------------------------------------------
// The pose at a moment

/** The whole figure, moved: the near hip of the painting lies at x, y, turned by `pitch`. */
export interface Body {
  x: number;
  y: number;
  pitch: number;
}

/** One leg's joints in the world. */
export interface LegPose extends LegRig {
  /** The pad stands: it may not move by a hair. */
  planted: boolean;
  /** How far the pad is over the sand, px. */
  lift: number;
}

export interface GiantPose {
  body: Body;
  near: LegPose;
  far: LegPose;
  nearArm: ArmRig;
  farArm: ArmRig;
  /** What each joint of the trunk adds, rad (see `trunkJoints`). */
  turns: number[];
  /** The belly hangs lower by this many px. */
  sag: number;
}

/** Where a leg is in its own cycle, and which of its steps this is. */
function phase(gait: Gait, side: Side, t: number): { n: number; p: number } {
  const c = t / (2 * gait.stepMs) - (side === 'near' ? 0 : 0.5);
  const n = Math.floor(c);
  return { n, p: c - n };
}

/** The hips' own rise and fall at a moment, px, up positive. */
const heave = (rig: GiantRig, gait: Gait, t: number): number => hipHeight(rig) * WALK.hips(t / gait.stepMs);

function body(rig: GiantRig, gait: Gait, t: number): Body {
  const up = heave(rig, gait, t);
  const chest = WALK.chest.much * heave(rig, gait, t - WALK.chest.late * gait.stepMs);
  // Fastest just before a contact, held just after it.
  const surge = WALK.surge * gait.step * Math.sin(TAU * (t / gait.stepMs + 0.08));
  return { x: walkedAt(gait, t) + surge, y: -gait.hips - up, pitch: Math.atan2(up - chest, len(rig.near.hip, rig.neck[0])) };
}

/** The steady walk the camera keeps pace with. */
export const walkedAt = (gait: Gait, t: number): number => (gait.step * t) / gait.stepMs;

/** A point of the painting that is fixed to the trunk. */
function onBody(rig: GiantRig, b: Body, p: Point): Point {
  const q = turned(sub(p, rig.near.hip), b.pitch);
  return { x: b.x + q.x, y: b.y + q.y };
}

function hipAt(rig: GiantRig, gait: Gait, b: Body, side: Side, t: number): Point {
  const H = hipHeight(rig);
  const { p } = phase(gait, side, t);
  const at = onBody(rig, b, rig[side].hip);
  // Fully in front as the foot lands; lowest in the middle of the swing.
  return { x: at.x + WALK.twist * H * Math.cos(TAU * p), y: at.y + WALK.hang * H * Math.cos(TAU * (p - (1 + STAND) / 2)) };
}

/** Quintic from a place and a speed to a place and a speed, no acceleration at either end. */
function glide(a: number, va: number, b: number, vb: number, u: number): number {
  const u3 = u * u * u;
  const k = u3 * (10 - 15 * u + 6 * u * u);
  return a + (b - a) * k + va * (u - u3 * (6 - 8 * u + 3 * u * u)) - vb * u3 * (4 - 7 * u + 3 * u * u);
}

/** Where the pad stands in the k-th step: even ones are the near foot's, step k lands at k × stepMs. */
export function standAt(rig: GiantRig, gait: Gait, k: number): Point {
  const near = k % 2 === 0;
  const leg = near ? rig.near : rig.far;
  // As far in front at the contact as behind when the pad leaves, seen from the ankle.
  const reach = STAND * gait.step + (len(leg.ankle, leg.ball) * (Math.sin(WALK.lean(0) * DEG) + Math.sin(WALK.lean(STAND) * DEG))) / 2;
  return { x: gait.step * k + reach, y: (near ? 0 : -rig.farther) - (leg.tip.y - leg.ball.y) };
}

/** The foot's three points. Standing, `ball` does not depend on the time at all. */
function footAt(rig: GiantRig, gait: Gait, side: Side, t: number): { ankle: Point; ball: Point; tip: Point; planted: boolean; lift: number } {
  const leg = rig[side];
  const { n, p } = phase(gait, side, t);
  const bone = len(leg.ankle, leg.ball);
  const toe = sub(leg.tip, leg.ball);
  const k = 2 * n + (side === 'near' ? 0 : 1);
  const stand = standAt(rig, gait, k);
  const toes = WALK.toes(p) * DEG;

  const peel = (q: number): Point => {
    const v = turned(toe, WALK.toes(q) * DEG);
    return { x: stand.x + toe.x - v.x, y: stand.y + toe.y - v.y };
  };
  let ball = stand;
  if (p >= PEELED) {
    const from = peel(PEELED);
    const before = peel(PEELED - 1e-4);
    const T = 1 - PEELED;
    const u = (p - PEELED) / T;
    const H = hipHeight(rig);
    ball = {
      x: glide(from.x, ((from.x - before.x) / 1e-4) * T, standAt(rig, gait, k + 2).x, 0, u),
      y: glide(from.y, ((from.y - before.y) / 1e-4) * T, stand.y, WALK.land * H * T, u) - WALK.clear * H * 16 * u * u * (1 - u) * (1 - u),
    };
  } else if (p > STAND) ball = peel(p);

  const lean = WALK.lean(p) * DEG;
  const tip = turned(toe, toes);
  return {
    ankle: { x: ball.x - bone * Math.sin(lean), y: ball.y - bone * Math.cos(lean) },
    ball,
    tip: { x: ball.x + tip.x, y: ball.y + tip.y },
    planted: p <= STAND,
    lift: stand.y - ball.y,
  };
}

/** The knee between a hip and an ankle, always bent forward. */
export function kneeBetween(hip: Point, ankle: Point, thigh: number, shin: number): Point {
  const d = Math.min(len(hip, ankle), thigh + shin);
  const along = (thigh * thigh - shin * shin + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, thigh * thigh - along * along));
  const u = { x: (ankle.x - hip.x) / d, y: (ankle.y - hip.y) / d };
  return { x: hip.x + u.x * along + u.y * out, y: hip.y + u.y * along - u.x * out };
}

export function poseAt(rig: GiantRig, gait: Gait, t: number): GiantPose {
  const b = body(rig, gait, t);
  const H = hipHeight(rig);
  /** The hips as an even wave: 1 at their lowest, about -0.5 at their highest, `late` steps ago. */
  const drop = (late: number): number => -WALK.hips(t / gait.stepMs - late) / 0.046;

  const leg = (side: Side): LegPose => {
    const l = rig[side];
    const hip = hipAt(rig, gait, b, side, t);
    const f = footAt(rig, gait, side, t);
    return { hip, knee: kneeBetween(hip, f.ankle, len(l.hip, l.knee), len(l.knee, l.ankle)), ...f };
  };

  // The tail: each point repeats the hips' heave, later and larger; the bones only turn.
  const T = rig.tail;
  const along = T.map((q) => len(T[0]!, q) / len(T[0]!, T[T.length - 1]!));
  const target = T.map((q, i) => {
    const at = onBody(rig, { ...b, pitch: 0 }, q);
    const s = along[i]!;
    const late = WALK.chest.late + (WALK.tail.late - WALK.chest.late) * s;
    const sway = WALK.tail.sway * H * s * s * Math.cos((TAU / 2) * (t / gait.stepMs - WALK.tail.down + WALK.tail.runs * (1 - s)));
    return { x: at.x, y: at.y + heave(rig, gait, t) - (1 + (WALK.tail.much - 1) * s * s) * heave(rig, gait, t - late * gait.stepMs) + sway };
  });
  const bones = T.slice(1).map((q, i) => wrap(dirOf(target[i]!, target[i + 1]!) - dirOf(T[i]!, q)));
  const tail = bones.map((a, i) => a - (i ? bones[i - 1]! : b.pitch));

  const neck = WALK.neck.deg * DEG * drop(WALK.neck.late);
  const skull = WALK.skull.keeps * WALK.neck.deg * DEG * drop(WALK.skull.late) - neck - b.pitch;

  const arm = (side: Side, a: ArmRig): ArmRig => {
    const { late, deg, swing } = WALK.arm;
    // Against the leg of its own side.
    const other = Math.cos(TAU * (phase(gait, side, t).p - 0.5 - late[0] / 2));
    const upper = b.pitch + DEG * (deg[0] * drop(late[0]) - swing * other);
    const fore = upper + DEG * deg[1] * drop(late[1]);
    const shoulder = onBody(rig, b, a.shoulder);
    const elbow = add(shoulder, turned(sub(a.elbow, a.shoulder), upper));
    const wrist = add(elbow, turned(sub(a.wrist, a.elbow), fore));
    return { shoulder, elbow, wrist, tip: add(wrist, turned(sub(a.tip, a.wrist), fore + DEG * deg[2] * drop(late[2]))) };
  };

  return {
    body: b,
    near: leg('near'),
    far: leg('far'),
    nearArm: arm('near', rig.nearArm),
    farArm: arm('far', rig.farArm),
    turns: [neck, skull, ...tail],
    sag: H * WALK.belly.much * (WALK.hips(t / gait.stepMs) - WALK.hips(t / gait.stepMs - WALK.belly.late)),
  };
}

// ---------------------------------------------------------------------------
// The trunk bends a little, at many joints

/**
 * A joint of the trunk (neck, skull, tail): beyond it, along `dir`, the paint turns with the next
 * bone. The turn is spread over `before` + `after` px and every point keeps its distance from the
 * joint. Good for a few degrees; the limbs, which bend by 60, are ribbons (below).
 */
export interface Joint {
  at: Point;
  dir: Point;
  before: number;
  after: number;
}

/**
 * How far a bend spreads, as a share of the bone before the joint and the one after it; one number:
 * as far both ways, a share of the shorter bone. Two neighbours have to leave some straight bone
 * between them.
 */
export type Spread = Record<'hip' | 'knee' | 'ball' | 'shoulder' | 'neck' | 'skull' | 'tail', readonly [number, number]> & Record<'ankle' | 'elbow' | 'wrist', number>;
export const SPREAD: Spread = {
  // About as long before the joint as after it, so the arc is evenly round, and as long as the bones
  // allow: the thigh is wide, and a tight arc has no room for its skin.
  hip: [0.5, 0.34],
  knee: [0.64, 0.65],
  ankle: 0.34,
  // All of it before the hinge: from the ball on, the toes are one stiff piece on the sand.
  ball: [0.58, 0],
  shoulder: [0.4, 0.45],
  elbow: 0.5,
  wrist: 0.45,
  neck: [0.7, 0.45],
  skull: [0.45, 0.1],
  tail: [0.5, 0.5],
};

const unit = (v: Point): Point => {
  const l = Math.hypot(v.x, v.y);
  return { x: v.x / l, y: v.y / l };
};

/** Neck, skull, then the tail from its root: the order of `GiantPose.turns`. */
export function trunkJoints(rig: GiantRig, spread: Spread = SPREAD): Joint[] {
  /** Between the bones a-at and at-b, along the line that halves them. */
  const joint = (a: Point, at: Point, b: Point, [before, after]: readonly [number, number]): Joint => ({
    at,
    dir: unit(add(unit(sub(at, a)), unit(sub(b, at)))),
    before: len(a, at) * before,
    after: len(at, b) * after,
  });
  const back = (at: Point, b: Point): Point => sub(add(at, at), b);
  const [base, skull] = rig.neck;
  const T = rig.tail;
  return [
    joint(back(base, skull), base, skull, spread.neck),
    joint(base, skull, back(skull, base), spread.skull),
    ...T.slice(0, -1).map((q, i) => joint(i ? T[i - 1]! : back(q, T[1]!), q, T[i + 1]!, spread.tail)),
  ];
}

/** How much of each joint's turn a point of the painting takes, 0..1. */
export const weightsAt = (joints: readonly Joint[], p: Point): number[] =>
  joints.map((j) => smooth(((p.x - j.at.x) * j.dir.x + (p.y - j.at.y) * j.dir.y + j.before) / (j.before + j.after)));

/** How much of the belly's sag a point takes. */
export const sagAt = (rig: GiantRig, p: Point): number => 1 - smooth(Math.hypot((p.x - rig.belly.x) / rig.belly.rx, (p.y - rig.belly.y) / rig.belly.ry));

/** Where a point of the trunk goes: turned at its joints from the far end inwards, then moved with the body. */
export function onTrunk(rig: GiantRig, joints: readonly Joint[], weights: readonly number[], pose: GiantPose, p: Point): Point {
  let q = p;
  for (let i = joints.length - 1; i >= 0; i--) {
    const w = weights[i]!;
    if (w) q = add(joints[i]!.at, turned(sub(q, joints[i]!.at), w * pose.turns[i]!));
  }
  return onBody(rig, pose.body, q);
}

// ---------------------------------------------------------------------------
// The limbs bend like ribbons

/**
 * A limb's centre line: straight along its bones, rounded at its joints. Every point of the paint
 * remembers where along the line it lies and how far to its side; the pose lays the line anew
 * through the moved joints and the paint follows. So the skin over a knee stretches on one side and
 * gathers on the other. Paint that would reach past the middle of a tight bend, and so turn over, is
 * squeezed short of it (`squeezed`); where two parts still meet, the thigh lies over the calf (the
 * mesh draws a limb from its far end up), as flesh does: nothing is cut and nothing gaps.
 *
 * The line is a chain of knots; between two of them runs a cubic with their directions, which is a
 * straight line along a bone. It starts inside the trunk and moves with it there.
 */
interface Knot {
  at: Point;
  dir: Point;
  /** How tightly the piece that starts here bends, 1 / px, positive towards positive `side`. */
  bend: number;
}

/** A point of a limb: the piece of the line it lies at, how far along it, to its side and past its end. */
export interface OnLimb {
  i: number;
  u: number;
  side: number;
  past: number;
  /** The bends that squeeze it, by their piece of the line, and how much of each it feels, 0..1. */
  feels: ReadonlyArray<readonly [number, number]>;
  /** How tightly those already bend in the painting, on its side. */
  painted: number;
}

/** How far past its own ends a bend is felt, as a share of its length on that side: far, or the thigh's
 *  outline gets a dent where the squeeze begins. */
const FELT = 1.6;

/**
 * How far to the side a point comes to lie when its bend tightens from `painted` to `now`: unmoved
 * near the bone, and never as far as the middle of the bend. Exactly where it was painted when the
 * bend is as painted or more open.
 */
export function squeezed(side: number, painted: number, now: number): number {
  if (now <= painted) return side;
  const [a, b] = [Math.abs(side) * now, Math.abs(side) * painted];
  return side / (1 + a ** 4 - b ** 4) ** 0.25;
}

export type LimbName = 'near' | 'far' | 'nearArm' | 'farArm';

const SOUGHT = 40;

export class Limb {
  private readonly root: Knot;
  /** Px before and after each joint. */
  private readonly bends: ReadonlyArray<readonly [number, number]>;
  private readonly spans: number[] = [];
  private readonly rest: Knot[];
  /** Points along the painted line, `SOUGHT` to a span: where `find` looks first. */
  private readonly marks: Point[][];
  private readonly rig: GiantRig;
  private readonly name: LimbName;

  constructor(rig: GiantRig, name: LimbName, spread: Spread = SPREAD) {
    this.rig = rig;
    this.name = name;
    const joints = this.joints(rig);
    const bones = joints.slice(1).map((q, i) => len(joints[i]!, q));
    const leg = name === 'near' || name === 'far';
    const shares = leg ? [spread.hip, spread.knee, spread.ankle, spread.ball] : [spread.shoulder, spread.elbow, spread.wrist];
    this.bends = shares.map((share, i) => {
      const before = bones[Math.max(0, i - 1)]!;
      const after = bones[i]!;
      return typeof share === 'number' ? [share * Math.min(before, after), share * Math.min(before, after)] : [share[0] * before, share[1] * after];
    });
    const dir = unit(sub(joints[1]!, joints[0]!));
    const [inside] = this.bends[0]!;
    this.root = { at: sub(joints[0]!, { x: dir.x * inside, y: dir.y * inside }), dir, bend: 0 };
    this.rest = this.line(joints, this.root);
    // A piece round a joint is as long as the two stretches of bone it rounds off.
    this.bends.forEach(([before, after], i) => this.spans.push(before + after, bones[i]! - after - (this.bends[i + 1]?.[0] ?? 0)));
    this.marks = this.spans.map((_, i) => Array.from({ length: SOUGHT + 1 }, (_, n) => this.on(this.rest, i, n / SOUGHT).at));
  }

  private joints(from: GiantRig | GiantPose): Point[] {
    const l = from[this.name];
    return 'hip' in l ? [l.hip, l.knee, l.ankle, l.ball, l.tip] : [l.shoulder, l.elbow, l.wrist, l.tip];
  }

  private line(joints: readonly Point[], root: Knot): Knot[] {
    const dirs = joints.slice(1).map((q, i) => unit(sub(q, joints[i]!)));
    const bend = (i: number): number => {
      const [a, b] = [i ? dirs[i - 1]! : root.dir, dirs[i]!];
      const [before, after] = this.bends[i]!;
      return (2 * Math.tan(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y) / 2)) / (before + after);
    };
    const on = (j: number, bone: number, by: number, turn: number): Knot => ({ at: { x: joints[j]!.x + dirs[bone]!.x * by, y: joints[j]!.y + dirs[bone]!.y * by }, dir: dirs[bone]!, bend: turn });
    return [{ ...root, bend: bend(0) }, ...this.bends.flatMap(([, after], i) => [on(i, i, after, 0), i + 1 < this.bends.length ? on(i + 1, i, -this.bends[i + 1]![0], bend(i + 1)) : on(i + 1, i, 0, 0)])];
  }

  /** The tightest of the bends a point feels, on its side. */
  private tightest(line: readonly Knot[], side: number, feels: OnLimb['feels']): number {
    let most = 0;
    for (const [i, share] of feels) most = Math.max(most, Math.sign(side) * line[i]!.bend * share);
    return most;
  }

  /** The line as the pose bends it. */
  posed(pose: GiantPose): Knot[] {
    return this.line(this.joints(pose), { at: onBody(this.rig, pose.body, this.root.at), dir: turned(this.root.dir, pose.body.pitch), bend: 0 });
  }

  private on(line: readonly Knot[], i: number, u: number): Omit<Knot, 'bend'> {
    const a = line[i]!;
    const b = line[i + 1]!;
    // As long as a circle's through the same two directions: any longer and the middle of a tight bend is a corner.
    const cos = Math.min(1, a.dir.x * b.dir.x + a.dir.y * b.dir.y);
    const m = this.spans[i]! * (1 - Math.tan(Math.acos(cos) / 4) ** 2);
    const w = 1 - u;
    const [ha, ta, hb, tb] = [w * w * (1 + 2 * u), u * w * w * m, u * u * (3 - 2 * u), -u * u * w * m];
    const [da, sa, sb] = [-6 * u * w, w * (1 - 3 * u) * m, u * (3 * u - 2) * m];
    return {
      at: { x: ha * a.at.x + ta * a.dir.x + hb * b.at.x + tb * b.dir.x, y: ha * a.at.y + ta * a.dir.y + hb * b.at.y + tb * b.dir.y },
      dir: unit({ x: da * (a.at.x - b.at.x) + sa * a.dir.x + sb * b.dir.x, y: da * (a.at.y - b.at.y) + sa * a.dir.y + sb * b.dir.y }),
    };
  }

  /** Where a point of the painting lies along the painted limb: beside the nearest point of its line. */
  find(p: Point): OnLimb {
    const far = (i: number, u: number): number => len(this.on(this.rest, i, u).at, p);
    let best = { i: 0, u: 0, d: Infinity };
    for (const [i, marks] of this.marks.entries()) {
      for (const [n, mark] of marks.entries()) {
        const d = len(mark, p);
        if (d < best.d) best = { i, u: n / SOUGHT, d };
      }
    }
    let [low, high] = [Math.max(0, best.u - 1 / SOUGHT), Math.min(1, best.u + 1 / SOUGHT)];
    for (let n = 0; n < 30; n++) {
      const [a, b] = [low + (high - low) / 3, high - (high - low) / 3];
      if (far(best.i, a) < far(best.i, b)) high = b;
      else low = a;
    }
    const u = (low + high) / 2;
    const { at, dir } = this.on(this.rest, best.i, u);
    const v = sub(p, at);
    const side = v.y * dir.x - v.x * dir.y;
    const feels = this.feels(best.i, u);
    return { i: best.i, u, side, past: v.x * dir.x + v.y * dir.y, feels, painted: this.tightest(this.rest, side, feels) };
  }

  /** Which bends a place on the line feels: fully inside them, fading out along the bones beside them. */
  private feels(i: number, u: number): OnLimb['feels'] {
    const start = (n: number): number => this.spans.slice(0, n).reduce((a, b) => a + b, 0);
    const along = start(i) + u * this.spans[i]!;
    // Not the hinge of the toes: what stands on the sand may not feel a bend.
    const last = this.name === 'near' || this.name === 'far' ? this.bends.length - 1 : this.bends.length;
    return this.bends.slice(0, last).flatMap(([before, after], n): Array<[number, number]> => {
      const from = start(2 * n);
      const out = along < from ? (from - along) / (FELT * before) : (along - from - before - after) / (FELT * after);
      return out < 1 ? [[2 * n, 1 - smooth(out)]] : [];
    });
  }

  place(line: readonly Knot[], q: OnLimb): Point {
    const { at, dir } = this.on(line, q.i, q.u);
    const side = squeezed(q.side, q.painted, this.tightest(line, q.side, q.feels));
    return { x: at.x + dir.x * q.past - dir.y * side, y: at.y + dir.y * q.past + dir.x * side };
  }
}

// ---------------------------------------------------------------------------
// The eye

/** ms: his lid falls and rises slowly. */
const BLINK = { closing: 90, closed: 80, opening: 150 } as const;
/** When he blinks, and the one look at the child: he blinks into it, as eyes do. */
const BLINKS = [1500, 2900, 6400] as const;
const LOOK = { from: 3020, to: 4500, turn: 260 } as const;
const EYE_LOOP = 9200;

/** `lid` 0 open..1 closed, `look` 0 ahead..1 at the child. */
export function eyeAt(t: number): { lid: number; look: number } {
  const at = ((t % EYE_LOOP) + EYE_LOOP) % EYE_LOOP;
  const since = at - (BLINKS.findLast((b) => b <= at) ?? Infinity);
  const open = since - BLINK.closing - BLINK.closed;
  const lid = since < 0 ? 0 : Math.min(smooth(since / BLINK.closing), 1 - smooth(open / BLINK.opening));
  return { lid, look: smooth((at - LOOK.from) / LOOK.turn) * (1 - smooth((at - LOOK.to) / LOOK.turn)) };
}
