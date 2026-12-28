/**
 * An arm that is a piece of its own on the bending picture (puppet.ts), so a friend greets with the
 * same body she stands with: no painted wave frame is shown (author, 27 December 2026).
 *
 * The plate has no arm there; behind it the body is painted on. The arm is the plate's own upper arm
 * and the plate's own forearm with the resting hand; for a raised arm that forearm gives way to one
 * painted to match, with an open hand or, for two palms together, a flat one seen from its side
 * (tools/art/arm.py). Each piece lies straight in its picture (`Piece.bent`: up to the wrist) and
 * is laid along a curve: the shoulder end never turns, so it stays grown to the body; the elbow is a
 * joint; the hand bends at the wrist and the fingers a little later. At rest every piece lies where it
 * was painted, and the whole is the plate.
 *
 * Pure: the geometry (`layPiece`) and the motion (`ArmMotor`) are tested without a game.
 */
import type { Point } from '../domain/types';
import { Homing, lag, stepSpring, type Spring } from './spring';

export type Hand = 'rest' | 'open' | 'scratch' | 'palm';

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
  /** How short it looks where it takes over (`swapOf`), for the resting forearm is itself a short one there. */
  short?: number;
  /** So much further on it has its whole length (rad). */
  unfolds?: number;
  /** It is painted with the hand bent so far at the wrist (rad), and lies along that line: with `hand` the same it is as painted. */
  bent?: number;
  /** Where that is: its elbow on the painted body, and how the forearm lies there (rad). */
  lay?: [x: number, y: number, a: number];
}

/** `arm` in the `rig` block of arm.json. */
export interface ArmRig {
  upper: Piece;
  /** The skin of the upper arm's elbow end without its outline: it closes the elbow over the forearm. Not where the forearm is the thicker one. */
  core?: Piece;
  hands: Partial<Record<Hand, Piece>> & { rest: Piece };
  /** The upper arm comes out from behind the body. */
  under?: true;
  /** It lies on the body and its shoulder has no outline: the whole arm turns about the shoulder, instead of growing out of a still one. */
  turns?: true;
  /** It goes up over the head, in a cheer. */
  high?: true;
  /** The box of the soft shadow the resting arm throws on the body. */
  shade?: [number, number, number, number];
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
  /** So many times as fast as her arm usually goes. */
  quick?: number;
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
/** A flat hand on the chest: the forearm turns much less for it. */
const PALM_SWAP = 0.14;
/** How it comes to rest there (damping of its springs, at least). */
const MEET = 0.96;
const swapOf = (name: Hand): number => (name === 'palm' ? PALM_SWAP : SWAP);
/** How short each of them looks at that moment: about as long as the other, so it is one hand that opens. */
const SHORT = { rest: 0.88, other: 0.58 } as const;

/** Which forearm is on: a function of the pose alone, so it is right on the way up, down and when dropped. */
export const handOn = (pose: ArmPose, shape: Hand): Hand => (Math.abs(pose.fore) < swapOf(shape) ? 'rest' : shape);
/** A forearm turning toward the child looks shorter, with its hand; past that it unfolds. */
const foreshortened = (fore: number, name: Hand, short: number = SHORT[name === 'rest' ? 'rest' : 'other'], unfolds: number = SWAP): number => 1 - (1 - short) * (1 - smooth(Math.abs(Math.abs(fore) - swapOf(name)) / unfolds));

/** The shadow of the resting arm: all of it at rest; it shrinks away under the hand as that lifts, by turning or by coming nearer (share of its size). */
export const shadeOf = (pose: ArmPose): number => 1 - smooth((Math.abs(pose.fore) + Math.abs(pose.up) + Math.abs(pose.upper - 1)) / 0.22);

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

/** The turn at the shoulder starts this far inside it (px), and is over at this share of the arm. */
const SHOULDER = 45;
const TURNED = 0.4;
/** An arm from behind the body that goes up higher than this (rad), over the head, does its turning back there: it comes out already pointing up, not like a pipe. */
const HIGH = [1.05, 1.8] as const;

/** The upper arm (or its core): grown to the body at the shoulder, turned by `up` from under halfway on. */
export const layUpper = (rig: ArmRig, piece: Piece, pose: ArmPose, n: number): Rib[] => {
  const { upper } = rig;
  const L = pieceLength(upper);
  const a = angle(upper);
  const high = rig.under && rig.high ? smooth((Math.abs(pose.up) - HIGH[0]) / (HIGH[1] - HIGH[0])) : 0;
  const [starts, ends] = [SHOULDER * (1 + 1.4 * high), L * TURNED * (1 - high)];
  const dir = (t: number): number => a + pose.up * (rig.turns ? 1 : smooth((t + starts) / (ends + starts)));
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

/** How far fingers may turn before the picture on the inner side is pressed to nothing; near it they turn less and less. */
const PRESSED = 0.6;
function withinReach(p: Piece, turn: number, short: number): number {
  const most = (PRESSED * short * (pieceLength(p) - (p.knuckles as number))) / p.half[turn > 0 ? 1 : 0];
  const free = 0.6 * most;
  const over = Math.abs(turn) - free;
  return over <= 0 ? turn : Math.sign(turn) * (free + (most - free) * Math.tanh(over / (most - free)));
}

/** The wrist bends over this stretch (0..1). */
const atWrist = (t: number, wrist: number): number => smooth((t - wrist + 28) / 56);

/** A forearm with its hand, from the elbow. */
export function layHand(rig: ArmRig, name: Hand, pose: ArmPose, n: number): Rib[] {
  const p = rig.hands[name] as Piece;
  const L = pieceLength(p);
  const wrist = p.wrist ?? L * 0.4;
  const short = foreshortened(pose.fore, name, p.short, p.unfolds);
  // A hand bent over at the wrist has its fingers across the line: they would fold, so it has no knuckles.
  const turn = p.knuckles === undefined ? 0 : withinReach(p, pose.fingers, short);
  const fingers = (t: number): number => (p.knuckles === undefined ? 0 : turn * Math.max(0, (t - p.knuckles) / (L - p.knuckles)));
  const base = angle(rig.hands.rest) + pose.fore;
  const dir = (t: number): number => base + pose.hand * atWrist(t, wrist) + fingers(t);
  return lay(p, n, elbow(rig, pose), dir, (t) => (t < 0 ? 1 : t < wrist ? pose.lower * short : short));
}

/** A point of a posed piece: `side` px from its middle line. */
export const across = (r: Rib, side: number): Point => ({ x: r.x - Math.sin(r.a) * side, y: r.y + Math.cos(r.a) * side });
/** The same `n` + 1 cross-sections in the piece's own picture. */
export function inPicture(p: Piece, n: number): Rib[] {
  const a = angle(p);
  return lay(p, n, { x: p.from[0], y: p.from[1] }, (t) => a + (p.bent ? p.bent * atWrist(t, p.wrist as number) : 0), () => 1);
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

  /** The hand that is on. */
  get hand(): Hand {
    return handOn(this.pose, this.shape);
  }

  /** The arm is up, with another hand than the resting one. */
  get raised(): boolean {
    return this.hand !== 'rest' && this.hand !== 'palm';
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
    // (A flat hand comes out of an open one that is on its way: it turns its edge to the child.)
    if (aim.shape && (!this.raised || aim.shape === 'palm')) this.shape = aim.shape;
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
    const quick = this.aim?.quick ?? 1;
    // Two hands that meet stop there: neither swings on into the other.
    const [up, fore, hand] = (['up', 'fore', 'hand'] as const).map((k) => (this.hand === 'palm' ? Math.max(m[k][0], MEET) : m[k][0])) as [number, number, number];
    stepSpring(s.up, to.up, dt, up, m.up[1] * quick);
    stepSpring(s.upper, to.upper, dt, 0.95, m.up[1] * quick);
    stepSpring(s.fore, to.fore, dt, fore, m.fore[1] * quick);
    stepSpring(s.lower, to.lower, dt, 0.95, m.fore[1] * quick);
    stepSpring(s.hand, to.hand, dt, hand, m.hand[1] * quick);
    stepSpring(s.fingers, to.fingers, dt, hand, m.hand[1] * quick);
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
