/**
 * Timing charts for the friends (docs/TRAILER_POLISH.md §2.1 C1): every clip is
 * a list of frames with their own durations (holds, quick in-betweens), the
 * blink and the glance are separate and randomised, and the ambient breath,
 * lean, anticipation squash and settle stretch are pure functions of time, so
 * they are tested without a running game (like motion.ts).
 */
import { spring } from './motion';

/** Random source in [0, 1) (Math.random in the game, seeded in tests). */
export type Rand = () => number;

/** Eye patch names: the half (closing), closed and half (opening) lids. */
export type Eyes = 'idle-03' | 'idle-04' | 'idle-05';

export interface Step {
  /** Body frame (an atlas frame name). */
  frame: string;
  ms: number;
  /** Eyelids drawn over the idle plate (only with frame `idle-00`). */
  eyes?: Eyes;
  /** Settle stretch on arrival at this pose (fraction of height, e.g. 0.03). */
  stretch?: number;
  /** A tiny code dip at the start of this step (stands in for a missing in-between frame). */
  dip?: boolean;
  /** A slow rise held through this step, then released (fraction of height): a giant lifting a foot. */
  lift?: number;
  /** A scene accent when this step starts (Giganto's stomp: the ground answers; arms that land up in a cheer, or pump). */
  accent?: 'stomp' | 'land' | 'pump';
}

export const PLATE = 'idle-00';

/** Blink chart in 60 Hz time: half 33 → closed 83 → half 50 → open (166 ms). */
export const BLINK = { half: 33, closed: 83, opening: 50, gap: 140, double: 0.15, min: 2600, max: 5500 } as const;
/** Reduced motion: a plain open/closed swap, 100 ms closed, every 4–6 s. */
export const BLINK_REDUCED = { closed: 100, min: 4000, max: 6000 } as const;
/** Glances every 6–11 s; the far look holds 700–1100 ms. */
export const GLANCE = { min: 6000, max: 11000, holdMin: 700, holdMax: 1100 } as const;

const between = (rand: Rand, a: number, b: number): number => a + (b - a) * rand();

/** One blink (15 % of the time a double blink with a 140 ms gap). */
export function blinkSteps(rand: Rand, reduced = false): Step[] {
  if (reduced) return [{ frame: PLATE, eyes: 'idle-04', ms: BLINK_REDUCED.closed }];
  const one: Step[] = [
    { frame: PLATE, eyes: 'idle-03', ms: BLINK.half },
    { frame: PLATE, eyes: 'idle-04', ms: BLINK.closed },
    { frame: PLATE, eyes: 'idle-05', ms: BLINK.opening },
  ];
  if (rand() >= BLINK.double) return one;
  return [...one, { frame: PLATE, ms: BLINK.gap }, ...one];
}

/** Delay until the next blink (ms). */
export function nextBlinkDelay(rand: Rand, reduced = false): number {
  return reduced ? between(rand, BLINK_REDUCED.min, BLINK_REDUCED.max) : between(rand, BLINK.min, BLINK.max);
}

export function nextGlanceDelay(rand: Rand): number {
  return between(rand, GLANCE.min, GLANCE.max);
}

/**
 * A glance: a blink (the eyes change direction under the lid), the near look,
 * a held far look, back. The stage tier has no near frame: a 50 ms code dip
 * stands in for it.
 */
export function glanceSteps(rand: Rand, tier: 'corner' | 'stage'): Step[] {
  const hold = Math.round(between(rand, GLANCE.holdMin, GLANCE.holdMax));
  const blink = blinkSteps(() => 1);
  if (tier === 'stage') {
    return [...blink, { frame: 'idle-02', ms: hold, dip: true }, { frame: PLATE, ms: 0, dip: true }];
  }
  return [...blink, { frame: 'idle-01', ms: 50 }, { frame: 'idle-02', ms: hold }, { frame: 'idle-01', ms: 66 }];
}

/**
 * The way into a pose that starts from the idle plate: half lid, closed lid,
 * then the pose's own first frame (its eyes open on a new pose). 116 ms,
 * during which the anticipation squash plays.
 */
export const LEAD_IN: readonly Step[] = [
  { frame: PLATE, eyes: 'idle-03', ms: BLINK.half },
  { frame: PLATE, eyes: 'idle-04', ms: BLINK.closed },
];

/** The way back to the plate from a pose whose eyes differ (celebration): closed, half, open. */
export const BLINK_OUT: readonly Step[] = [
  { frame: PLATE, eyes: 'idle-04', ms: 50 },
  { frame: PLATE, eyes: 'idle-05', ms: 50 },
];

/** Celebration's held happy pose. */
export const JOY_FRAME = 'celebration-31';
/** Default hold of the happy pose after a celebration (ms). */
export const JOY_HOLD = 2200;

/** Corner tier wave (encouragement): the arm rises, waves twice, settles (≈ 760 ms). */
export const WAVE: readonly Step[] = [
  { frame: 'encouragement-16', ms: 50 },
  { frame: 'encouragement-17', ms: 66 },
  { frame: 'encouragement-18', ms: 50 },
  { frame: 'encouragement-19', ms: 83, stretch: 0.03 },
  { frame: 'encouragement-20', ms: 83 },
  { frame: 'encouragement-21', ms: 83 },
  { frame: 'encouragement-20', ms: 83 },
  { frame: 'encouragement-21', ms: 83 },
  { frame: 'encouragement-22', ms: 66 },
  { frame: 'encouragement-23', ms: 100 },
];

/** Stage tier wave (key poses only), a little slower: she is large on screen. */
export const STAGE_WAVE: readonly Step[] = [
  { frame: 'encouragement-16', ms: 66 },
  { frame: 'encouragement-18', ms: 83 },
  { frame: 'encouragement-19', ms: 100, stretch: 0.03 },
  { frame: 'encouragement-20', ms: 100 },
  { frame: 'encouragement-21', ms: 100 },
  { frame: 'encouragement-20', ms: 100 },
  { frame: 'encouragement-21', ms: 100 },
  { frame: 'encouragement-22', ms: 133 },
];

/** Celebration: fists rise fast, the arms-up pose lands with a stretch, three pumps, the happy pose holds. */
export const CELEBRATION: readonly Step[] = [
  { frame: 'celebration-24', ms: 50 },
  { frame: 'celebration-25', ms: 50 },
  { frame: 'celebration-26', ms: 66 },
  { frame: 'celebration-27', ms: 50 },
  { frame: 'celebration-28', ms: 130, stretch: 0.06 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-28', ms: 83 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-28', ms: 83 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-28', ms: 83 },
  { frame: 'celebration-30', ms: 100 },
];

/** A cheer again from the held happy pose (a repeated celebration): straight to arms up. */
export const RECHEER: readonly Step[] = [
  { frame: 'celebration-27', ms: 50 },
  { frame: 'celebration-28', ms: 130, stretch: 0.05 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-28', ms: 83 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-30', ms: 100 },
];

/** Drawing attention: she looks at the board, watches a moment, looks back. */
export const DRAWING: readonly Step[] = [
  { frame: 'drawing-08', ms: 66 },
  { frame: 'drawing-09', ms: 83 },
  { frame: 'drawing-10', ms: 520 },
  { frame: 'drawing-11', ms: 66 },
  { frame: 'drawing-12', ms: 66 },
  { frame: 'drawing-13', ms: 50 },
  { frame: 'drawing-14', ms: 66 },
  { frame: 'drawing-15', ms: 100 },
];

// ---------------------------------------------------------------------------
// Painted breakdowns and the awe pose (§2.1 C2, §4b A1/A6; piloted on Miłka, then all five).
// A friend that has every frame of a C2 chart plays it; otherwise the C1
// chart above. `has` answers for the friend and tier at hand (loaded frames).

export type Has = (frame: string) => boolean;

/** Breakdown frame names (tools/art/v3.py EXTRA_GROUPS). */
export const W_A = 'wave-a';
export const W_B = 'wave-b';
export const W_C = 'wave-c';
export const C_A = 'cel-a';
export const C_B = 'cel-b';
export const C_C = 'cel-c';
export const C_D = 'cel-d';
/** Half-open smile on the idle pose: between the plate and an open-mouth pose, both ways. */
export const M_A = 'mouth-a';
export const AWE_1 = 'awe-1';
export const AWE_2 = 'awe-2';

/** Wave with breakdowns (§2.1 C2): 16 → W-a → 17 → 18 → W-b → 19 … 22 → W-c → 23. */
export const WAVE_C2: readonly Step[] = [
  { frame: 'encouragement-16', ms: 50 },
  { frame: W_A, ms: 33 },
  { frame: 'encouragement-17', ms: 50 },
  { frame: 'encouragement-18', ms: 50 },
  { frame: W_B, ms: 33 },
  { frame: 'encouragement-19', ms: 66, stretch: 0.03 },
  { frame: 'encouragement-20', ms: 83 },
  { frame: 'encouragement-21', ms: 83 },
  { frame: 'encouragement-20', ms: 83 },
  { frame: 'encouragement-21', ms: 83 },
  { frame: 'encouragement-22', ms: 66 },
  { frame: W_C, ms: 50 },
  { frame: 'encouragement-23', ms: 100 },
];

/** Stage wave with breakdowns: the stage has no 17 or 23, so W-a bridges 16 → 18 and W-c ends it. */
export const STAGE_WAVE_C2: readonly Step[] = [
  { frame: 'encouragement-16', ms: 66 },
  { frame: W_A, ms: 33 },
  { frame: 'encouragement-18', ms: 66 },
  { frame: W_B, ms: 33 },
  { frame: 'encouragement-19', ms: 100, stretch: 0.03 },
  { frame: 'encouragement-20', ms: 100 },
  { frame: 'encouragement-21', ms: 100 },
  { frame: 'encouragement-20', ms: 100 },
  { frame: 'encouragement-21', ms: 100 },
  { frame: 'encouragement-22', ms: 100 },
  { frame: W_C, ms: 66 },
];

/**
 * Celebration with breakdowns (§2.1 C2): the anticipation crouch, the smear
 * on the way up, the arms-up pose with three pumps, arms down past rest.
 */
export const CELEBRATION_C2: readonly Step[] = [
  { frame: C_A, ms: 100 },
  { frame: 'celebration-24', ms: 33 },
  { frame: 'celebration-25', ms: 33 },
  { frame: 'celebration-26', ms: 50 },
  { frame: C_B, ms: 33 },
  { frame: 'celebration-27', ms: 33 },
  { frame: 'celebration-28', ms: 130, stretch: 0.06 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-28', ms: 83 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-28', ms: 83 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-28', ms: 83 },
  { frame: C_C, ms: 50 },
  { frame: C_D, ms: 66 },
  { frame: 'celebration-30', ms: 83 },
];

/** A cheer again from the held pose, with breakdowns: 26 → C-b → 27 → 28 (the addendum's "caught"). */
export const RECHEER_C2: readonly Step[] = [
  { frame: 'celebration-26', ms: 33 },
  { frame: C_B, ms: 33 },
  { frame: 'celebration-27', ms: 33 },
  { frame: 'celebration-28', ms: 130, stretch: 0.05 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-28', ms: 83 },
  { frame: 'celebration-29', ms: 83 },
  { frame: 'celebration-28', ms: 83 },
  { frame: C_C, ms: 50 },
  { frame: C_D, ms: 66 },
  { frame: 'celebration-30', ms: 83 },
];

/** Arms down from the cheer (cutting a celebration short, e.g. into awe). */
export const ARMS_DOWN: readonly Step[] = [{ frame: 'celebration-30', ms: 100 }];
export const ARMS_DOWN_C2: readonly Step[] = [
  { frame: C_C, ms: 50 },
  { frame: C_D, ms: 66 },
  { frame: 'celebration-30', ms: 83 },
];

/** Frames of the celebration with the arms up (a cut from them comes down through ARMS_DOWN). */
export const ARMS_UP: ReadonlySet<string> = new Set(['celebration-26', 'celebration-27', 'celebration-28', 'celebration-29', C_B]);

const every = (steps: readonly Step[], has: Has): boolean => steps.every((s) => has(s.frame));
const pick = (c2: readonly Step[], c1: readonly Step[], has: Has): Step[] => (every(c2, has) ? c2 : c1).map((s) => ({ ...s }));

/** M-a before an open-mouth pose when coming from the plate (if the friend has it). */
export function mouthIn(steps: Step[], has: Has): Step[] {
  return has(M_A) ? [{ frame: M_A, ms: 33 }, ...steps] : steps;
}

/**
 * Where the other friends' wave breakdowns sit (owner, 6 December 2026: the
 * pilot for all five). Each friend's arm travels between different V3 frames,
 * so each breakdown names the frame it follows (art/prompts/jobs-trailer-friends.json):
 * Bill and Mazu drop the arm at 21 → 22, Rocky at 22 → 23; Mazu's and
 * Giganto's raise is one big move (16 → 17, 19 → 20), so it gets both W-a and
 * W-b. Miłka (Tiny) keeps her hand-timed WAVE_C2 / STAGE_WAVE_C2.
 */
export const WAVE_PLACES: Partial<Record<string, readonly (readonly [frame: string, after: number])[]>> = {
  bill: [[W_A, 16], [W_B, 18], [W_C, 21]],
  mazu: [[W_A, 16], [W_B, 16], [W_C, 21]],
  rocky: [[W_A, 16], [W_B, 18], [W_C, 22]],
  giganto: [[W_A, 19], [W_B, 19], [W_C, 21]],
};

const frameNo = (frame: string): number => Number(frame.slice(frame.lastIndexOf('-') + 1));

/**
 * A wave with breakdowns placed for one friend: each goes after the first
 * forward step out of its frame (21 → 22, not the wave's 21 → 20), or at the
 * end when the chart ends on that frame (the stage tier has no 17 or 23).
 * Like the pilot's chart, an in-between is 33 ms and takes 16 ms from the
 * pose it leads into; one that ends the chart holds 66 ms.
 */
export function placeBreakdowns(base: readonly Step[], places: readonly (readonly [string, number])[]): Step[] {
  const out: Step[] = [];
  const left = [...places];
  let trim = false;
  base.forEach((s, i) => {
    out.push({ ...s, ms: trim ? Math.max(33, s.ms - 16) : s.ms });
    trim = false;
    const next = base[i + 1];
    if (next && frameNo(next.frame) <= frameNo(s.frame)) return;
    const here = left.filter(([, after]) => after === frameNo(s.frame));
    for (const p of here) left.splice(left.indexOf(p), 1);
    for (const [frame] of here) out.push({ frame, ms: next ? 33 : 66 });
    trim = here.length > 0;
  });
  return out;
}

/** Wave chart for a friend: C2 when she has every breakdown, M-a first when it starts from the plate. */
export function waveChart(has: Has, tier: 'corner' | 'stage', fromPlate: boolean, id = 'tiny'): Step[] {
  const places = WAVE_PLACES[id];
  const base = tier === 'stage' ? STAGE_WAVE : WAVE;
  const c2 = places ? placeBreakdowns(base, places) : tier === 'stage' ? STAGE_WAVE_C2 : WAVE_C2;
  const steps = pick(c2, base, has);
  return fromPlate ? mouthIn(steps, has) : steps;
}

export function celebrationChart(has: Has): Step[] {
  return pick(CELEBRATION_C2, CELEBRATION, has);
}

export function recheerChart(has: Has): Step[] {
  return pick(RECHEER_C2, RECHEER, has);
}

/** From an arms-up celebration frame down to `celebration-30`. */
export function armsDown(has: Has): Step[] {
  return pick(ARMS_DOWN_C2, ARMS_DOWN, has);
}

/** The way back to the plate from the held happy pose: mouth half-closed (M-a), then a blink onto the plate. */
export function joyOut(has: Has): Step[] {
  return has(M_A) ? [{ frame: M_A, ms: 50 }, ...BLINK_OUT] : [...BLINK_OUT];
}

/**
 * Awe (§4b A6, addendum §2): receiving the gift. In: a blink from the plate
 * (her eyes turn up under the lid) or a soft dip from another pose; awe-1
 * (looking up, hands together) 350 ms; a delighted inhale to awe-2 (450 ms,
 * a small lift) and back; awe-1 held with breath, with a smaller inhale every
 * 2.6–3.8 s so a long hold is never a still. The chart's in + hold last
 * `holdMs` (at least the in and one inhale); then a blink back onto the plate.
 * Without awe frames: the held content smile (`celebration-31`), then back to
 * the plate the way the celebration ends.
 */
export const AWE = { in: 350, inhale: 450, again: 380, min: 2600, max: 3800, lift: 0.015 } as const;

export function aweChart(has: Has, holdMs: number, rand: Rand, fromPlate: boolean): Step[] {
  if (!has(AWE_1) || !has(AWE_2)) {
    const lead = fromPlate ? [...LEAD_IN] : [];
    const hold = Math.max(400, Math.round(holdMs - chartDuration(lead)));
    return [...lead, { frame: JOY_FRAME, ms: hold }, ...joyOut(has)];
  }
  const lead: Step[] = fromPlate ? [...LEAD_IN] : [];
  const body: Step[] = [
    { frame: AWE_1, ms: AWE.in, dip: !fromPlate },
    { frame: AWE_2, ms: AWE.inhale, stretch: AWE.lift },
  ];
  const total = Math.max(holdMs, chartDuration(lead) + chartDuration(body) + 300);
  let left = total - chartDuration(lead) - chartDuration(body);
  // Held awe-1 with a smaller inhale every so often; the last hold takes the rest.
  for (;;) {
    const wait = Math.round(between(rand, AWE.min, AWE.max));
    if (left < wait + AWE.again + 600) {
      body.push({ frame: AWE_1, ms: Math.round(left) });
      break;
    }
    body.push({ frame: AWE_1, ms: wait }, { frame: AWE_2, ms: AWE.again, stretch: AWE.lift * 0.6 });
    left -= wait + AWE.again;
  }
  return [...lead, ...body, ...BLINK_OUT];
}

/** Mouth frames by opening: closed, half, open (and a round "o" for variety). */
const MOUTH = ['talk-32', 'talk-33', 'talk-34'] as const;
const MOUTH_ROUND = 'talk-35';
export const TALK_TICK = 66;

/**
 * Mouth poses for `ms` of speech. With a loudness envelope (0..1 sampled
 * every 66 ms) the mouth follows it in three levels; without one, syllables
 * of 2–3 ticks with short closures between words. Always ends closed.
 */
export function talkSteps(ms: number, rand: Rand, envelope?: readonly number[]): Step[] {
  const ticks = Math.max(3, Math.round(ms / TALK_TICK));
  const levels: number[] = [];
  if (envelope && envelope.length > 0) {
    for (let i = 0; i < ticks; i++) {
      const v = envelope[Math.min(envelope.length - 1, i)] ?? 0;
      levels.push(v < 0.15 ? 0 : v < 0.5 ? 1 : 2);
    }
  } else {
    while (levels.length < ticks) {
      // A syllable: half, open (held 1–2 ticks), sometimes half on the way out.
      levels.push(1, 2);
      if (rand() < 0.5) levels.push(2);
      if (rand() < 0.4) levels.push(1);
      if (rand() < 0.3) levels.push(0, 0); // a word gap
    }
    levels.length = ticks;
  }
  const steps: Step[] = [];
  for (const level of [...levels, 0]) {
    const prev = steps[steps.length - 1];
    let frame: string = MOUTH[level as 0 | 1 | 2];
    if (level === 2 && rand() < 0.25) frame = MOUTH_ROUND;
    if (prev && prev.frame === frame) prev.ms += TALK_TICK;
    else steps.push({ frame, ms: TALK_TICK });
  }
  return steps;
}

/** Total duration of a chart (ms). */
export function chartDuration(steps: readonly Step[]): number {
  return steps.reduce((a, s) => a + s.ms, 0);
}

/** Index of the step showing at `elapsed` ms, or -1 once the chart is over. */
export function stepAt(steps: readonly Step[], elapsed: number): number {
  let t = Math.max(0, elapsed);
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i] as Step;
    if (t < s.ms) return i;
    t -= s.ms;
  }
  return -1;
}

/** Start time (ms into the chart) of step `index`. */
export function stepStart(steps: readonly Step[], index: number): number {
  let t = 0;
  for (let i = 0; i < index && i < steps.length; i++) t += (steps[i] as Step).ms;
  return t;
}

// ---------------------------------------------------------------------------
// Ambient and accent motion (fractions of the resting scale; radians)

export const BREATH_PERIOD = 3400;
export const LEAN_PERIOD = 5300;
export const LEAN_MAX = (0.4 * Math.PI) / 180;

/** Breath about the pinned base: scaleY 1 → 1.012, scaleX 1 → 0.995 (sine). */
export function breath(t: number): { x: number; y: number } {
  const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / BREATH_PERIOD);
  return { x: -0.005 * k, y: 0.012 * k };
}

/**
 * Slow lean (±0.4°, 5.3 s, never in step with the breath), limited to
 * [lo, hi] radians so the cut edge never lifts into view: the lean is a sine
 * centred between the limits, so it stays smooth when they are uneven.
 */
export function lean(t: number, lo = -LEAN_MAX, hi = LEAN_MAX): number {
  const a = Math.max(-LEAN_MAX, Math.min(0, lo));
  const b = Math.min(LEAN_MAX, Math.max(0, hi));
  return (a + b) / 2 + ((b - a) / 2) * Math.sin((2 * Math.PI * t) / LEAN_PERIOD);
}

/**
 * The lean limits for a bust pinned at its base: rotating about an origin at
 * `originX` of its `width` lifts one side of the base by width·sin θ. `margin`
 * is how far (px) the base may rise before it shows.
 */
export function leanLimits(originX: number, width: number, margin: number): { lo: number; hi: number } {
  const lift = (arm: number): number => (arm <= 0.5 ? LEAN_MAX : Math.asin(Math.min(1, Math.max(0, margin) / arm)));
  return { lo: -lift((1 - originX) * width), hi: lift(originX * width) };
}

/** Anticipation: squash 4 % in 80 ms (ease-out), hold to `holdMs`, release in 120 ms. Negative = squash. */
export const ANTICIPATION = { depth: 0.04, down: 80, release: 120 } as const;

export function anticipation(t: number, holdMs: number = ANTICIPATION.down, depth: number = ANTICIPATION.depth): number {
  const { down, release } = ANTICIPATION;
  if (t <= 0) return 0;
  if (t < down) {
    const u = t / down;
    return -depth * (1 - (1 - u) * (1 - u));
  }
  const hold = Math.max(down, holdMs);
  if (t < hold) return -depth;
  const u = (t - hold) / release;
  if (u >= 1) return 0;
  return -depth * (1 - u * u * (3 - 2 * u));
}

/** Settle stretch: the spring's impulse (ζ 0.5, 3.2 Hz) scaled so its peak is `amount`; 0 at 0 and after 260 ms. */
export const SETTLE_MS = 260;
const SETTLE_ZETA = 0.5;
const SETTLE_FREQ = 3.2;
const settleVelocity = (t: number): number => (spring(t + 0.0005, SETTLE_ZETA, SETTLE_FREQ) - spring(Math.max(0, t - 0.0005), SETTLE_ZETA, SETTLE_FREQ)) / 0.001;
const SETTLE_PEAK = (() => {
  let peak = 0;
  for (let t = 0; t < SETTLE_MS / 1000; t += 0.001) peak = Math.max(peak, settleVelocity(t));
  return peak;
})();

export function settle(t: number, amount: number): number {
  if (t <= 0 || t >= SETTLE_MS) return 0;
  const v = settleVelocity(t / 1000) / SETTLE_PEAK;
  // Taper the last ringing to exactly 0 so the end never snaps.
  const u = Math.min(1, Math.max(0, (t / SETTLE_MS - 0.7) / 0.3));
  return amount * v * (1 - u * u * (3 - 2 * u));
}

/** Code dip standing in for a missing in-between frame: scaleY −0.6 % over 50 ms. */
export function dip(t: number): number {
  if (t <= 0 || t >= 50) return 0;
  return -0.006 * Math.sin((Math.PI * t) / 50);
}

/** Smooth approach of a 0..1 weight toward its target: rises over `upMs`, falls over `downMs`. */
export function approach(w: number, target: number, dt: number, upMs = 400, downMs = 150): number {
  if (target > w) return Math.min(target, w + dt / upMs);
  return Math.max(target, w - dt / downMs);
}

/** Smoothstep easing of a linear 0..1 weight (no kink where it starts or ends). */
export function ease(w: number): number {
  const u = Math.min(1, Math.max(0, w));
  return u * u * (3 - 2 * u);
}

// ---------------------------------------------------------------------------
// Temperament: how a friend moves through the same painted frames (owner,
// 6 December 2026). Without breakdown art the joy is carried by timing and
// code accents alone: a wind-up before the cheer, the landing of the arms,
// a beat on every pump, happy bounces on the held smile, and, at the gift, a
// look at it before the smile. The default leaves a friend exactly as before.

export interface Temperament {
  /** Chart time multiplier for the C1 cheer (< 1 is quicker). */
  tempo: number;
  /** Anticipation hold before the cheer (ms) and its depth (fraction of height). */
  windup: number;
  squash: number;
  /** Settle stretch when the arms land up, and on each later pump. */
  land: number;
  pump: number;
  /** Happy bounces at the start of the held smile: count, spacing (ms), size. */
  bounces: number;
  bounceMs: number;
  bounce: number;
  /** At the gift: look at it (drawing-09 → 10) and breathe in, then smile. */
  look: boolean;
  /** Sparkles around the head when the arms land: count, speed scale, tint. */
  sparkles: number;
  spark: number;
  tint: number;
  /** Instead of a cheer: a look over the board and one heavy stomp (stompChart). */
  stomp?: boolean;
  /** Instead of a wave: one slow raised hand, held (greetChart). */
  greet?: boolean;
}

export const TEMPER_DEFAULT: Temperament = {
  tempo: 1,
  windup: 80,
  squash: ANTICIPATION.depth,
  land: 0.06,
  pump: 0,
  bounces: 0,
  bounceMs: 0,
  bounce: 0,
  look: false,
  sparkles: 0,
  spark: 1,
  tint: 0xfff2b0,
};

/**
 * Mazu: quick and bright, a snappy wind-up and three springy bounces.
 * Rocky: big and bold, a deep wind-up, a heavy landing, the longest pumps.
 * Bill: gentle, a slower rise, one soft bounce, a few slow sparkles.
 * Giganto: no cheer at all. An enigmatic giant with a minimal range: he looks
 * over the board, lifts and stomps once (the scene shakes the ground), and
 * holds a closed smile; at the gift he only looks (owner, 7 December 2026,
 * docs/TRAILER_POLISH.md decision 10).
 */
export const TEMPERS: Partial<Record<string, Temperament>> = {
  mazu: { tempo: 0.88, windup: 120, squash: 0.055, land: 0.075, pump: 0.028, bounces: 3, bounceMs: 230, bounce: 0.022, look: true, sparkles: 10, spark: 1.1, tint: 0xfff2b0 },
  rocky: { tempo: 1, windup: 180, squash: 0.075, land: 0.095, pump: 0.038, bounces: 2, bounceMs: 320, bounce: 0.032, look: true, sparkles: 14, spark: 1.35, tint: 0xffd98a },
  bill: { tempo: 1.18, windup: 160, squash: 0.035, land: 0.045, pump: 0.016, bounces: 1, bounceMs: 480, bounce: 0.018, look: true, sparkles: 6, spark: 0.7, tint: 0xf4ffd0 },
  giganto: { tempo: 1, windup: 80, squash: 0, land: 0, pump: 0, bounces: 0, bounceMs: 0, bounce: 0, look: true, sparkles: 0, spark: 1, tint: 0xfff2b0, stomp: true, greet: true },
};

/**
 * Giganto's answer to a solved maze, in place of the cheer (TRAILER_POLISH.md
 * decision 10): he turns to the board and studies it (drawing-09 → 10, a slow
 * breath in), turns back (11), rises onto the closed smile as he lifts a foot,
 * and stomps: a hard squash that rings out, and the scene's ground shake on
 * the same frame. The stomp lands about 0.75 s after the solve, before the
 * treasure performs (1.2 s), so the ground seems to wake it. Null without the frames.
 */
export const STOMP = { look: 420, lift: 260, rise: 0.025, land: -0.07 } as const;
export function stompChart(has: Has): Step[] | null {
  if (![LOOK_IN, LOOK, LOOK_OUT, JOY_FRAME].every(has)) return null;
  return [
    { frame: LOOK_IN, ms: 66, dip: true },
    { frame: LOOK, ms: STOMP.look, stretch: 0.01 },
    { frame: LOOK_OUT, ms: 66 },
    { frame: JOY_FRAME, ms: STOMP.lift, lift: STOMP.rise },
    { frame: JOY_FRAME, ms: 300, stretch: STOMP.land, accent: 'stomp' },
  ];
}

/**
 * Giganto's greeting, in place of the wave (owner, 7 December 2026, decision
 * 12): the giant acknowledges you. The jaw opens once, the hand rises slowly
 * (a breath in on 19), holds up, makes one unhurried beat (20 → 21) and goes
 * down: about 2 s, where the small friends wave twice in 0.8 s. The stage tier
 * has no 17 or 23; their time goes to their neighbours. Null without the V3 frames.
 */
export const GREET = { press: 0.02, pressMs: 160, breath: 0.012, hold: 0.01 } as const;
export function greetChart(has: Has, tier: 'corner' | 'stage', fromPlate: boolean): Step[] | null {
  const corner = tier === 'corner';
  const steps: Step[] = [
    { frame: 'encouragement-16', ms: corner ? 120 : 220 },
    ...(corner ? [{ frame: 'encouragement-17', ms: 100 }] : []),
    { frame: 'encouragement-19', ms: 260, lift: GREET.breath },
    { frame: W_A, ms: 100 },
    { frame: W_B, ms: 120 },
    { frame: 'encouragement-20', ms: 420, stretch: GREET.hold },
    { frame: 'encouragement-21', ms: 360 },
    { frame: W_C, ms: 120 },
    { frame: 'encouragement-22', ms: corner ? 140 : 380 },
    ...(corner ? [{ frame: 'encouragement-23', ms: 240, stretch: GREET.hold }] : []),
  ];
  if (fromPlate && has(M_A)) steps.unshift({ frame: M_A, ms: 100 });
  // The painted breakdowns load a moment after him (stage-extra): until then their
  // time stays on the frame before, so it is the same slow greeting, never the quick wave.
  const out: Step[] = [];
  for (const st of steps) {
    if (has(st.frame)) out.push(st);
    else if ([W_A, W_B, W_C].includes(st.frame) && out.length) (out[out.length - 1] as Step).ms += st.ms;
    else return null;
  }
  return out;
}

/**
 * How a friend rises through her bush and sinks back into it (owner, 7
 * December 2026, decision 11, "the bush breathes her out"): a nearly
 * critically damped spring whose overshoot turns into a little stretch
 * (`amount`, motion.ts pinnedPopUp), and a sink of a 2.5 % settle squash
 * (110 ms) then `sinkMs` down, ease-in. Bigger and calmer friends are slower;
 * Giganto has no visible bounce at all.
 */
export interface Passage {
  zeta: number;
  /** Spring frequency (Hz) on the big quest stage and in the maze corner. */
  stageHz: number;
  cornerHz: number;
  amount: number;
  sinkMs: number;
}

export const PASSAGE_DEFAULT: Passage = { zeta: 0.8, stageHz: 0.95, cornerHz: 1.12, amount: 0.45, sinkMs: 360 };
const QUICK: Passage = { zeta: 0.76, stageHz: 1.05, cornerHz: 1.22, amount: 0.45, sinkMs: 360 };
export const PASSAGES: Partial<Record<string, Passage>> = {
  mazu: QUICK,
  rocky: QUICK,
  bill: { zeta: 0.84, stageHz: 0.88, cornerHz: 1.05, amount: 0.4, sinkMs: 410 },
  giganto: { zeta: 0.88, stageHz: 0.85, cornerHz: 0.88, amount: 0.25, sinkMs: 490 },
};
/** The settle squash before a friend sinks (fraction of height, ms). */
export const SINK_SETTLE = { depth: 0.02, ms: 130 } as const;
/** The bush parts this long before she rises; she rises this long after. */
export const BUSH_LEAD = 160;
/** The hello wave waits this long after she has arrived (never during the settle). */
export const WAVE_AFTER_ARRIVAL = 340;
/** From the second maze of a visit on, every passage runs at this pace (slightly brisker, still calm). */
export const PASSAGE_PACE = 0.92;

export function passageOf(id: string): Passage {
  return PASSAGES[id] ?? PASSAGE_DEFAULT;
}

export function temperOf(id: string): Temperament {
  return TEMPERS[id] ?? TEMPER_DEFAULT;
}

/** The C1 cheer in a friend's temperament: tempo, the landing, a beat on each later pump. */
export function temperCheer(steps: readonly Step[], t: Temperament): Step[] {
  let landed = false;
  return steps.map((s) => {
    const out: Step = { ...s, ms: Math.max(33, Math.round(s.ms * t.tempo)) };
    if (s.frame === 'celebration-28') {
      if (!landed) {
        out.stretch = t.land;
        landed = true;
      } else if (t.pump > 0) out.stretch = t.pump;
    }
    return out;
  });
}

/** The held smile, opened with the temperament's happy bounces; `holdMs` in all. */
export function joyHold(holdMs: number, t: Temperament): Step[] {
  const steps: Step[] = [];
  let left = holdMs;
  for (let i = 0; i < t.bounces && left > t.bounceMs + 300; i++) {
    steps.push({ frame: JOY_FRAME, ms: t.bounceMs, stretch: t.bounce * (1 - i * 0.25) });
    left -= t.bounceMs;
  }
  steps.push({ frame: JOY_FRAME, ms: Math.max(0, Math.round(left)) });
  return steps;
}

/** Frames of the look at the gift (the drawing reaction's watch). */
export const LOOK_IN = 'drawing-09';
export const LOOK = 'drawing-10';
export const LOOK_OUT = 'drawing-11';

/**
 * Awe without awe art, for a friend whose temperament looks: she turns to the
 * gift (09 → 10), breathes in at it (a lift on arrival and again midway), turns
 * back (11) and lands on the content smile with a bounce, held to the end.
 * About 55 % of the time on the gift, the rest smiling. Null when she cannot.
 */
export function lookChart(has: Has, holdMs: number, t: Temperament, fromPlate: boolean): Step[] | null {
  if (!t.look || ![LOOK_IN, LOOK, LOOK_OUT, JOY_FRAME].every(has)) return null;
  const lead = fromPlate ? [...LEAD_IN] : [];
  const total = Math.max(1400, holdMs - chartDuration(lead));
  const watch = Math.round(total * 0.55);
  const half = Math.round(watch / 2);
  const smile = total - 66 - watch - 66;
  return [
    ...lead,
    { frame: LOOK_IN, ms: 66, dip: !fromPlate },
    { frame: LOOK, ms: half, stretch: AWE.lift },
    { frame: LOOK, ms: watch - half, stretch: AWE.lift * 0.6 },
    { frame: LOOK_OUT, ms: 66 },
    ...joyHold(smile, { ...t, bounces: Math.min(1, t.bounces) }).map((s, i) => (i === 0 ? { ...s, dip: true } : s)),
    ...joyOut(has),
  ];
}
