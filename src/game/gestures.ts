/**
 * Gestures on the welcome screen: tiny stories with a cause, on top of the smooth motion. Tempers differ
 * in how the friends move (puppet.ts MOVES); gestures differ in what each of them cares about: Dudek in
 * smells and in not being looked at, Miłka in tunes, Rudzia in everything there is to inspect, Czupur in
 * speed and in Giganto, Giganto in nothing you would know of.
 *
 * Three parts: when one may come and whose (`Planner`, pure), what each one is (`GESTURES`: a chart of
 * beats per friend, played by the actor like every other chart), and `Gestures`, which watches the screen,
 * starts them and drops them the moment the child touches anything.
 *
 * On the dev server `?gestures=<friend>` keeps to one friend's, `?gestures=off` to none, `&rate=0.5|1|2`
 * changes how often they come.
 */
import type Phaser from 'phaser';
import type { Controller } from '../app/controller';
import type { CharacterId, Point } from '../domain/types';
import type { CharacterActor } from './actor';
import { PLATE, type Rand } from './actorTiming';
import type { ArmAim } from './arm';
import { billArm, tilt, UP } from './greetings';
import { PUPPET_BLINK, type Act, type Beat, type Look, type Moves } from './puppet';

// ---------------------------------------------------------------------------
// When

/** Waits (ms) at rate 1. */
export const WAIT = {
  /** The first one, after the cast is up and everything has gone quiet. */
  first: 6000,
  /** From the end of one to the start of the next, and after a touch. */
  gap: [10_000, 16_000],
  /** The same once `tired` of them have passed without a touch. */
  long: [30_000, 45_000],
  tired: 4,
  /** The same gesture again. */
  again: 90_000,
} as const;

/** What the planner needs to know about a gesture. */
export interface Rule {
  id: string;
  /** Whose it is (of a pair: who starts it). */
  by?: CharacterId;
  /** Once per visit to the screen. */
  once?: boolean;
  /** Not sooner than this after the screen came up (ms). */
  from?: number;
}

/** Giganto: at most every sixth of all, and the first not before this many of the others'. */
const SELDOM = { every: 6, first: 3 } as const;

/**
 * Decides when the next gesture comes, whose it is and which: one at a time on the whole screen, never the same
 * friend twice in a row, everybody once before anybody returns; each friend draws from her own shuffled bag (all of hers before one returns). One planner
 * lives as long as one visit.
 */
export class Planner<R extends Rule> {
  private readonly rand: Rand;
  private readonly rate: number;
  private readonly bornAt: number;
  /** Each friend's gestures, and what is left of them in this round. */
  private readonly hers = new Map<string, readonly R[]>();
  private readonly bags = new Map<string, R[]>();
  /** Who has not had a turn yet in this round, in the order they will. */
  private round: string[];
  private startedAt = new Map<string, number>();
  private last: R | null = null;
  private count = 0;
  private lastSeldom: number = SELDOM.first - SELDOM.every;
  private untouched = 0;
  private wait: number;
  private quietSince: number;

  constructor(rules: readonly R[], rand: Rand, rate: number, now: number) {
    this.rand = rand;
    this.rate = rate;
    this.wait = WAIT.first / rate;
    this.bornAt = this.quietSince = now;
    for (const r of rules) this.hers.set(r.by ?? '', [...(this.hers.get(r.by ?? '') ?? []), r]);
    this.round = this.shuffled([...this.hers.keys()]);
  }

  /** The wait is over and there is one to play: it may start as soon as everybody is ready. */
  due(now: number): boolean {
    return now - this.quietSince >= this.wait && !!this.pick(now);
  }

  /** Something else is going on, or a gesture is: the wait starts when it is over. */
  hold(now: number): void {
    this.quietSince = now;
  }

  /** The child touched the screen: the wait starts from zero. */
  touch(now: number): void {
    this.untouched = 0;
    this.draw(now);
  }

  /** The next gesture, starting now; null when none may come yet. */
  next(now: number): R | null {
    const pick = this.pick(now);
    if (!pick) return null;
    const by = pick.by ?? '';
    const bag = this.bags.get(by) as R[];
    bag.splice(bag.indexOf(pick), 1);
    this.round = this.round.filter((b) => b !== by);
    // Everybody has had a turn (Giganto may still be waiting for his): the next round goes in another order.
    if (this.round.every((b) => b === 'giganto')) this.round = this.shuffled([...this.hers.keys()]);
    this.last = pick;
    this.startedAt.set(pick.id, now);
    if (by === 'giganto') this.lastSeldom = this.count;
    this.count++;
    this.untouched++;
    this.draw(now);
    return pick;
  }

  private pick(now: number): R | null {
    for (const by of new Set([...this.round, ...this.hers.keys()])) {
      if (this.hers.size > 1 && by === this.last?.by) continue;
      if (by === 'giganto' && this.count - this.lastSeldom < SELDOM.every) continue;
      const r = this.of(by, now);
      if (r) return r;
    }
    return null;
  }

  private of(by: string, now: number): R | null {
    const spent = (r: R): boolean => !!r.once && this.startedAt.has(r.id);
    let bag = this.bags.get(by);
    if (!bag || bag.every(spent)) this.bags.set(by, (bag = this.shuffled(this.hers.get(by) ?? [])));
    return bag.find((r) => r !== this.last && !spent(r) && now - this.bornAt >= (r.from ?? 0) / this.rate && now - (this.startedAt.get(r.id) ?? -Infinity) >= WAIT.again / this.rate) ?? null;
  }

  private draw(now: number): void {
    const [lo, hi] = this.untouched >= WAIT.tired ? WAIT.long : WAIT.gap;
    this.wait = (lo + (hi - lo) * this.rand()) / this.rate;
    this.quietSince = now;
  }

  private shuffled<T>(of: readonly T[]): T[] {
    const out = [...of];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  }
}

// ---------------------------------------------------------------------------
// What

/** What the charts look at. */
export interface Spots {
  /** The middle of the "Graj" button. */
  play: Point;
  head: (id: CharacterId) => Point;
  moves: (id: CharacterId) => Moves;
  /** How high the leaves beside her reach (share of her height). */
  leaves: (id: CharacterId) => number;
}

export interface Gesture extends Rule {
  /** Each part starts with the gesture. `hold` varies a still moment by up to 15 %; `side` (1 right, -1 left) turns one that could go either way. */
  parts: (at: Spots, hold: (ms: number) => number, side: 1 | -1) => Partial<Record<CharacterId, Beat[]>>;
}

const DEG = Math.PI / 180;

/** At the child. */
const AHEAD: Look = { bend: 0, rise: 0, eyeX: 0, eyeY: 0 };

/** A blink on the way from one look to the next; a slow one takes `k` times as long. */
const blink = (act: Act | null, k = 1): Beat[] => [
  { frame: PLATE, eyes: 'idle-03', ms: PUPPET_BLINK.half * k, act },
  { frame: PLATE, eyes: 'idle-04', ms: PUPPET_BLINK.closed * k },
  { frame: PLATE, eyes: 'idle-05', ms: PUPPET_BLINK.opening * k },
];
/** `ms` on the plate, moving as `beat` says. */
const step = (ms: number, beat: Partial<Beat> = {}): Beat => ({ frame: PLATE, ms, ...beat });

/** A look from a head to something near: all the way there with the eyes, `turn` of the way with the neck. */
function toward(m: Moves, from: Point, to: Point, turn: number): Look {
  const d = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) || 1;
  const across = (to.x - from.x) / d;
  const down = (to.y - from.y) / d;
  return { bend: m.reach * turn * Math.sign(across) * Math.max(0.5, Math.abs(across)), rise: -m.rise * down, eyeX: m.limit.eye * across, eyeY: m.limit.eye * down };
}

/** C1 "Ready?": he sees "Graj", can hardly stand still, and looks at the child: shall we? */
const ready: Gesture = {
  id: 'ready',
  once: true,
  from: 12_000,
  parts: ({ play, head, moves }, hold) => {
    const there = toward(moves('rocky'), head('rocky'), play, 1);
    const up = { ...there, stretch: 0.06 };
    return {
      rocky: [
        { frame: PLATE, ms: 700, act: there },
        { frame: PLATE, ms: 260, act: up, bob: 0.03 },
        { frame: PLATE, ms: 260, bob: 0.03 },
        { frame: PLATE, ms: 80 },
        ...blink({ ...AHEAD, stretch: 0.04, wide: 1 }),
        { frame: PLATE, ms: hold(500) },
      ],
    };
  },
};

/** The hand behind the crest, above the eye. */
const SCRATCH: ArmAim = { up: 100 * DEG, upper: 1.15, fore: -66 * DEG, lower: 1.6, hand: -6 * DEG, shape: 'scratch', behind: true };

/** C2: something puzzles him. He looks up, leans into his hand and scratches behind the crest. */
const scratch: Gesture = {
  id: 'scratch',
  parts: ({ moves }, hold) => {
    const m = moves('rocky');
    const puzzled = { bend: 0.35 * m.reach, rise: 0, eyeX: 0.75 * m.limit.eye, eyeY: -0.9 * m.limit.eye };
    const into = { ...puzzled, bend: -m.reach, stretch: -0.09 };
    const stroke = (i: number): Beat => ({
      frame: PLATE,
      ms: i === 5 ? 170 : 115,
      arm: { ...SCRATCH, hand: (i % 2 ? -13 : 3) * DEG, lower: i % 2 ? 1.66 : 1.55 },
      act: { ...into, bend: (i % 2 ? -0.82 : -1) * m.reach },
      bob: 0.012,
    });
    return {
      rocky: [
        { frame: PLATE, ms: hold(320), act: puzzled },
        { frame: PLATE, ms: 90, arm: { up: 40 * DEG, upper: 0.9, fore: 0, shape: 'scratch' }, act: { ...puzzled, bend: -0.3 * m.reach } },
        { frame: PLATE, ms: 330, arm: SCRATCH, act: into },
        ...[0, 1, 2, 3, 4, 5].map(stroke),
        // Out from behind the head, then down.
        { frame: PLATE, ms: 130, arm: { ...UP, shape: 'scratch', behind: true, fore: -84 * DEG }, act: { ...AHEAD, bend: 0.6 * m.reach } },
        ...blink(AHEAD).map((b, i) => (i ? b : { ...b, arm: null })),
        { frame: PLATE, ms: 420, act: null },
      ],
    };
  },
};

/** C3, the fan: he waves to Giganto beside him, like a small boy to his hero. The eye turns to him, and he freezes. */
const fan: Gesture = {
  id: 'fan',
  once: true,
  parts: ({ head, moves }, hold) => {
    const m = moves('rocky');
    const giant = moves('giganto');
    const at = { ...toward(m, head('rocky'), head('giganto'), 0.8), eyeY: 0 };
    // His eye rests toward Czupur: it has to be somewhere else first, or nobody sees it arrive.
    const elsewhere = { ...AHEAD, eyeX: -giant.limit.eye };
    const seen = { ...AHEAD, eyeX: giant.limit.eye, eyeY: giant.limit.eye * 0.25 };
    const wave = (i: number): Beat => ({ frame: PLATE, ms: 165, arm: tilt(i % 2 ? -11 : 10), act: { ...at, bend: at.bend * (i % 2 ? 1 : 0.75), stretch: 0.03 } });
    const still = hold(900);
    return {
      rocky: [
        { frame: PLATE, ms: 500, act: { ...at, bend: at.bend * 0.7 } },
        { frame: PLATE, ms: 80, arm: { up: UP.up, upper: UP.upper, shape: 'open' }, mouth: 0.5 },
        { frame: PLATE, ms: 260, arm: UP, act: at, mouth: 1 },
        ...[0, 1, 2, 3, 4, 5].map(wave),
        // The eye has arrived: hand down, mouth shut, straight as a candle, eyes to the front.
        { frame: PLATE, ms: 200, arm: null, mouth: 0, act: { ...AHEAD, stretch: 0.06, wide: 1 } },
        { frame: PLATE, ms: still + 900 },
        // It has gone again.
        { frame: PLATE, ms: 260, act: { ...AHEAD, stretch: -0.03 } },
        ...blink({ ...AHEAD, stretch: 0 }),
        { frame: PLATE, ms: 300, act: null },
      ],
      giganto: [
        { frame: PLATE, ms: 1230, act: elsewhere },
        { frame: PLATE, ms: 600 + still, act: seen },
        ...blink(seen).map((b) => ({ ...b, ms: b.ms * giant.blink })),
        { frame: PLATE, ms: 200 },
        { frame: PLATE, ms: 800, act: AHEAD },
      ],
    };
  },
};

// Miłka (tiny): dreamy and playful. Her eyes set off first, the rest of her floats after them.

/** M1: there is always a tune in her head. She shuts her eyes to hear it, sways, her paw keeps the time; then she finds that you are watching. */
const hum: Gesture = {
  id: 'hum',
  parts: ({ moves }, hold, side) => {
    const { limit, reach } = moves('tiny');
    const away = { ...AHEAD, eyeX: 0.7 * side * limit.eye, eyeY: -limit.eye };
    const sway = (to: 1 | -1): Beat[] => {
      const act = { ...AHEAD, bend: to * reach, tilt: 5 * to * DEG, stretch: 0.015 };
      return [step(150, { eyes: 'idle-04', act, arm: { fore: 10 * DEG, hand: 8 * DEG } }), step(370, { eyes: 'idle-04', arm: {}, bob: 0.01 })];
    };
    return {
      tiny: [
        step(320, { act: away }),
        step(330, { act: { ...away, bend: 0.4 * side * reach, tilt: 3 * side * DEG } }),
        step(PUPPET_BLINK.half * 2, { eyes: 'idle-03' }),
        ...([-side, side, -side, side] as Array<1 | -1>).flatMap(sway),
        // Caught: the eyes open first, then the rest of her comes to a stop.
        step(PUPPET_BLINK.opening * 2, { eyes: 'idle-05', arm: null }),
        step(hold(640), { act: { ...AHEAD, bend: 0.5 * side * reach, tilt: 2 * side * DEG, wide: 1 } }),
        ...blink(AHEAD),
        step(500, { act: null }),
      ],
    };
  },
};

/** M2: a straight face, for as long as she can. */
const giggle: Gesture = {
  id: 'giggle',
  parts: ({ moves }, hold, side) => {
    const { limit } = moves('tiny');
    const shake = (i: number): Beat => step(190, { eyes: 'idle-04', laugh: true, bob: 0.018, act: { ...AHEAD, stretch: 0.02, tilt: (i % 2 ? -1.5 : 1.5) * side * DEG }, mouth: i % 2 ? 0.55 : 0.9 });
    return {
      tiny: [
        step(hold(650), { act: { ...AHEAD, stretch: -0.03 } }),
        step(320, { act: { ...AHEAD, stretch: -0.035, eyeX: 0.7 * side * limit.eye } }),
        step(PUPPET_BLINK.half, { eyes: 'idle-03' }),
        ...[0, 1, 2, 3].map(shake),
        step(420, { eyes: 'idle-04', laugh: true, act: { ...AHEAD, tilt: 5 * side * DEG }, mouth: 0.35 }),
        step(PUPPET_BLINK.opening, { eyes: 'idle-05', act: AHEAD, mouth: 0 }),
        step(420, { act: null }),
      ],
    };
  },
};

// Rudzia (mazu): the scientist. She is there at once, the head cocked, then quite still.

/** R1: something up there, something down here. Noted. */
const inspect: Gesture = {
  id: 'inspect',
  parts: ({ moves }, hold, side) => {
    const { limit, reach } = moves('mazu');
    const first = { bend: side * reach, rise: 0, stretch: 0.045, eyeX: side * limit.eye, eyeY: -limit.eye, tilt: -8 * side * DEG };
    const second = { bend: -side * reach, rise: 0, stretch: -0.1, eyeX: -side * limit.eye, eyeY: limit.eye, tilt: 8 * side * DEG };
    return {
      mazu: [
        step(hold(1000), { act: first }),
        // The lids go along when she looks down: half shut is how a child sees that she does.
        step(PUPPET_BLINK.half, { eyes: 'idle-03', act: second }),
        step(hold(850), { eyes: 'idle-05' }),
        // Noted: one nod.
        step(230, { eyes: 'idle-05', act: { ...second, stretch: -0.15 } }),
        step(PUPPET_BLINK.closed, { eyes: 'idle-04', act: { ...second, stretch: -0.06 } }),
        step(PUPPET_BLINK.opening, { eyes: 'idle-05', act: AHEAD }),
        step(250, { act: null }),
      ],
    };
  },
};

/** R2: a look into the bag with the notes, then up: a girl named after a comet. */
const notes: Gesture = {
  id: 'notes',
  parts: ({ moves }, hold) => {
    const { limit, reach } = moves('mazu');
    const bag = { ...AHEAD, bend: -reach, stretch: -0.15, eyeX: -limit.eye, eyeY: limit.eye, tilt: -8 * DEG };
    const sky = { ...AHEAD, bend: 0.4 * reach, stretch: 0.05, eyeX: 0.35 * limit.eye, eyeY: -limit.eye, tilt: 8 * DEG };
    return {
      mazu: [
        // The bag hangs at her other side, on the left.
        step(PUPPET_BLINK.half, { eyes: 'idle-03', act: bag }),
        step(hold(620), { eyes: 'idle-05' }),
        // Yes, there it is.
        step(180, { eyes: 'idle-05', act: { ...bag, stretch: -0.11 } }),
        step(220, { eyes: 'idle-05', act: bag }),
        step(hold(1200), { act: { ...sky, wide: 1 } }),
        ...blink(sky, 1.8),
        step(300, { act: AHEAD }),
        step(200, { act: null }),
      ],
    };
  },
};

/** A pair: she looks at something above Dudek's head. By the time he has looked too, there is nothing, and she looks at the child. */
const above: Gesture = {
  id: 'above',
  once: true,
  parts: ({ head, moves }, hold) => {
    const [she, he] = [moves('mazu'), moves('bill')];
    const there = toward(she, head('mazu'), { x: head('bill').x, y: head('bill').y - Math.abs(head('bill').x - head('mazu').x) }, 1);
    const her = toward(he, head('bill'), head('mazu'), 1);
    const long = hold(1000);
    return {
      mazu: [
        step(long, { act: { ...there, stretch: 0.05, tilt: -8 * DEG, wide: 1 } }),
        step(2500, { act: { ...AHEAD, tilt: 0 } }),
        ...blink(AHEAD),
        step(200, { act: null }),
      ],
      bill: [
        step(450),
        step(260, { act: { ...AHEAD, eyeY: -he.limit.eye } }),
        step(1100, { act: { ...AHEAD, eyeY: -he.limit.eye, stretch: 0.06, tilt: 6 * DEG, wide: 1 } }),
        // Nothing. He looks at her.
        ...blink({ ...her, eyeY: 0, stretch: 0.02 }, 1.4),
        step(1000),
        ...blink(AHEAD, 1.8),
        step(700, { act: null }),
      ],
    };
  },
};

// Dudek (bill): timid and hungry, with the best nose. His head stays level, the neck does the travelling.
// His irises have hardly any room (4 px), so his lids and his neck do the talking.

/** D1: he finds the world with his nose, and with his eyes shut. */
const sniff: Gesture = {
  id: 'sniff',
  parts: ({ moves }, hold, side) => {
    const { limit, reach } = moves('bill');
    const up = { ...AHEAD, eyeX: side * limit.eye, eyeY: -limit.eye, tilt: 4 * side * DEG };
    const smell = { ...up, bend: side * reach, stretch: 0.05, eyeY: 0 };
    return {
      bill: [
        // Something is in the air: up goes the neck, two sniffs.
        step(420, { act: { ...up, stretch: 0.03 } }),
        ...[0, 1].flatMap(() => [step(170, { act: { ...up, stretch: 0.06 }, bob: 0.012 }), step(170, { act: { ...up, stretch: -0.02 } })]),
        // From over there. The eyes close, the nose goes ahead.
        step(PUPPET_BLINK.half * 2.4, { eyes: 'idle-03', act: smell }),
        step(900 + hold(450), { eyes: 'idle-04' }),
        step(PUPPET_BLINK.opening * 2.4, { eyes: 'idle-05' }),
        step(320),
        step(700, { act: null }),
      ],
    };
  },
};

/** D3: somebody is looking at him. He shuts his eyes and sinks: now nobody can see him. Then he looks whether it has worked. */
const hide: Gesture = {
  id: 'hide',
  parts: ({ moves }, hold, side) => {
    const { limit, reach } = moves('bill');
    const small = { ...AHEAD, bend: 0.5 * side * reach, stretch: -0.15 };
    return {
      bill: [
        step(450, { act: { ...AHEAD, stretch: 0.03, wide: 1 } }),
        step(PUPPET_BLINK.half, { eyes: 'idle-03', act: small }),
        step(hold(1000), { eyes: 'idle-04' }),
        // Half a lid: still there?
        step(hold(650), { eyes: 'idle-05', act: { ...small, eyeX: -side * limit.eye } }),
        step(PUPPET_BLINK.closed * 2, { eyes: 'idle-04' }),
        step(PUPPET_BLINK.opening * 2, { eyes: 'idle-05', act: { ...AHEAD, bend: 0.2 * side * reach, stretch: -0.04 } }),
        step(600),
        ...blink(AHEAD, 2.2),
        step(700, { act: null }),
      ],
    };
  },
};

/** D2: half a wave. He would like to; the fingertips look out over the leaves, he sees that you see them, and they are gone. */
const half: Gesture = {
  id: 'half',
  once: true,
  parts: ({ moves, leaves }, hold) => {
    const { limit } = moves('bill');
    const { slip, tips } = billArm(leaves('bill'));
    const out = { ...tips, lower: (tips.lower as number) + 0.12 };
    const shy = { ...AHEAD, bend: 6 * DEG, stretch: -0.08, eyeX: limit.eye, eyeY: limit.eye };
    const peek = { ...AHEAD, bend: 1 * DEG, stretch: -0.02 };
    return {
      bill: [
        step(PUPPET_BLINK.half * 2, { eyes: 'idle-03', act: shy }),
        step(320, { eyes: 'idle-05', arm: slip }),
        step(hold(420), { eyes: 'idle-05', arm: tips }),
        // The eyes come up to the child, and the fingers move, once.
        step(240, { act: peek, arm: { ...out, fingers: 18 * DEG } }),
        step(200, { act: { ...peek, wide: 1 }, arm: { ...out, fingers: -10 * DEG } }),
        step(hold(320), { arm: out }),
        step(330, { arm: null, act: { ...AHEAD, bend: 3 * DEG, stretch: -0.12 } }),
        ...blink({ ...AHEAD, stretch: -0.02 }, 2.4),
        step(700, { act: null }),
      ],
    };
  },
};

// Giganto: hardly there (docs/TRAILER_POLISH.md decisions 9 and 12).

/** G2: one breath, deeper than the others, and the leaves before him bow to it. */
const breath: Gesture = {
  id: 'breath',
  parts: (_, hold) => ({
    giganto: [
      step(1900, { act: { ...AHEAD, air: 1 } }),
      step(hold(300)),
      step(1500, { act: { ...AHEAD, air: 0 }, puff: 0.4 }),
      ...blink(AHEAD, 2.4),
      step(600, { act: null }),
    ],
  }),
};

export const GESTURES: Record<CharacterId, readonly Gesture[]> = {
  rocky: [ready, scratch, fan],
  tiny: [hum, giggle],
  mazu: [inspect, notes, above],
  bill: [sniff, hide, half],
  giganto: [breath],
};
/** Everybody's, for the planner. */
export const REPERTOIRE: readonly Gesture[] = (Object.entries(GESTURES) as Array<[CharacterId, readonly Gesture[]]>).flatMap(([by, of]) => of.map((g) => ({ ...g, by })));

// ---------------------------------------------------------------------------
// The welcome screen

/** The other friends keep from looking around this long before a gesture and after it (ms). */
const HUSH = { before: 300, after: 500 } as const;

export class Gestures {
  private readonly scene: Phaser.Scene;
  private readonly ctrl: Controller;
  private readonly cast: () => readonly CharacterActor[];
  private readonly rules: readonly Gesture[];
  private readonly rate: number;
  private planner: Planner<Gesture> | null = null;
  private playing: CharacterActor[] = [];
  private dueSince: number | null = null;
  /** A tapped friend waves and speaks: quiet until her bubble has gone. */
  private talkUntil = 0;
  private readonly off: () => void;

  constructor(scene: Phaser.Scene, ctrl: Controller, cast: () => readonly CharacterActor[]) {
    this.scene = scene;
    this.ctrl = ctrl;
    this.cast = cast;
    const params = new URLSearchParams(import.meta.env.DEV ? window.location.search : '');
    const only = params.get('gestures');
    this.rules = only ? REPERTOIRE.filter((g) => g.by === only) : REPERTOIRE;
    const rate = Number(params.get('rate'));
    this.rate = rate > 0 ? rate : 1;
    document.addEventListener('pointerdown', this.touch, { capture: true, passive: true });
    const unsubscribe = ctrl.on((e) => {
      if (e.type === 'wave') this.talkUntil = this.now + 6000;
    });
    this.off = () => {
      unsubscribe();
      document.removeEventListener('pointerdown', this.touch, { capture: true });
    };
    scene.events.once('shutdown', this.off);
  }

  /** Once a frame, before the friends move. */
  update(): void {
    const { now } = this;
    const { screen, opening, overlay, reducedMotion } = this.ctrl.state;
    const cast = this.cast();
    if (screen !== 'welcome' || !cast.length) {
      this.stop();
      this.planner = null;
      return;
    }
    this.planner ??= new Planner(this.rules, Math.random, this.rate, now);
    const moving = (a: CharacterActor): boolean => this.scene.tweens.isTweening(a.sprite) || a.sprite.y > ((a.sprite.getData('restY') as number | undefined) ?? Infinity) + 2;
    const busy = !!opening || !!overlay || reducedMotion || now < this.talkUntil || cast.some((a) => a.busy || moving(a));
    if (busy) this.stop();
    this.playing = this.playing.filter((a) => a.acting);
    if (busy || this.playing.length) {
      this.planner.hold(now);
      this.dueSince = null;
      if (this.playing.length) for (const a of cast) a.hush(now + HUSH.after);
      return;
    }
    if (!this.planner.due(now)) return;
    for (const a of cast) a.hush(now + HUSH.after);
    this.dueSince ??= now;
    if (now - this.dueSince < HUSH.before || !cast.every((a) => a.ready)) return;
    const g = this.planner.next(now);
    if (g) this.start(g);
  }

  /** One is being played. */
  get busy(): boolean {
    return this.playing.length > 0;
  }

  /** Play one now (films and tests). */
  play(id: string): boolean {
    this.stop();
    const g = REPERTOIRE.find((r) => r.id === id);
    return !!g && this.start(g);
  }

  /** The child touched the screen: whatever is being played is over, and the wait starts again. */
  private readonly touch = (): void => {
    this.stop();
    this.dueSince = null;
    this.planner?.touch(this.now);
  };

  private start(g: Gesture): boolean {
    const who = new Map(this.cast().map((a) => [a.id, a]));
    const of = (id: CharacterId): CharacterActor => who.get(id) as CharacterActor;
    const button = document.querySelector('.btn-play')?.getBoundingClientRect();
    const spots: Spots = {
      play: button ? { x: button.x + button.width / 2, y: button.y + button.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 },
      head: (id) => of(id).head as Point,
      moves: (id) => of(id).moves as Moves,
      leaves: (id) => of(id).leaves?.() ?? 0,
    };
    const parts = Object.entries(g.parts(spots, (ms) => ms * (0.85 + 0.3 * Math.random()), Math.random() < 0.5 ? 1 : -1)) as Array<[CharacterId, Beat[]]>;
    if (!parts.every(([id]) => who.get(id)?.ready)) return false;
    for (const [id, beats] of parts) if (of(id).act(beats)) this.playing.push(of(id));
    return true;
  }

  private stop(): void {
    for (const a of this.playing) a.dropAct();
    this.playing = [];
  }

  private get now(): number {
    return this.scene.time.now;
  }
}
