/**
 * Gestures on the welcome screen: tiny stories with a cause, on top of the smooth motion. A pilot
 * with one friend, Czupur, behind `?gestures=rocky` (`&rate=0.5|1|2`) on the dev server only: the
 * scene loads this file nowhere else.
 *
 * Three parts: when one may come (`Planner`, pure), what each one is (`GESTURES`: a chart of beats per
 * friend, played by the actor like every other chart), and `Gestures`, which watches the screen,
 * starts them and drops them the moment the child touches anything.
 */
import type Phaser from 'phaser';
import type { Controller } from '../app/controller';
import type { CharacterId, Point } from '../domain/types';
import type { CharacterActor } from './actor';
import { PLATE, type Rand } from './actorTiming';
import type { ArmAim } from './arm';
import { tilt, UP } from './greetings';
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
  /** Once per visit to the screen. */
  once?: boolean;
  /** Not sooner than this after the screen came up (ms). */
  from?: number;
}

/**
 * Decides when the next gesture comes and which: one at a time, from a shuffled bag (all of them
 * before one returns), never the same twice in a row. One planner lives as long as one visit.
 */
export class Planner<R extends Rule> {
  private readonly rules: readonly R[];
  private readonly rand: Rand;
  private readonly rate: number;
  private readonly startedAt = new Map<string, number>();
  private readonly bornAt: number;
  private bag: R[] = [];
  private last: R | null = null;
  private untouched = 0;
  private wait: number;
  private quietSince: number;

  constructor(rules: readonly R[], rand: Rand, rate: number, now: number) {
    this.rules = rules;
    this.rand = rand;
    this.rate = rate;
    this.wait = WAIT.first / rate;
    this.bornAt = this.quietSince = now;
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
    this.bag.splice(this.bag.indexOf(pick), 1);
    this.last = pick;
    this.startedAt.set(pick.id, now);
    this.untouched++;
    this.draw(now);
    return pick;
  }

  private pick(now: number): R | null {
    const spent = (r: R): boolean => !!r.once && this.startedAt.has(r.id);
    if (this.bag.every(spent)) this.bag = this.shuffled();
    return this.bag.find((r) => r !== this.last && !spent(r) && now - this.bornAt >= (r.from ?? 0) / this.rate && now - (this.startedAt.get(r.id) ?? -Infinity) >= WAIT.again / this.rate) ?? null;
  }

  private draw(now: number): void {
    const [lo, hi] = this.untouched >= WAIT.tired ? WAIT.long : WAIT.gap;
    this.wait = (lo + (hi - lo) * this.rand()) / this.rate;
    this.quietSince = now;
  }

  private shuffled(): R[] {
    const out = [...this.rules];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [out[i], out[j]] = [out[j] as R, out[i] as R];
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
}

export interface Gesture extends Rule {
  /** Each part starts with the gesture. `hold` varies a still moment by up to 15 %. */
  parts: (at: Spots, hold: (ms: number) => number) => Partial<Record<CharacterId, Beat[]>>;
}

/** At the child. */
const AHEAD: Look = { bend: 0, rise: 0, eyeX: 0, eyeY: 0 };

/** A blink on the way from one look to the next. */
const blink = (act: Act): Beat[] => [
  { frame: PLATE, eyes: 'idle-03', ms: PUPPET_BLINK.half, act },
  { frame: PLATE, eyes: 'idle-04', ms: PUPPET_BLINK.closed },
  { frame: PLATE, eyes: 'idle-05', ms: PUPPET_BLINK.opening },
];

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

const DEG = Math.PI / 180;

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

export const GESTURES: Partial<Record<CharacterId, readonly Gesture[]>> = {
  rocky: [ready, scratch, fan],
};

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

  constructor(scene: Phaser.Scene, ctrl: Controller, cast: () => readonly CharacterActor[], params: URLSearchParams) {
    this.scene = scene;
    this.ctrl = ctrl;
    this.cast = cast;
    this.rules = GESTURES[params.get('gestures') as CharacterId] ?? [];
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
    const g = this.rules.find((r) => r.id === id);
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
    };
    const parts = Object.entries(g.parts(spots, (ms) => ms * (0.85 + 0.3 * Math.random()))) as Array<[CharacterId, Beat[]]>;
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
