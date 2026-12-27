/**
 * An arm that is a piece of its own on the bending picture (puppet.ts), so a friend greets with the
 * same body she stands with: no painted wave frame is shown (author, 27 December 2026).
 *
 * The plate has no arm there; behind it the body is painted on. The arm is the plate's own upper arm
 * and the plate's own forearm with the resting hand; for a raised arm that forearm gives way to one
 * painted to match, with an open hand (tools/art/arm.py). Each piece lies straight in its picture and
 * is laid along a curve: the shoulder end never turns, so it stays grown to the body; the elbow is a
 * joint; the hand bends at the wrist and the fingers a little later. At rest every piece lies where it
 * was painted, and the whole is the plate.
 *
 * Pure: the geometry (`layPiece`) and the motion (`ArmMotor`) are tested without a game.
 */
import type { Point } from '../domain/types';
import { Homing, lag, stepSpring, type Spring } from './spring';

export type Hand = 'rest' | 'open' | 'scratch';

/** Where a piece lies in its picture (canvas px of the friend). */
export interface Piece {
  /** Its two joints: shoulder and elbow, or elbow and fingertips. */
  from: [number, number];
  to: [number, number];
  /** The picture goes on this far beyond each end, and to each side of the line between them. */
  out: [number, number];
  half: [number, number];
  /** Hands: where the wrist is, and the knuckles of fingers that go on along the line (px from the elbow). */
  wrist?: number;
  knuckles?: number;
  /** From here on it can go behind the head (px from the elbow). */
  behind?: number;
}

/** `arm` in the `rig` block of arm.json. */
export interface ArmRig {
  upper: Piece;
  /** The skin of the upper arm's elbow end without its outline: it closes the elbow over the forearm. */
  core: Piece;
  hands: Partial<Record<Hand, Piece>> & { rest: Piece };
}

/**
 * A forearm with its paw cut from the plate, for a friend whose upper arm is one mass with the body: it follows its
 * painted bend, by cross-sections from the elbow to the claws. The shoulder does not turn, it heaves: a soft oval of
 * the plate rises, and the elbow with it.
 */
export interface LimbRig {
  elbow: [number, number];
  /** A point outside the upper edge, one outside the lower. */
  ribs: Array<[number, number, number, number]>;
  /** Between these two the wrist bends, and the claws. */
  wrist: [number, number];
  knuckles: [number, number];
  /** Its reach to the sides, up and down: nothing moves at the picture's lower edge. */
  heave: { at: [number, number]; r: [number, number, number] };
}

/** All zero (lengths: 1) is the plate. Angles in radians, + clockwise on screen. */
export interface ArmPose {
  up: number;
  upper: number;
  fore: number;
  lower: number;
  hand: number;
  fingers: number;
}

/** Where a gesture wants the arm; what is absent is as at rest. */
export interface ArmAim extends Partial<ArmPose> {
  shape?: Exclude<Hand, 'rest'>;
  /** The hand goes behind the head. */
  behind?: boolean;
}

export const ARM_REST: Readonly<ArmPose> = { up: 0, upper: 1, fore: 0, lower: 1, hand: 0, fingers: 0 };

const smooth = (u: number): number => {
  const t = Math.min(1, Math.max(0, u));
  return t * t * (3 - 2 * t);
};
const angle = (p: Piece): number => Math.atan2(p.to[1] - p.from[1], p.to[0] - p.from[0]);
export const pieceLength = (p: Piece): number => Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]);

/** The resting hand gives way to the other one when the forearm has turned this far (rad): it points at the child there, at its shortest. */
export const SWAP = 0.62;
/** How short each of them looks at that moment: about as long as the other, so it is one hand that opens. */
const SHORT = { rest: 0.88, other: 0.58 } as const;

/** Which forearm is on: a function of the pose alone, so it is right on the way up, down and when dropped. */
export const handOn = (pose: ArmPose, shape: Hand): Hand => (Math.abs(pose.fore) < SWAP ? 'rest' : shape);
/** A forearm turning toward the child looks shorter, with its hand; past that it unfolds. */
const foreshortened = (fore: number, name: Hand): number => 1 - (1 - SHORT[name === 'rest' ? 'rest' : 'other']) * (1 - smooth(Math.abs(Math.abs(fore) - SWAP) / SWAP));

/** One cross-section of a posed piece: its middle, its direction. */
export interface Rib {
  x: number;
  y: number;
  a: number;
}

const STEPS = 3;
/** `n` + 1 cross-sections of a piece from `root`, whose direction `t` px along it is `dir(t)`; its length there is scaled by `scale(t)`. */
function lay(p: Piece, n: number, root: Point, dir: (t: number) => number, scale: (t: number) => number): Rib[] {
  const L = pieceLength(p);
  const walk = (from: Rib, t0: number, t1: number): Rib => {
    let { x, y } = from;
    const h = (t1 - t0) / STEPS;
    for (let i = 0; i < STEPS; i++) {
      const t = t0 + (i + 0.5) * h;
      const d = h * scale(t);
      x += Math.cos(dir(t)) * d;
      y += Math.sin(dir(t)) * d;
    }
    return { x, y, a: dir(t1) };
  };
  let at = walk({ ...root, a: 0 }, 0, -p.out[0]);
  const out = [at];
  const span = (L + p.out[0] + p.out[1]) / n;
  for (let i = 0; i < n; i++) out.push((at = walk(at, -p.out[0] + i * span, -p.out[0] + (i + 1) * span)));
  return out;
}

/** The turn at the shoulder starts this far inside it (px). */
const SHOULDER = 45;

/** The upper arm (or its core): grown to the body at the shoulder, turned by `up` from under halfway on. */
export const layUpper = (rig: ArmRig, piece: Piece, pose: ArmPose, n: number): Rib[] => {
  const { upper } = rig;
  const L = pieceLength(upper);
  const a = angle(upper);
  const dir = (t: number): number => a + pose.up * smooth((t + SHOULDER) / (L * 0.4 + SHOULDER));
  const between = (end: number) => (t: number): number => (t > 0 && t < end ? pose.upper : 1);
  // The core starts further down the same line.
  const t0 = Math.hypot(piece.from[0] - upper.from[0], piece.from[1] - upper.from[1]);
  if (t0 < 1) return lay(piece, n, { x: upper.from[0], y: upper.from[1] }, dir, between(L));
  let x = upper.from[0];
  let y = upper.from[1];
  for (let i = 0; i < 24; i++) {
    const t = ((i + 0.5) * t0) / 24;
    x += (Math.cos(dir(t)) * pose.upper * t0) / 24;
    y += (Math.sin(dir(t)) * pose.upper * t0) / 24;
  }
  return lay(piece, n, { x, y }, (t) => dir(t0 + t), between(L - t0));
};

/** Where the elbow is. */
export function elbow(rig: ArmRig, pose: ArmPose): Point {
  const only: Piece = { ...rig.upper, out: [0, 0] };
  const end = layUpper(rig, only, pose, 12)[12] as Rib;
  return { x: end.x, y: end.y };
}

/** A forearm with its hand, from the elbow. */
export function layHand(rig: ArmRig, name: Hand, pose: ArmPose, n: number): Rib[] {
  const p = rig.hands[name] as Piece;
  const L = pieceLength(p);
  const wrist = p.wrist ?? L * 0.4;
  // A hand bent over at the wrist has its fingers across the line: they would fold, so it has no knuckles.
  const fingers = (t: number): number => (p.knuckles === undefined ? 0 : pose.fingers * Math.max(0, (t - p.knuckles) / (L - p.knuckles)));
  const base = angle(rig.hands.rest) + pose.fore;
  const dir = (t: number): number => base + pose.hand * smooth((t - wrist + 28) / 56) + fingers(t);
  const short = foreshortened(pose.fore, name);
  return lay(p, n, elbow(rig, pose), dir, (t) => (t < 0 ? 1 : t < wrist ? pose.lower * short : short));
}

/** A point of a posed piece: `side` px from its middle line. */
export const across = (r: Rib, side: number): Point => ({ x: r.x - Math.sin(r.a) * side, y: r.y + Math.cos(r.a) * side });
/** The same point in the piece's own picture, `u` (0..1) along it. */
export function inPicture(p: Piece, u: number, side: number): Point {
  const a = angle(p);
  const t = -p.out[0] + u * (pieceLength(p) + p.out[0] + p.out[1]);
  return { x: p.from[0] + Math.cos(a) * t - Math.sin(a) * side, y: p.from[1] + Math.sin(a) * t + Math.cos(a) * side };
}

/** How far the shoulder rises at `up` = 1 (canvas px). */
const HEAVE = 30;
/** A point of the plate, with the shoulder raised. */
export function heaved({ heave: { at, r } }: LimbRig, up: number, x: number, y: number): Point {
  // Flat in the middle: the elbow rises as one, with the forearm that turns on it.
  const lift = up * HEAVE * smooth(1.7 * (1 - Math.hypot((x - at[0]) / r[0], (y - at[1]) / (y < at[1] ? r[1] : r[2]))));
  return { x: x - lift * 0.15, y: y - lift };
}

/** The two ends of each cross-section of a posed limb; at rest, where they were painted. */
export function layLimb(rig: LimbRig, pose: ArmPose): Point[] {
  const share = (i: number, [from, to]: [number, number]): number => Math.min(1, Math.max(0, (i - from) / (to - from)));
  const turn = (i: number): number => pose.fore + pose.hand * smooth(share(i, rig.wrist)) + pose.fingers * share(i, rig.knuckles);
  const turned = (a: number, x: number, y: number): Point => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });
  const [ex, ey] = rig.elbow;
  const root = heaved(rig, pose.up, ex, ey);
  const out: Point[] = [];
  let was = { x: ex, y: ey };
  let at = root;
  rig.ribs.forEach(([ux, uy, dx, dy], i) => {
    const mid = { x: (ux + dx) / 2, y: (uy + dy) / 2 };
    const a = turn(i);
    const step = turned(i ? (turn(i - 1) + a) / 2 : a, mid.x - was.x, mid.y - was.y);
    at = { x: at.x + step.x, y: at.y + step.y };
    was = mid;
    for (const [x, y] of [[ux, uy], [dx, dy]] as const) {
      const side = turned(a, x - mid.x, y - mid.y);
      out.push({ x: at.x + side.x, y: at.y + side.y });
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// Motion

/** Springs of the joints, damping and frequency (Hz): the shoulder leads, what hangs on it is lighter and swings more. */
export interface ArmTemper {
  up: readonly [number, number];
  fore: readonly [number, number];
  hand: readonly [number, number];
  /** How much the hand trails the forearm's own turning, and the fingers the hand's; how long after (s). */
  trail: readonly [number, number];
  trailS: readonly [number, number];
}

const KEYS = Object.keys(ARM_REST) as Array<keyof ArmPose>;
const clamp = (v: number, max: number): number => Math.min(max, Math.max(-max, v));

export class ArmMotor {
  readonly pose: ArmPose = { ...ARM_REST };
  private readonly temper: ArmTemper;
  /** What it is asked to do; null: hang at rest. */
  aim: ArmAim | null = null;
  /** The hand it raises, and whether that goes behind the head: kept on the way down. */
  shape: Exclude<Hand, 'rest'> = 'open';
  behind = false;
  private s: Record<keyof ArmPose, Spring>;
  private late = { fore: 0, hand: 0 };
  private before: ArmPose = { ...ARM_REST };
  private lastDt = 1 / 60;
  private home: Homing<ArmPose> | null = null;

  constructor(temper: ArmTemper) {
    this.temper = temper;
    this.s = this.springs();
  }

  /** It hangs where it was painted. */
  get resting(): boolean {
    return KEYS.every((k) => Math.abs(this.pose[k] - ARM_REST[k]) < 1e-3);
  }

  /** The other hand is on: the arm is up. */
  get raised(): boolean {
    return handOn(this.pose, this.shape) !== 'rest';
  }

  /** The greeting hand is there already: asked again, it goes on from here. */
  get high(): boolean {
    return this.raised || this.pose.hand < -0.9;
  }

  take(aim: ArmAim | null): void {
    this.aim = aim;
    if (!aim) return;
    if (this.home) {
      // Asked for again on its way down: on from where it is, at the speed it has.
      this.home = null;
      const v = this.speed();
      for (const k of KEYS) this.s[k] = { x: this.pose[k], v: v[k] };
      this.late = { fore: this.pose.fore, hand: this.pose.fore + this.pose.hand };
    }
    if (aim.shape && !this.raised) this.shape = aim.shape;
    if (aim.behind !== undefined) this.behind = aim.behind;
  }

  toRest(ms: number): void {
    this.aim = null;
    if (!this.home && !this.resting) this.home = new Homing(this.pose, this.speed(), ARM_REST, ms);
  }

  /** At once: the pose of `aim`, or rest. */
  snap(aim: ArmAim | null): void {
    this.home = null;
    this.aim = aim;
    this.shape = aim?.shape ?? this.shape;
    this.behind = !!aim?.behind;
    Object.assign(this.pose, ARM_REST, Object.fromEntries(KEYS.filter((k) => aim?.[k] !== undefined).map((k) => [k, aim?.[k]])));
    this.settle();
  }

  step(dt: number): void {
    if (dt <= 0) return;
    const p = this.pose;
    Object.assign(this.before, p);
    this.lastDt = dt;
    if (this.home) {
      this.home.step(dt, p);
      if (!this.home.done) return;
      this.home = null;
      this.behind = false;
      this.settle();
      return;
    }
    if (!this.aim && this.resting) {
      this.behind = false;
      Object.assign(p, ARM_REST);
      this.settle();
      return;
    }
    const { temper: m, s } = this;
    const to = { ...ARM_REST, ...this.aim };
    stepSpring(s.up, to.up, dt, ...m.up);
    stepSpring(s.upper, to.upper, dt, 0.95, m.up[1]);
    stepSpring(s.fore, to.fore, dt, ...m.fore);
    stepSpring(s.lower, to.lower, dt, 0.95, m.fore[1]);
    stepSpring(s.hand, to.hand, dt, ...m.hand);
    stepSpring(s.fingers, to.fingers, dt, ...m.hand);
    // What hangs on a turning part comes after it, and swings on when it stops.
    this.late.fore = lag(this.late.fore, s.fore.x, dt, m.trailS[0]);
    p.up = s.up.x;
    p.upper = s.upper.x;
    p.fore = s.fore.x;
    p.lower = s.lower.x;
    p.hand = s.hand.x + clamp((this.late.fore - s.fore.x) * m.trail[0], 0.7);
    this.late.hand = lag(this.late.hand, p.fore + p.hand, dt, m.trailS[1]);
    p.fingers = s.fingers.x + clamp((this.late.hand - p.fore - p.hand) * m.trail[1], 0.6);
  }

  private speed(): ArmPose {
    const out = { ...ARM_REST };
    for (const k of KEYS) out[k] = (this.pose[k] - this.before[k]) / this.lastDt;
    return out;
  }

  private settle(): void {
    Object.assign(this.before, this.pose);
    this.s = this.springs();
    this.late = { fore: this.pose.fore, hand: this.pose.fore + this.pose.hand };
  }

  private springs(): Record<keyof ArmPose, Spring> {
    return Object.fromEntries(KEYS.map((k) => [k, { x: this.pose[k], v: 0 }])) as Record<keyof ArmPose, Spring>;
  }
}
