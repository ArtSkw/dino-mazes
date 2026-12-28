/**
 * What a friend does on the bending picture beside a greeting (greetings.ts): she speaks, cheers, is glad for a
 * while, holds her breath at a gift. The same body she stands with, so nothing changes colour and nothing is
 * cut (author, 27 December 2026). Charts of `Beat`s, played by the actor like a greeting; talking is a function
 * of time, for it goes with the voice.
 */
import type { CharacterId } from '../domain/types';
import type { ArmAim, ArmPose } from './arm';
import { chartDuration } from './actorTiming';
import { ASSETS } from './assets';
import { at, step, type Still } from './greetings';
import { LIDS_PASS, PUPPET_BLINK, type Act, type Beat } from './puppet';

const DEG = Math.PI / 180;

export interface Reactions {
  /** Both arms go up. `up`: they are up already (another treasure): on from there. */
  cheer(up: boolean): Beat[];
  /** Glad for so long (ms), alive all the while; the arms come down in their own time. */
  joy(ms: number): Beat[];
  /** She looks up at the gift for so long (ms), with open eyes, then lets go. `raised`: her arms are still up from the cheer. */
  awe(ms: number, raised?: boolean): Beat[];
  /** How wide a loud word opens the mouth (`Beat.mouth`). */
  loudest: number;
  /** A jaw too heavy for every syllable: it goes with how strongly he speaks. Only the loudest word of a line opens it `further` (share), for about `ms` before and after, and never more than `most`. */
  heavy?: { further: number; ms: number; most: number };
  /** The body `s` seconds into what she says; `loud`: how strongly, smoothed (0..1). */
  speak(s: number, loud: number): Act;
  /** Beside the treasure board, where nobody cheers and nothing is heard: she looks in, glad; the treasure is home (she still looks at it when this starts); the child touched her. */
  board: { enter(): Beat[]; home(): Beat[]; answer(): Beat[] };
  /** Reduced motion: one pose each. */
  still: { celebration: Still; awe: Still; talk: Still };
}

/** One blink on the way, `slow` times her usual one. */
const blink = (slow: number, first: Partial<Beat> = {}): Beat[] => [
  step(PUPPET_BLINK.half * slow, { ...first, eyes: 'idle-03' }),
  step(PUPPET_BLINK.closed * slow, { eyes: 'idle-04' }),
  step(PUPPET_BLINK.opening * slow, { eyes: 'idle-05' }),
];
const laughing = { eyes: 'idle-04', laugh: true } as const;
type Palm = Required<Pick<ArmPose, 'up' | 'upper' | 'fore' | 'hand'>>;
/**
 * Her palms together high on her chest, elbows down, as a child does when something is too good to be true.
 * Where each forearm is painted for it (`palms` in arm.py), so elbows and hands close. `breath` (0..1) lifts
 * them. `open`: still the hands of the cheer, on their way down; they turn their edges to the child in passing.
 * `apart`: from rest and back to it they go round the outside, or they would pass through each other.
 */
const palms = (arm: Palm, other: Palm, quick: number) => (breath = 0, how?: 'open' | 'apart'): { arm: ArmAim; other: ArmAim } => {
  const one = (p: Palm): ArmAim => {
    const out = how === 'apart' ? 18 * Math.sign(p.fore) : 0;
    return { up: (p.up - out) * DEG, upper: p.upper - 0.03 * breath, fore: (p.fore + out * 0.4) * DEG, hand: p.hand * DEG, quick, ...(how === 'open' ? {} : { shape: 'palm' }) };
  };
  return { arm: one(arm), other: one(other) };
};
/** From laughing eyes to open ones, in one move. */
const opened = (first: Partial<Beat> = {}): Beat => step(LIDS_PASS, { ...first, eyes: 'idle-05' });

/** How far a mouth is open `since` the start of what is said, or `ahead` of that (ms); null: nothing is heard there. */
export type Lips = (since: number, ahead?: number) => number | null;
/** How strongly she speaks is the mouth, smoothed: it follows by this (ms). */
export const LOUD_MS = 160;
/** How long from now (ms) until the loudest word of a line, for who puts his weight on it. */
export function loudestIn(lips: Lips, since: number, ms: number): number {
  let [loud, most, at] = [0, 0, 0];
  for (let t = 0; t <= ms; t += 1000 / 60) {
    loud += ((lips(since, t) ?? 0) - loud) * (1 - Math.exp(-1000 / 60 / LOUD_MS));
    if (loud > most) [most, at] = [loud, t];
  }
  return at;
}

/** What a mouth says when no voice is heard (sound off): syllables, now and then a gap between two words. */
export function babble(ms: number, rand: () => number = Math.random): Lips {
  const said: Array<[at: number, ms: number, open: number]> = [];
  for (let t = 60; t < ms - 160; ) {
    const long = 130 + rand() * 90;
    said.push([t, long, 0.5 + rand() * 0.5]);
    t += long * 0.9 + (rand() < 0.25 ? 170 : 0);
  }
  return (since, ahead = 0) => {
    const t = since + ahead;
    return t > ms ? null : said.reduce((open, [from, long, how]) => (t > from && t < from + long ? Math.max(open, how * Math.sin((Math.PI * (t - from)) / long)) : open), 0);
  };
}

// ---------------------------------------------------------------------------
// Dudek: shy. One arm goes up, the other a little later. He laughs with his eyes shut.

const BILL_UP: ArmAim = { up: -112 * DEG, upper: 1.04, fore: 80 * DEG, lower: 1.06, hand: 4 * DEG, shape: 'open', behind: false, quick: 1.3 };
const BILL_OTHER: ArmAim = { up: 122 * DEG, fore: -76 * DEG, lower: 1.06, hand: -4 * DEG, shape: 'open', behind: false, quick: 1.3 };
/** Shy: slowly, and he holds on to them. */
const chest = palms({ up: 7.8, upper: 0.696, fore: 17.3, hand: 36 }, { up: -15.4, upper: 0.612, fore: -30.7, hand: -36 }, 0.9);
/** The forearm so many degrees to a side, the hand `more` times as far. */
const swung = (aim: ArmAim, deg: number, more = 1.3): ArmAim => ({ ...aim, fore: (aim.fore as number) + deg * DEG, hand: (aim.hand ?? 0) + deg * more * DEG });
/** `beats(i)` one after another for about `ms`, as long as there is room for `least` more; then what is left. */
function filled(ms: number, least: number, beats: (i: number) => Beat[], last: Partial<Beat>): Beat[] {
  const out: Beat[] = [];
  let left = ms;
  for (let i = 0; left > least; i++) {
    out.push(...beats(i));
    left = ms - chartDuration(out);
  }
  return [...out, step(Math.max(160, left), last)];
}

const bill: Reactions = {
  cheer(up) {
    const rise: Beat[] = [
      // Is it? It is! He gathers, small.
      step(150, { act: at(-1, { wide: 1, stretch: -0.09 }), bob: 0.03, arm: { up: 5 * DEG, fore: -7 * DEG }, other: { up: -4 * DEG, fore: 6 * DEG } }),
      step(80, { act: at(2, { wide: 1, stretch: 0.03 }), arm: { ...BILL_UP, fore: 12 * DEG }, mouth: 0.8 }),
      step(50, { act: at(3.5, { wide: 1, stretch: 0.06 }), arm: BILL_UP, mouth: 1.5 }),
      // The other a moment later, not as a second thought: both are seen going up.
      step(80, { other: { ...BILL_OTHER, fore: -14 * DEG } }),
      step(40, { eyes: 'idle-03', other: BILL_OTHER }),
      step(70, { ...laughing }),
      step(280, { ...laughing, act: at(-2, { stretch: 0.06, tilt: -3 * DEG }), other: BILL_OTHER, mouth: 2, bob: -0.05, accent: 'land' }),
    ];
    const again: Beat[] = [
      step(120, { act: at(0, { stretch: -0.05 }), mouth: 1.2, bob: 0.025, arm: { ...BILL_UP, up: -92 * DEG, fore: 66 * DEG }, other: { ...BILL_OTHER, up: 106 * DEG, fore: -74 * DEG } }),
      step(280, { ...laughing, act: at(3, { stretch: 0.06 }), arm: BILL_UP, other: BILL_OTHER, mouth: 2, bob: -0.05, accent: 'pump' }),
    ];
    return [
      ...(up ? again : rise),
      ...[1, -1, 1].map((side, i) => step(250, { ...laughing, act: at(side * 4, { stretch: 0.045, tilt: side * 4 * DEG }), arm: swung(BILL_UP, side * 9), other: swung(BILL_OTHER, side * 7), mouth: i % 2 ? 1.7 : 2, ...(i === 1 ? { accent: 'pump' as const } : {}) })),
    ];
  },
  joy(ms) {
    const down: Beat[] = [
      step(180, { ...laughing, act: at(1, { stretch: 0.03 }), arm: BILL_UP, other: BILL_OTHER, mouth: 1.6 }),
      // First the one that was late.
      opened({ other: { quick: 0.75 }, mouth: 1.2 }),
      step(320, { act: at(-2.5, { stretch: 0.02, tilt: -3 * DEG }) }),
      step(420, { arm: { quick: 0.75 }, mouth: 0.9 }),
      step(420, { act: at(2, { tilt: 2.5 * DEG }), mouth: 0.6 }),
    ];
    return [
      ...down,
      ...filled(ms - chartDuration(down), 900, (i) => {
        const side = i % 2 ? 1 : -1;
        const sway = { act: at(side * 2.4, { tilt: side * 2.5 * DEG, stretch: i % 3 === 1 ? 0.025 : 0.005 }), mouth: i % 3 === 1 ? 0.75 : 0.5 };
        return i % 2 ? [step(820, sway)] : [step(500, sway), ...blink(1.6)];
      }, { act: null, mouth: 0 }),
    ];
  },
  awe(ms, raised) {
    // Up at it, his palms together on his chest: they rise with the breath he takes.
    const up = (stretch: number, bend = 1): Act => at(bend, { eyeX: 0.05, sky: 0.18, wide: 1, stretch, tilt: -3 * DEG });
    const inn = [step(140, { act: up(0.02), ...chest(0, raised ? 'open' : 'apart'), mouth: 0.6 }), step(430, { act: up(0.06), ...chest(1), mouth: 1 })];
    return [
      ...inn,
      ...filled(ms - chartDuration(inn) - 480, 700, (i) => (i % 2 ? [...(i % 4 === 3 ? blink(1.2) : []), step(560, { act: up(0.06, 1.6), ...chest(1), mouth: 1 })] : [step(760, { act: up(0.035, 0.4), ...chest(), mouth: 0.85 })]), {}),
      step(130, { act: null, ...chest(0, 'apart') }),
      step(350, { arm: null, other: null, mouth: 0 }),
    ];
  },
  loudest: 1.15,
  // Not much: the head goes from side to side a little, and the neck rises with what is said louder.
  speak: (s, loud) => at(2.2 * Math.sin((2 * Math.PI * s) / 2.3), { tilt: 3 * DEG * Math.sin((2 * Math.PI * s) / 1.7 + 0.6), stretch: 0.035 * loud - 0.01, wide: 0.3 * loud }),
  board: {
    enter: () => [
      step(420, { act: at(-2, { wide: 0.5, stretch: 0.03 }), mouth: 0.5 }),
      step(900, { act: at(-3, { tilt: -4 * DEG, stretch: 0.01 }), mouth: 0.8 }),
      step(500, { act: at(1), mouth: 0.4 }),
      step(300, { act: null, mouth: 0 }),
    ],
    home: () => [
      step(130, { mouth: 0.8, ...chest(0, 'apart') }),
      step(330, { mouth: 1.1, ...chest() }),
      step(60, { eyes: 'idle-03' }),
      step(620, { ...laughing, act: at(-3, { tilt: -5 * DEG, stretch: 0.02 }), mouth: 1.3 }),
      opened(),
      step(420, { act: at(-1.5, { tilt: -2 * DEG, stretch: 0.02 }), ...chest(1), mouth: 1 }),
      step(130, { act: at(1.5, { tilt: 2 * DEG }), ...chest(0, 'apart'), mouth: 0.8 }),
      step(520, { arm: { quick: 0.8 }, other: { quick: 0.8 }, mouth: 0.6 }),
      step(300, { act: null, mouth: 0 }),
    ],
    // Oh, me? He draws his neck in, shuts his eyes and smiles.
    answer: () => [
      step(190, { act: at(0, { wide: 1, stretch: 0.04 }), mouth: 0.3 }),
      step(60, { eyes: 'idle-03', act: at(-3.5, { tilt: -6 * DEG, stretch: -0.07 }) }),
      step(560, { ...laughing, mouth: 0.9, arm: { up: -5 * DEG, fore: 15 * DEG, hand: 10 * DEG } }),
      opened({ act: at(-1.5, { tilt: -2 * DEG, stretch: 0.02 }), arm: null }),
      step(420, { mouth: 0.5 }),
      step(260, { act: null, mouth: 0 }),
    ],
  },
  still: {
    celebration: { arm: BILL_UP, other: BILL_OTHER, mouth: 2, laugh: true },
    awe: { ...chest(), mouth: 1, pose: { eyeX: 0.05, eyeY: -0.18, iris: 0.1, stretch: 0.05 } },
    talk: { mouth: 1 },
  },
};

// ---------------------------------------------------------------------------
// Miłka: she floats. Her arms come up like something under water, her eyes close, she beams; long after it she still hums.

const TINY_CHEER: ArmAim = { up: -62 * DEG, upper: 0.8, fore: 100 * DEG, lower: 0.86, shape: 'open', behind: false };
const TINY_OTHER: ArmAim = { up: 34 * DEG, upper: 0.97, fore: -90 * DEG, lower: 0.84, shape: 'open', behind: false };
/** The beak is in the way of this hand: the wrist leads it under and out, there it opens, and only then it floats up beside the beak; and so down again. */
const TINY_PAST: ArmAim = { up: 22 * DEG, upper: 1.06, fore: -88 * DEG, lower: 0.5, hand: -45 * DEG, shape: 'open', behind: false, quick: 1.1 };
const rippled = (deg: number): { arm: ArmAim; other: ArmAim } => ({
  arm: { ...swung(TINY_CHEER, deg * 0.45, 2), fingers: deg * 0.8 * DEG },
  // (Hardly at all toward the beak.)
  other: { ...swung(TINY_OTHER, deg * (deg > 0 ? 0.1 : 0.4), 2), fingers: deg * (deg > 0 ? 0.3 : 0.8) * DEG },
});
/** Under her beak, softly, the fingers laced. */
const folded = palms({ up: 29.7, upper: 0.762, fore: 28.6, hand: 30 }, { up: -14.8, upper: 0.772, fore: -34.7, hand: -30 }, 1.15);

const tiny: Reactions = {
  cheer(up) {
    const rise: Beat[] = [
      step(210, { act: at(0.5, { wide: 1, stretch: -0.06 }), bob: 0.02, arm: { up: 4 * DEG, fore: -6 * DEG }, other: { up: -2 * DEG, fore: 8 * DEG, hand: -30 * DEG } }),
      step(120, { act: at(2, { wide: 1, stretch: 0.03, tilt: 4 * DEG }), arm: { ...TINY_CHEER, fore: 14 * DEG }, other: { ...TINY_PAST, fore: -22 * DEG }, mouth: 0.8 }),
      step(90, { other: TINY_PAST, mouth: 1.4 }),
      step(60, { eyes: 'idle-03', arm: TINY_CHEER }),
      step(110, { ...laughing, mouth: 2, bob: -0.035, accent: 'land' }),
      step(320, { ...laughing, act: at(0.5, { tilt: 3 * DEG, stretch: 0.05 }), other: TINY_OTHER }),
    ];
    const again: Beat[] = [
      step(170, { act: at(0, { stretch: -0.04 }), arm: { ...TINY_CHEER, up: -42 * DEG }, other: { ...TINY_OTHER, up: 44 * DEG }, mouth: 1.4 }),
      step(60, { eyes: 'idle-03', arm: TINY_CHEER, other: TINY_OTHER }),
      step(380, { ...laughing, act: at(-2, { stretch: 0.05 }), mouth: 2, bob: -0.03, accent: 'pump' }),
    ];
    return [
      ...(up ? again : rise),
      ...[1, -1, 1].map((side, i) => step(340, { ...laughing, ...rippled(side * 15), act: at(side * 2.6, { tilt: side * 5 * DEG, stretch: 0.04 }), mouth: i % 2 ? 1.7 : 2, ...(i === 1 ? { accent: 'pump' as const } : {}) })),
    ];
  },
  joy(ms) {
    const down: Beat[] = [
      step(260, { ...laughing, ...rippled(-10), act: at(-1, { tilt: -3 * DEG, stretch: 0.03 }), mouth: 1.6 }),
      opened({ mouth: 1.2 }),
      // Down as they came up: they sink.
      step(240, { act: at(2.5, { tilt: 4 * DEG, wide: 0.4, stretch: 0.02 }), arm: { quick: 0.62 }, other: TINY_PAST, mouth: 1 }),
      step(150, { other: { ...TINY_PAST, fore: -22 * DEG } }),
      step(500, { other: { quick: 0.62 }, mouth: 0.85 }),
    ];
    return [
      ...down,
      ...filled(ms - chartDuration(down), 1000, (i) => {
        const side = i % 2 ? 1 : -1;
        const hum = { act: at(side * 2.2, { tilt: side * 4.5 * DEG, eyeX: side * 0.05, eyeY: -0.05, stretch: 0.02 }), mouth: i % 2 ? 0.6 : 0.85 };
        return i % 2 ? [step(620, hum), ...blink(2)] : [step(880, hum)];
      }, { act: null, mouth: 0 }),
    ];
  },
  awe(ms, raised) {
    const up = (stretch: number, tilt = -3): Act => at(-1, { eyeX: 0.08, sky: 0.2, wide: 1, stretch, tilt: tilt * DEG });
    const inn = [
      ...(raised
        ? [step(115, { act: up(0.03, 3), arm: folded(0, 'open').arm, other: TINY_PAST, mouth: 0.9 }), step(70, { arm: folded().arm, other: folded(0, 'apart').other })]
        : [step(130, { act: up(0.02), ...folded(0, 'apart'), mouth: 0.4 })]),
      step(560, { act: up(0.05), ...folded(1), mouth: 0.9 }),
    ];
    return [
      ...inn,
      ...filled(ms - chartDuration(inn) - 540, 900, (i) => (i % 2 ? [...blink(1.6), step(640, { act: up(0.05, -4.5), ...folded(1), mouth: 0.9 })] : [step(900, { act: up(0.025, -1.5), ...folded(), mouth: 0.6 })]), {}),
      step(150, { act: null, ...folded(0, 'apart') }),
      step(390, { arm: null, other: null, mouth: 0 }),
    ];
  },
  loudest: 1.2,
  // As if to a tune: the great head goes from side to side, and the eyes drift.
  speak: (s, loud) => at(1.8 * Math.sin((2 * Math.PI * s) / 2.9), { tilt: 4 * DEG * Math.sin((2 * Math.PI * s) / 2.9 - 0.5), eyeX: 0.03 * Math.sin((2 * Math.PI * s) / 3.7), eyeY: -0.02, stretch: 0.03 * loud, wide: 0.4 * loud }),
  board: {
    enter: () => [step(500, { act: at(-1.5, { tilt: -3 * DEG, wide: 0.6, stretch: 0.03 }), mouth: 0.6 }), step(900, { act: at(1.5, { tilt: 4 * DEG, stretch: 0.01 }), mouth: 0.8 }), step(480, { act: at(0), mouth: 0.4 }), step(300, { act: null, mouth: 0 })],
    home: () => [
      step(150, { mouth: 0.7, ...folded(0, 'apart') }),
      step(380, { mouth: 1, ...folded() }),
      step(70, { eyes: 'idle-03' }),
      step(760, { ...laughing, act: at(-2, { tilt: -5 * DEG, stretch: 0.03 }), mouth: 1.4 }),
      opened(),
      step(460, { act: at(-1, { tilt: -3 * DEG, stretch: 0.03 }), ...folded(1), mouth: 1 }),
      step(150, { act: at(1, { tilt: 3 * DEG }), ...folded(0, 'apart'), mouth: 0.8 }),
      step(610, { arm: null, other: null, mouth: 0.6 }),
      step(320, { act: null, mouth: 0 }),
    ],
    // Her eyes find the child first, then the head comes over, and she beams.
    answer: () => [
      step(220, { act: at(0, { wide: 1 }), mouth: 0.3 }),
      step(340, { act: at(2, { wide: 0.7, tilt: 6 * DEG, stretch: 0.02 }), mouth: 0.9 }),
      step(70, { eyes: 'idle-03' }),
      step(420, { ...laughing, mouth: 1.1 }),
      opened({ mouth: 0.8 }),
      step(480, { act: at(-0.5, { tilt: -1 * DEG }), mouth: 0.4 }),
      step(300, { act: null, mouth: 0 }),
    ],
  },
  still: {
    celebration: { arm: TINY_CHEER, other: TINY_OTHER, mouth: 2, laugh: true },
    awe: { ...folded(), mouth: 0.9, pose: { eyeX: 0.08, eyeY: -0.2, iris: 0.1, stretch: 0.04 } },
    talk: { mouth: 1 },
  },
};

// ---------------------------------------------------------------------------
// Rudzia: a bird. She has seen it: quite still. Then everything at once, and still again; only the hands say it over and over.

const MAZU_CHEER: ArmAim = { up: -98 * DEG, upper: 0.84, fore: 126 * DEG, lower: 0.82, shape: 'open', behind: false, quick: 1.1 };
const MAZU_OTHER: ArmAim = { up: 112 * DEG, upper: 0.92, fore: -106 * DEG, lower: 0.82, shape: 'open', behind: false, quick: 1.1 };
const flicked = (deg: number): { arm: ArmAim; other: ArmAim } => ({
  arm: { ...swung(MAZU_CHEER, deg * 0.3, 3.4), fingers: deg * 0.6 * DEG },
  other: { ...swung(MAZU_OTHER, deg * 0.3, 3.4), fingers: deg * 0.6 * DEG },
});
/** At once, and tight. */
const held = palms({ up: 11.2, upper: 0.794, fore: 72.3, hand: 40 }, { up: -56.8, upper: 0.966, fore: -53.2, hand: -40 }, 0.95);
/** Her head to one side (1 right), at once. */
const cocked = (side: number, more?: Partial<Act>): Act => at(side * 3.2, { tilt: side * 7.5 * DEG, ...more });

const mazu: Reactions = {
  cheer(up) {
    const rise: Beat[] = [
      step(200, { act: cocked(-1, { wide: 1, stretch: 0.02 }) }),
      step(90, { act: at(0, { wide: 1, stretch: -0.1 }), bob: 0.03, arm: { up: 5 * DEG, fore: -8 * DEG }, other: { up: -5 * DEG, fore: 8 * DEG } }),
      step(50, { act: at(0, { wide: 1, stretch: 0.05 }), arm: { ...MAZU_CHEER, fore: 16 * DEG }, other: { ...MAZU_OTHER, fore: -16 * DEG }, mouth: 1.2 }),
      step(40, { eyes: 'idle-03', arm: MAZU_CHEER, other: MAZU_OTHER, mouth: 2 }),
      step(300, { ...laughing, act: at(0, { stretch: 0.05 }), bob: -0.055, accent: 'land' }),
    ];
    const again: Beat[] = [
      step(90, { act: at(0, { stretch: -0.06 }), bob: 0.02, arm: { ...MAZU_CHEER, up: -88 * DEG }, other: { ...MAZU_OTHER, up: 84 * DEG }, mouth: 1.5 }),
      step(40, { eyes: 'idle-03', arm: MAZU_CHEER, other: MAZU_OTHER }),
      step(260, { ...laughing, act: at(0, { stretch: 0.05 }), mouth: 2, bob: -0.05, accent: 'pump' }),
    ];
    return [
      ...(up ? again : rise),
      ...[1, -1, 1, -1].map((side) => step(105, { ...laughing, ...flicked(side * 16), act: cocked(-0.7, { stretch: 0.045 }) })),
      step(90, { ...laughing, act: cocked(0.8, { stretch: 0.05 }), mouth: 1.8, accent: 'pump' }),
      ...[1, -1, 1, -1].map((side) => step(105, { ...laughing, ...flicked(side * 16), mouth: 2 })),
    ];
  },
  joy(ms) {
    const down: Beat[] = [
      step(240, { ...laughing, arm: MAZU_CHEER, other: MAZU_OTHER, act: cocked(0.6, { stretch: 0.04 }), mouth: 1.8 }),
      opened({ mouth: 1.4 }),
      step(190, { act: cocked(-1, { wide: 0.6, stretch: 0.03 }), arm: { quick: 0.7 } }),
      step(420, { other: { quick: 0.7 }, mouth: 1.1 }),
    ];
    return [
      ...down,
      // From one still look to the next.
      ...filled(ms - chartDuration(down), 900, (i) => {
        const side = i % 2 ? -1 : 1;
        const look = { act: cocked(side * (i % 3 ? 1 : 0.6), { eyeX: side * 0.03, wide: i % 3 ? 0.2 : 0.7, stretch: 0.02 }), mouth: i % 2 ? 0.7 : 1 };
        return i % 2 ? [...blink(1, look), step(640, {})] : [step(780, look)];
      }, { act: null, mouth: 0 }),
    ];
  },
  awe(ms, raised) {
    const up = (side: number, stretch: number): Act => cocked(side, { eyeX: 0.01, sky: 0.11, wide: 1, stretch });
    const inn = [step(110, { act: up(-0.6, 0.02), ...held(0, raised ? 'open' : 'apart'), mouth: 0.5 }), step(420, { act: up(-0.6, 0.05), ...held(1), mouth: 0.9 })];
    return [
      ...inn,
      ...filled(ms - chartDuration(inn) - 380, 800, (i) => [...(i % 3 === 2 ? blink(1) : []), step(i % 2 ? 980 : 760, { act: up(i % 2 ? -0.7 : 0.5, i % 2 ? 0.05 : 0.035), ...held(i % 2), mouth: i % 2 ? 0.9 : 0.6 })], {}),
      step(100, { act: null, ...held(0, 'apart') }),
      step(280, { arm: null, other: null, mouth: 0 }),
    ];
  },
  loudest: 1.3,
  // In darts: a new tilt of the head for every few words, and between them she keeps still.
  speak: (s, loud) => cocked([-0.6, 0.5, -0.2, 0.75][Math.floor(s / 0.85) % 4] as number, { stretch: 0.03 * loud, wide: 0.5 * loud }),
  board: {
    enter: () => [step(320, { act: cocked(-1, { wide: 0.8, stretch: 0.03 }), mouth: 0.5 }), step(620, { act: cocked(0.8, { wide: 0.4 }), mouth: 0.9 }), step(420, { act: cocked(-0.3), mouth: 0.5 }), step(260, { act: null, mouth: 0 })],
    home: () => [
      step(100, { mouth: 0.9, ...held(0, 'apart') }),
      step(260, { mouth: 1.2, ...held() }),
      step(40, { eyes: 'idle-03' }),
      step(520, { ...laughing, act: cocked(-0.8, { stretch: 0.03 }), mouth: 1.5, bob: -0.015 }),
      opened(),
      step(420, { act: cocked(0.4, { stretch: 0.03 }), ...held(1), mouth: 1.1 }),
      step(100, { act: cocked(0.9), ...held(0, 'apart') }),
      step(420, { arm: null, other: null, mouth: 0.9 }),
      step(280, { act: null, mouth: 0 }),
    ],
    // What? She has turned her head before the finger is gone.
    answer: () => [
      step(330, { act: cocked(-1.1, { wide: 1, stretch: 0.04 }), mouth: 0.4 }),
      step(120, { act: cocked(0.9, { wide: 0.6, stretch: 0.03 }), mouth: 1 }),
      ...blink(1),
      step(520, { mouth: 1 }),
      step(260, { act: null, mouth: 0 }),
    ],
  },
  still: {
    celebration: { arm: MAZU_CHEER, other: MAZU_OTHER, mouth: 2, laugh: true },
    awe: { ...held(), mouth: 0.9, pose: { eyeY: -0.11, iris: 0.1, stretch: 0.04 } },
    talk: { mouth: 1 },
  },
};

// ---------------------------------------------------------------------------
// Czupur: all of him at once, more than he meant to. Deep down first, up off his feet, and everything flaps after him.

const ROCKY_CHEER: ArmAim = { up: 74 * DEG, upper: 0.62, fore: -70 * DEG, lower: 0.86, shape: 'open', behind: false, quick: 1.05 };
const ROCKY_OTHER: ArmAim = { up: -96 * DEG, upper: 0.8, fore: 108 * DEG, lower: 0.86, shape: 'open', behind: false, quick: 1 };
/** The left hand less, and least of all outward: the screen ends there. */
const flung = (deg: number): { arm: ArmAim; other: ArmAim } => ({ arm: swung(ROCKY_CHEER, deg * (deg < 0 ? 0.2 : 0.55), 1.6), other: swung(ROCKY_OTHER, deg, 1.6) });
/** Palms together, up under his chin. */
const clasped = palms({ up: -25.3, upper: 0.598, fore: -26.5, hand: -46 }, { up: 24.1, upper: 0.658, fore: 41.9, hand: 46 }, 0.95);

const rocky: Reactions = {
  cheer(up) {
    const rise: Beat[] = [
      step(190, { act: at(-2, { wide: 1, stretch: -0.12 }), bob: 0.05, arm: { up: -9 * DEG, fore: 14 * DEG }, other: { up: 9 * DEG, fore: -14 * DEG } }),
      step(60, { act: at(2, { wide: 1, stretch: 0.05 }), arm: { ...ROCKY_CHEER, upper: 0.5, fore: 4 * DEG }, other: { ...ROCKY_OTHER, fore: 4 * DEG }, mouth: 1.2 }),
      step(50, { eyes: 'idle-03', arm: ROCKY_CHEER, other: ROCKY_OTHER, mouth: 2 }),
      step(300, { ...laughing, act: at(4, { stretch: 0.06 }), bob: -0.08, accent: 'land' }),
    ];
    const again: Beat[] = [
      step(120, { act: at(-2, { stretch: -0.08 }), bob: 0.035, arm: { ...ROCKY_CHEER, up: 56 * DEG, fore: -65 * DEG }, other: { ...ROCKY_OTHER, up: -70 * DEG, fore: 90 * DEG }, mouth: 1.6 }),
      step(40, { eyes: 'idle-03', arm: ROCKY_CHEER, other: ROCKY_OTHER }),
      step(280, { ...laughing, act: at(3, { stretch: 0.06 }), mouth: 2, bob: -0.07, accent: 'pump' }),
    ];
    return [
      ...(up ? again : rise),
      ...[-1, 1, -1, 1].map((side, i) => step(205, { ...laughing, ...flung(side * 15), act: at(side * 5, { stretch: 0.05, tilt: side * 3 * DEG }), mouth: i % 2 ? 2 : 1.7, bob: i % 2 ? -0.035 : 0.012, ...(i === 1 ? { accent: 'pump' as const } : {}) })),
    ];
  },
  joy(ms) {
    const down: Beat[] = [
      step(200, { ...laughing, ...flung(0), act: at(2, { stretch: 0.03 }), mouth: 1.7 }),
      opened({ arm: null, mouth: 1.3 }),
      step(190, { act: at(-4, { stretch: 0.02 }) }),
      step(430, { other: null, act: at(3), mouth: 1 }),
    ];
    return [
      ...down,
      // He cannot stop: bounce after bounce, each a little smaller.
      ...filled(ms - chartDuration(down), 760, (i) => {
        const side = i % 2 ? 1 : -1;
        const hop = { act: at(side * 4, { stretch: 0.03, tilt: side * 2 * DEG }), bob: -0.03 / (1 + i * 0.6), mouth: i % 2 ? 0.7 : 1 };
        return i % 2 ? [step(440, hop), ...blink(1.2)] : [step(520, hop)];
      }, { act: null, mouth: 0 }),
    ];
  },
  awe(ms, raised) {
    const up = (bend: number, stretch: number): Act => at(bend, { eyeX: 0.07, sky: 0.25, wide: 1, stretch, tilt: -2.5 * DEG });
    // Out of the cheer his long arms come fast: aimed wide first, the palms meet and do not run into each other.
    // One is on its way down by then and turns at once; the other, still up, gathers speed first.
    const wide = clasped(0, 'apart');
    const inn = [
      ...(raised ? [step(65, { act: up(-2, -0.02), arm: wide.arm, other: { ...ROCKY_OTHER, up: wide.other.up }, mouth: 1.2 })] : []),
      step(raised ? 95 : 130, { act: up(-2, -0.02), ...wide, mouth: 0.8 }),
      step(420, { act: up(1, 0.06), ...clasped(1), mouth: 1.1 }),
    ];
    return [
      ...inn,
      ...filled(ms - chartDuration(inn) - 410, 760, (i) => (i % 2 ? [...(i % 4 === 3 ? blink(1.1) : []), step(560, { act: up(1.5, 0.06), ...clasped(1), mouth: 1.1 })] : [step(720, { act: up(-1, 0.03), ...clasped(), mouth: 0.8 })]), {}),
      step(110, { act: null, ...clasped(0, 'apart') }),
      step(300, { arm: null, other: null, mouth: 0 }),
    ];
  },
  loudest: 1.25,
  // The thin neck cannot keep up with what he says: every loud word throws the head on.
  speak: (s, loud) => at(3.4 * Math.sin((2 * Math.PI * s) / 1.5), { tilt: 2.5 * DEG * Math.sin((2 * Math.PI * s) / 1.1), stretch: 0.055 * loud - 0.01, wide: 0.6 * loud }),
  board: {
    enter: () => [step(340, { act: at(-3, { wide: 1, stretch: 0.05 }), mouth: 0.8, bob: -0.02 }), step(760, { act: at(3, { stretch: 0.02 }), mouth: 1 }), step(420, { act: at(-1), mouth: 0.5 }), step(280, { act: null, mouth: 0 })],
    home: () => [
      step(110, { mouth: 0.8, ...clasped(0, 'apart') }),
      step(330, { mouth: 1.4, ...clasped(), bob: -0.02 }),
      step(50, { eyes: 'idle-03' }),
      step(560, { ...laughing, act: at(3, { stretch: 0.04 }), mouth: 1.7, bob: -0.025 }),
      opened(),
      step(440, { act: at(-3, { stretch: 0.03 }), ...clasped(1), mouth: 1 }),
      step(110, { act: at(2), ...clasped(0, 'apart'), mouth: 0.9 }),
      step(420, { arm: null, other: null, mouth: 0.8 }),
      step(300, { act: null, mouth: 0 }),
    ],
    // Me! He shoots up, and the neck swings on.
    answer: () => [
      step(120, { act: at(0, { wide: 1, stretch: -0.06 }), mouth: 0.4 }),
      step(420, { act: at(4, { wide: 1, stretch: 0.06 }), mouth: 1.2, bob: -0.025 }),
      ...blink(1.1, { act: at(-3, { stretch: 0.02 }) }),
      step(460, { mouth: 0.8 }),
      step(300, { act: null, mouth: 0 }),
    ],
  },
  still: {
    celebration: { arm: ROCKY_CHEER, other: ROCKY_OTHER, mouth: 2, laugh: true },
    awe: { ...clasped(), mouth: 1, pose: { eyeX: 0.07, eyeY: -0.25, iris: 0.1, stretch: 0.05 } },
    talk: { mouth: 1 },
  },
};

// ---------------------------------------------------------------------------
// Giganto (TRAILER_POLISH.md decisions 9, 10 and 12): no cheer and no smile. He looks, and puts his foot down.

/** At the child, whom he stands high above; and over to the board. */
const CHILD = { eyeX: -0.075, eyeY: 0.05 };
const MAZE = { eyeX: 0.1, eyeY: -0.015 };
const heavyBlink = (): Beat[] => blink(2.1);

const giganto: Reactions = {
  // He studies what the child has drawn; the weight comes up, and down. It lands 0.9 s after the end of the line, before the treasure performs.
  cheer: () => [
    step(560, { act: at(1.5, { ...MAZE, air: 0.6 }) }),
    step(330, { act: at(-1, { ...CHILD, bow: -2.6 * DEG, air: 1 }), lift: 0.032 }),
    step(520, { act: at(1.4, { ...CHILD, bow: 4.2 * DEG, air: 0.15 }), stretch: -0.07, accent: 'stomp' }),
    step(620, { act: at(0.5, { ...CHILD, bow: 1.2 * DEG, air: 0 }) }),
  ],
  // That was all of it. He goes on looking.
  joy: (ms) => {
    const down = [...heavyBlink(), step(900, { act: at(0.2, { ...CHILD, bow: 0 }) })];
    return [...down, ...filled(ms - chartDuration(down), 1500, (i) => (i % 2 ? [step(1300, { act: at(-0.4, CHILD) }), ...heavyBlink()] : [step(1500, { act: at(1, MAZE) })]), { act: null })];
  },
  // The eye goes up, long after it the head; he holds his breath, and lets it go.
  awe: (ms) => {
    const up = (bow: number, air: number): Act => at(-0.8, { eyeX: 0.02, eyeY: 0, sky: 0.085, bow: bow * DEG, air });
    const inn = [step(300, { act: at(0, { sky: 0.085 }) }), step(1100, { act: up(-3.4, 1) })];
    return [...inn, ...filled(ms - chartDuration(inn) - 700, 1700, (i) => [...heavyBlink(), step(1400, { act: up(i % 2 ? -3.4 : -2.6, i % 2 ? 1 : 0.35) })], {}), step(700, { act: null })];
  },
  loudest: 0.9,
  // Seen on a phone; wider than this it is a roar, and he stays grave.
  heavy: { further: 0.5, ms: 300, most: 1.1 },
  speak: (s, loud) => at(0.7 * Math.sin((2 * Math.PI * s) / 4.3), { ...CHILD, bow: (1.6 * loud + 0.7 * Math.sin((2 * Math.PI * s) / 3.1)) * DEG, air: 0.25 + 0.35 * loud }),
  board: {
    enter: () => [step(1100, { act: at(1, MAZE) }), step(900, { act: at(-0.4, CHILD) }), ...heavyBlink(), step(500, { act: null })],
    // One nod. It belongs there.
    home: () => [step(850, { act: at(1, { ...MAZE, bow: 4.5 * DEG, air: 0.8 }) }), step(1000, { act: at(0, { ...CHILD, bow: 0, air: 0 }) }), ...heavyBlink(), step(500, { act: null })],
    answer: () => [step(420, { act: at(0, CHILD) }), ...heavyBlink(), step(760, { act: at(0.8, { ...CHILD, bow: 3.4 * DEG, air: 0.6 }) }), step(900, { act: at(0, { ...CHILD, bow: 0, air: 0 }) }), step(300, { act: null })],
  },
  still: { celebration: { bow: 3 * DEG }, awe: { bow: -3 * DEG, pose: { eyeY: -0.08 } }, talk: { mouth: 0.7 } },
};

export const REACTIONS: Record<CharacterId, Reactions> = { bill, tiny, mazu, rocky, giganto };

/**
 * The sheet a friend plays all of it from in the maze: the one with both arms, or Giganto's with his jaw (tools/art/arm.py).
 * It took the place of the painted cheers, smiles, words and awe, which nothing loads or ships any more (vite.config.ts,
 * RETIRED), and nobody needs any of the other sheets there.
 */
for (const id of Object.keys(REACTIONS) as CharacterId[]) ASSETS.characters[id].atlases.more = `assets/characters/${id}/${id === 'giganto' ? 'jaw/jaw' : 'arm/both'}.json`;
