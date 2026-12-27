/**
 * The opening "The hill blinks" (docs/TRAILER_POLISH.md decision 21) and its return.
 *
 *   hill         (8 s) a butterfly lands on a green ridge; the ridge opens an eye: it is
 *                Giganto. His breath carries it to Czupur's crest, and the fastest friend has
 *                to keep absolutely still. A leaf passes, and everybody stands on the welcome screen;
 *   hill-return  (2.5 s) the same in one breath, on the welcome screen's own sand.
 *
 * It is one shot. The friends stand in their welcome places from the first frame, so the camera
 * only has to pull back to land exactly on the live screen: no other pictures, no jump.
 * Everything on screen is a function of the time since the tap (`hillShot`), so any frame can be
 * drawn on its own; `HillOpening` only reads that function and lays it on the scene. The friends'
 * bending pictures are borrowed for the time of the opening (`borrow`): their pose comes from here,
 * and they are given back at rest.
 */
import Phaser from 'phaser';
import type { CharacterActor } from './actor';
import type { Eyes } from './actorTiming';
import { ASSETS, assetUrl } from './assets';
import { spring } from './motion';
import type { OpeningHost } from './opening';
import type { Hello } from './openingVoices';
import { bendPoint, MOVES, REST, type Motor, type Pose, type Rig } from './puppet';
import type { CharacterId, Point } from '../domain/types';
import { isPhone, type Rect } from '../platform/layout';

export type HillMode = 'hill' | 'hill-return';

/** One leaf of the curtain in front of the screen: moved from its closed place (px, degrees). */
export interface LeafPose {
  x: number;
  y: number;
  r: number;
}

export interface HillHost extends OpeningHost {
  /** The welcome screen's backdrop. */
  backdrop(): Phaser.GameObjects.Image;
  /** The leaf curtain's eight layers: back, mid, front-top, front-bottom, left then right; null puts it away. `held`: how much of the sway from before the tap is still in them; `joint`: where the two sides meet as they cross the screen. */
  leaves(poses: readonly LeafPose[] | null, held?: number, joint?: number): void;
  /** The jungle, 0..1 of its usual level, reached in about `ms`. */
  ambience(level: number, ms: number): void;
  /** The opening's own music comes in, `t` ms after the tap. */
  music(t: number): void;
  /** The welcome screen's music fades in, or follows the opening's own; `cut`: the opening was cut short. */
  bed(ms: number, cut?: boolean): void;
  /** The leaves are pushed aside. */
  rustle(gain: number): void;
  /** Giganto breathes out. */
  rumble(gain: number): void;
  /** One of the four small friends says hello (in silence when voices are off). */
  hello(): Hello;
}

// ---------------------------------------------------------------------------
// Time

const DEG = Math.PI / 180;
const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** How far `t` is from `a` to `b`, 0..1. */
const part = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));
/** Starts and stops softly. */
const soft = (u: number): number => u * u * u * (u * (6 * u - 15) + 10);
const sine = (u: number): number => 0.5 - 0.5 * Math.cos(Math.PI * u);
/** Up from `a` to `b`, down from `c` to `d`. */
const bump = (t: number, a: number, b: number, c: number, d: number): number => sine(part(t, a, b)) * (1 - sine(part(t, c, d)));

export type Keys = ReadonlyArray<readonly [at: number, value: number]>;

/**
 * A value led through its keys on one smooth line: it keeps its speed through a key on the way,
 * never swings past one, and stops only where it turns or where two keys are equal.
 */
export function track(keys: Keys, t: number): number {
  const n = keys.length;
  const first = keys[0] as readonly [number, number];
  const last = keys[n - 1] as readonly [number, number];
  if (t <= first[0]) return first[1];
  if (t >= last[0]) return last[1];
  let i = 0;
  while (t > (keys[i + 1] as readonly [number, number])[0]) i++;
  const at = (k: number): readonly [number, number] => keys[k] as readonly [number, number];
  const slope = (k: number): number => (at(k + 1)[1] - at(k)[1]) / (at(k + 1)[0] - at(k)[0]);
  // Fritsch-Carlson: the harmonic mean of the slopes on both sides, none at an end or a turn.
  const speed = (k: number): number => {
    if (k === 0 || k === n - 1) return 0;
    const a = slope(k - 1);
    const b = slope(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const [t0, v0] = at(i);
  const [t1, v1] = at(i + 1);
  const h = t1 - t0;
  const u = (t - t0) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * speed(i) + (3 * u2 - 2 * u3) * v1 + (u3 - u2) * h * speed(i + 1);
}

// ---------------------------------------------------------------------------
// The stage

/** A friend's picture where it stands on the welcome screen. */
export interface Stand {
  rig: Rig;
  /** Screen rect of its whole canvas. */
  box: Rect;
}

export interface Stage {
  vw: number;
  vh: number;
  cast: Readonly<Record<CharacterId, Stand>>;
}

/** Where the butterfly sits: on Giganto's nose, on Czupur's crest (px on their canvases). */
const NOSE: Point = { x: 925, y: 334 };
const CREST: Point = { x: 556, y: 25 };
/** From here up the crest gives way under the butterfly. */
const CREST_ROOT = 330;
/** The butterfly is a little bigger away from Giganto's nose, so it keeps its size on the screen as the camera leaves. */
const FAR = 1.75;

/** A point of a friend's picture on the screen, bent by a pose. */
function onStage(s: Stand, p: Pose, at: Point): Point {
  const b = bendPoint(s.rig, p, at.x, at.y);
  const [cw, ch] = s.rig.canvas;
  return { x: s.box.x + (b.x / cw) * s.box.w, y: s.box.y + (b.y / ch) * s.box.h };
}

// ---------------------------------------------------------------------------
// The score

/** What the camera sees: the top left corner (px of the welcome screen) and how close it is. */
export interface View {
  x: number;
  y: number;
  zoom: number;
}

/** The butterfly: where its feet are, its size (px of the welcome screen per painted px), its lean, how far each pair of wings is open (rad, 0 folded). */
export interface Fly {
  x: number;
  y: number;
  size: number;
  turn: number;
  fore: number;
  hind: number;
  /** 1 while it stands on something (then its feet do not move against it), 0 in the air. */
  weight: number;
  shown: boolean;
}

export interface Shot {
  view: View;
  poses: Record<CharacterId, Pose>;
  lids: Partial<Record<CharacterId, Eyes>>;
  /** Giganto's upper and lower lid in the close-up: 1 shut, 0 open. */
  lid: { upper: number; lower: number };
  /** Czupur runs in from the right (px). */
  rocky: number;
  /** How far the tip of the crest gives (rad). */
  crest: number;
  fly: Fly;
  leaves: LeafPose[];
  /** The distant jungle: how far it has moved (share of the screen) and its scale over the cover fit; null: only sand. */
  canopy: { x: number; y: number; scale: number } | null;
  /** Left of this line (screen px) it is still the jungle, right of it the welcome screen. */
  seam: number;
  /** Giganto's breath on the leaves in front (degrees). */
  breeze: number;
}

/** The moments everything hangs on (ms from the tap). */
export const BEATS = {
  hill: { lands: 760, lidUp: 2260, lidOpen: 2570, breath: 3207, leaves: 3690, crest: 5310, off: 5880, wipe: 5900, clear: 6900, sign: 6540, signMs: 760, leaf: 7090, leafMs: 490, hello: 7560, end: 8000 },
  'hill-return': { lands: -1000, lidUp: -500, lidOpen: -200, breath: 510, leaves: 670, crest: 1580, off: 1760, wipe: 0, clear: 0, sign: 1220, signMs: 760, leaf: 1760, leafMs: 420, hello: 2180, end: 2520 },
} as const;

/**
 * On a phone held sideways the sign hangs down to Czupur's crest. There it comes only when the
 * butterfly has left, and the butterfly leaves to the open side, over Giganto.
 */
const isLow = (vw: number, vh: number): boolean => isPhone(vw, vh) && vw > vh;
const LOW_RETURN = { sign: 1800, signMs: 700, leaf: 2060, leafMs: 420 } as const;

/** The curtain layers in the order they are drawn. */
const LAYERS = ['back', 'mid', 'front-top', 'front-bottom'] as const;

/** Everything on screen at `t` ms after the tap. */
export function hillShot(mode: HillMode, s: Stage, t: number): Shot {
  const b = BEATS[mode];
  const first = mode === 'hill';
  const { vw, vh, cast } = s;
  const tall = vh > vw;
  const low = isLow(vw, vh);
  const { giganto, rocky } = cast;
  /** One px of Giganto's canvas on the welcome screen. */
  const g = giganto.box.w / giganto.rig.canvas[0];

  // --- Where the butterfly is, seen from the friends (their eyes follow it a moment later).
  const nose = onStage(giganto, REST, NOSE);
  const crest = onStage(rocky, REST, CREST);
  const flight = (at: number): number => part(at, b.leaves, b.crest);
  /** From the nose up on his breath, over, and down onto the crest. */
  const arc = (u: number, from: Point, to: Point): Point => {
    const gap = to.x - from.x;
    // As high as the frame allows.
    const top = Math.min(from.y, to.y) - Math.min(gap * (tall ? 1.1 : 0.62), ((gap * 2.85 * vh) / vw) * 0.3);
    const p1 = { x: from.x + gap * 0.12, y: top };
    const p2 = { x: to.x - gap * 0.02, y: top + gap * 0.12 };
    const v = 1 - u;
    return {
      x: v * v * v * from.x + 3 * v * v * u * p1.x + 3 * v * u * u * p2.x + u * u * u * to.x,
      y: v * v * v * from.y + 3 * v * v * u * p1.y + 3 * v * u * u * p2.y + u * u * u * to.y,
    };
  };
  const along = (at: number): number => {
    // Lifted slowly, carried, set down gently.
    const u = flight(at);
    return mix(soft(u), sine(u), 0.5);
  };
  const out = (at: number, from: Point): Point => {
    const u = part(at, b.off, first ? b.off + 620 : b.end - 60);
    const e = u * u * (2 - u);
    if (low && !first) return { x: mix(from.x, -vw * 0.04, sine(u)), y: from.y - vh * 0.34 * Math.sin((Math.PI / 2) * sine(u)) };
    return first
      ? { x: from.x + vw * 0.2 * e, y: from.y - vh * 0.34 * Math.sin((Math.PI / 2) * e) }
      : { x: mix(from.x, vw * 1.03, sine(u)), y: from.y - vh * 0.1 * Math.sin(Math.PI * u) + (vh * 0.93 - from.y) * u * u * u };
  };
  /** Roughly where it is (rest poses): what the friends look at. */
  const seen = (at: number): Point => (at >= b.off ? out(at, crest) : at >= b.leaves ? arc(along(at), nose, crest) : nose);

  // --- The friends.
  const look = (id: CharacterId, late: number, eye: Point): Point => {
    const from = onStage(cast[id], REST, eye);
    const to = seen(t - late);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const far = Math.hypot(dx, dy, 34 * (g / 0.298));
    return { x: dx / far, y: dy / far };
  };
  const eyes = (id: CharacterId, at: Point, k = 1): Partial<Pose> => {
    const max = (MOVES[id]?.limit.eye ?? 0.05) * k;
    return { eyeX: at.x * max, eyeY: at.y * max };
  };
  const home = 1 - soft(part(t, b.end - (first ? 1300 : 700), b.end - 250));
  const poses = {} as Record<CharacterId, Pose>;

  // Giganto: one breath in under the butterfly, one out that lifts it; the head tips after it.
  // The eye opens nearly all the way and stays soft: he is looking at something small on his own nose.
  const shut = 1 - sine(part(t, b.lidUp, b.lidOpen));
  const gentle = 1 - sine(part(t, b.leaves - 280, b.leaves - 40));
  const lid = { upper: Math.max(shut, 0.2 * gentle), lower: Math.max(shut, 0.55 * sine(part(t, b.lidOpen, b.lidOpen + 420)) * gentle) };
  const inhale = first ? bump(t, 900, 2000, b.breath, b.breath + 1150) + 0.75 * bump(t, 4700, 5700, 6300, 7500) : bump(t, -600, 480, b.breath, b.breath + 900);
  const tip = first ? bump(t, 3100, 3880, 5000, 6600) : bump(t, 0, 520, 1000, 1900);
  const his = look('giganto', 150, { x: 605, y: 330 });
  // The eye opens looking ahead of him, then finds the feet on his nose.
  const found = first ? soft(part(t, b.lidUp + 170, b.lidUp + 520)) : 1;
  poses.giganto = { ...REST, breath: 0.012 * inhale, head: 1.5 * DEG * tip, low: 0.35 * DEG * tip, high: 0.35 * DEG * tip, eyeX: mix(-0.06, 0.11 * his.x, found) * home, eyeY: mix(0.02, 0.11 * his.y, found) * home };

  // Czupur: runs in, brakes once (the crest swings on), looks up, and then nothing moves at all.
  const run = first ? part(t, 3560, 4080) : 1;
  const braked = first ? (t - 4000) / 1000 : 9;
  const swing = first ? (braked < 0 ? 5 * sine(part(t, 3560, 3800)) : 5 * (1 - spring(braked, 0.38, 1.5))) : 0;
  const swung = first ? (braked < 0.17 ? 5 * sine(part(t, 3730, 3970)) : 5 * (1 - spring(braked - 0.17, 0.38, 1.5))) : 0;
  const still = 1 - sine(part(t, b.off + 40, b.off + 520));
  const mine = look('rocky', 90, { x: 460, y: 350 });
  const lean = first ? 0 : -3 * DEG * bump(t, b.leaves + 60, b.leaves + 420, b.leaves + 470, b.leaves + 760);
  poses.rocky = {
    ...REST,
    low: swing * DEG + lean, high: swung * DEG + lean, head: (0.5 * swung - 1.5 * bump(t, b.leaves + 600, b.crest - 200, b.off + 60, b.off + 700)) * DEG + lean,
    stretch: 0.022 * bump(t, b.leaves + 700, b.crest - 120, b.off + 80, b.off + 420) - 0.03 * bump(t, b.off + 200, b.off + 420, b.off + 480, b.off + (first ? 900 : 740)),
    ...eyes('rocky', mine), iris: 0.08 * bump(t, b.crest - 60, b.crest + 120, b.off, b.off + 300) * still,
  };

  // Miłka: her eyes go first, the heavy head with its frill floats after them.
  const hers = look('tiny', 60, { x: 420, y: 560 });
  const float = look('tiny', 320, { x: 420, y: 560 });
  const turn = bump(t, b.leaves + 500, b.crest - 250, b.off + (first ? 500 : 180), b.off + (first ? 1300 : 740)) * 5 * DEG;
  poses.tiny = { ...REST, low: turn * float.x, high: turn * float.x, head: turn * float.x * 0.55, stretch: 0.02 * bump(t, b.crest - 500, b.crest, b.off, b.off + 700), ...eyes('tiny', hers) };
  poses.mazu = { ...REST, ...eyes('mazu', look('mazu', 80, { x: 500, y: 300 })) };
  poses.bill = { ...REST, ...eyes('bill', look('bill', 140, { x: 350, y: 270 })) };
  for (const id of ['rocky', 'tiny', 'mazu', 'bill'] as const) {
    poses[id].eyeX *= home;
    poses[id].eyeY *= home;
  }
  const lids: Shot['lids'] = {};
  if (shut > 0.66) lids.giganto = 'idle-04';
  else if (shut > 0.12) lids.giganto = 'idle-05';

  // --- The camera: a point it keeps in the frame, where in the frame, and how wide it sees.
  const dx = crest.x - nose.x;
  const c: { at: Keys; x: Keys; y: Keys; wide: Keys } = first
    ? {
        at: [[b.leaves - 200, 0], [4560, 1]],
        x: [[0, 0.55], [880, 0.53], [2030, 0.68], [2950, 0.66], [3600, 0.66], [4560, 0.77], [b.crest, 0.55], [b.off, 0.55], [7190, crest.x / vw]],
        y: tall
          ? [[0, 1.25], [640, 0.7], [900, 0.675], [1500, 0.62], [2030, 0.53], [2950, 0.47], [3600, 0.47], [4560, 0.44], [b.crest, 0.42], [b.off, 0.42], [7190, crest.y / vh]]
          : [[0, 1.3], [640, 0.765], [900, 0.73], [2030, 0.57], [2950, 0.48], [3600, 0.48], [4560, 0.35], [b.crest, 0.31], [b.off, 0.31], [7190, crest.y / vh]],
        wide: [[0, 440 * g], [880, 405 * g], [2030, 620 * g], [2950, 990 * g], [3600, 1010 * g], [4560, dx * 2.85], [b.crest, dx * 2.7], [b.off, dx * 2.72], [7190, vw]],
      }
    : {
        at: [[620, 0], [1580, 1]],
        x: [[0, 0.43], [480, 0.43], [1580, crest.x / vw]],
        y: [[0, 0.38], [480, 0.38], [990, 0.39], [1580, crest.y / vh]],
        wide: [[0, dx * 1.95], [480, dx * 2], [990, dx * 2.5], [1580, vw]],
      };
  const m = track(c.at, t);
  const focus = { x: mix(nose.x, crest.x, m), y: mix(nose.y, crest.y, m) };
  const zoom = vw / Math.exp(track(c.wide.map(([k, v]) => [k, Math.log(v)] as const), t));
  const view: View = { x: focus.x - (track(c.x, t) * vw) / zoom, y: focus.y - (track(c.y, t) * vh) / zoom, zoom };
  // The friends are painted down to the waist: the edge they stand on stays below the frame, or, on
  // an upright screen, behind the big leaves at its foot: it is down before the passing leaves let it be seen again.
  const floor = tall && first ? mix(mix(1, 0.8, part(zoom, 1, 2.4)), 1, sine(part(t, b.wipe, b.wipe + SWEPT))) : 1;
  view.y = Math.min(view.y, vh - (vh / zoom) * floor);

  // --- The butterfly.
  const size = (g * 138) / 815;
  const noseNow = onStage(giganto, poses.giganto, NOSE);
  const crestGives = first ? 2 * DEG * bump(t, b.crest, b.crest + 170, b.off, b.off + 190) : 1.6 * DEG * bump(t, b.crest, b.crest + 110, b.off, b.off + 120);
  const crestNow = crestPoint(rocky, poses.rocky, crestGives);
  const beat = (hz: number): number => {
    // The stroke down is quicker than the way up.
    const u = ((t / 1000) * hz) % 1;
    return u < 0.42 ? sine(u / 0.42) : 1 - sine((u - 0.42) / 0.58);
  };
  let fly: Fly;
  if (t < b.lands) {
    // It flies up from the leaf the finger has pressed and comes down on the ridge.
    const u = part(t, 60, b.lands);
    const v = 1 - u;
    const sx = v * v * v * 0.5 + 3 * v * v * u * 0.42 + 3 * v * u * u * 0.66 + u * u * u * 0.53;
    const sy = v * v * v * 0.6 + 3 * v * v * u * 0.3 + 3 * v * u * u * 0.26 + u * u * u * 0.73;
    const k = soft(part(u, 0.35, 1));
    const free = { x: view.x + (sx * vw) / zoom, y: view.y + (sy * vh) / zoom };
    const open = 0.25 + 1.15 * beat(5.2) * (1 - 0.5 * soft(part(u, 0.7, 1)));
    fly = { x: mix(free.x, noseNow.x, k), y: mix(free.y, noseNow.y, k), size: size * mix(1.25, 1, soft(u)), turn: 16 * DEG * (1 - soft(part(u, 0.55, 1))), fore: open, hind: open, weight: part(t, b.lands - 90, b.lands), shown: t > 60 };
  } else if (t < b.leaves) {
    // The wings fold, one pair a moment after the other, and then breathe.
    const since = t - b.lands;
    const fold = (late: number): number => 0.95 * (1 - spring(Math.max(0, since - late) / 1000, 0.62, 2.1));
    const idle = 0.2 * sine((since % 1900) / 950) * part(since, 500, 900) * (1 - part(t, b.leaves - 260, b.leaves - 60));
    // His breath reaches it: the wings open a little before the feet let go.
    const ready = 0.55 * soft(part(t, b.leaves - 220, b.leaves));
    fly = { ...noseNow, size: first ? size : size * FAR, turn: poses.giganto.head, fore: Math.abs(fold(0)) + idle + ready, hind: Math.abs(fold(110)) + 0.8 * idle + 0.8 * ready, weight: 1, shown: true };
  } else if (t < b.crest) {
    const u = along(t);
    const f = flight(t);
    const p = arc(u, noseNow, crestNow);
    const alive = bump(f, 0, 0.12, 0.88, 1);
    // Carried, not flying: the wings are held open like a sail, with a few strokes to steer.
    const stroke = mix(0.5, 0.08 + 0.92 * beat(first ? 3.4 : 5), bump(f, 0.1, 0.3, 0.86, 1));
    const folded = 1 - soft(part(f, 0.9, 1));
    fly = {
      x: p.x + 5 * g * Math.sin(f * 17) * alive, y: p.y - 14 * g * stroke * alive,
      size: size * (first ? mix(1, FAR, soft(f)) : FAR), turn: (24 * bump(f, 0.02, 0.3, 0.62, 1) - 5 * bump(f, 0.6, 0.8, 0.86, 1)) * DEG,
      fore: mix(0.95, stroke, folded), hind: mix(0.95, stroke * 0.92, folded), weight: Math.max(1 - part(t, b.leaves, b.leaves + 110), part(t, b.crest - 90, b.crest)), shown: true,
    };
  } else if (t < b.off) {
    const since = t - b.crest;
    const fold = (late: number): number => 0.95 * (1 - spring(Math.max(0, since - late) / 1000, 0.7, 2.4));
    const ready = 0.5 * soft(part(t, b.off - 120, b.off));
    fly = { ...crestNow, size: size * FAR, turn: poses.rocky.head + crestGives, fore: Math.abs(fold(0)) + ready, hind: Math.abs(fold(90)) + 0.8 * ready, weight: 1, shown: true };
  } else {
    const p = out(t, crestNow);
    const open = 0.25 + 1.15 * beat(4.6);
    fly = { ...p, size: size * mix(FAR, first ? 2.1 : 1.3, part(t, b.off, b.end)), turn: 14 * DEG * soft(part(t, b.off, b.off + 200)), fore: open, hind: open * 0.92, weight: 1 - part(t, b.off, b.off + 90), shown: first ? t < b.off + 620 : t < b.end - 60 };
  }

  // --- The leaves in front, and the big ones that pass while the jungle turns into the sand.
  const high = Math.max(vh / (1 - 2 * (ASSETS.entry.overscan / ASSETS.entry.canvas[1])), vw * 0.63);
  const across = (high * ASSETS.entry.canvas[0]) / ASSETS.entry.canvas[1];
  const pass = first ? sine(part(t, b.wipe, b.clear)) : 1;
  const seam = first ? mix(vw + across * 0.5, -across * 1.15, pass) : -across * 1.15;
  const leaves = [-1, 1].flatMap((side) =>
    LAYERS.map((name, i): LeafPose => {
      const front = i > 1;
      const sway = Math.sin(t / 900 + i * 1.7 + side) * (front ? 1 : 0.4) * part(t, 0, 700);
      const o: Keys = !first
        ? [[0, 0], [480, front ? (tall ? 0.7 : 0.42) : 0.7], [tall ? 900 : 1150, 1.2]]
        : front
          ? [[0, 0], [name === 'front-top' ? 760 : 900, name === 'front-top' ? 0.2 : 0.24], [2030, side < 0 ? 0.44 : 0.36], [3600, side < 0 ? 0.46 : 0.4], [4560, side < 0 ? 0.4 : 0.42], [b.crest, side < 0 ? 0.38 : 0.56], [b.off, side < 0 ? 0.36 : 0.5]]
          : [[0, 0], [140, 0.02], [900, 1.2]];
      // On an upright screen each side is wider than the screen: there it is led by where its inner edge falls.
      const bottom = name === 'front-bottom';
      // (Never inwards: the painting ends in a straight line just outside the screen.)
      const edge = Math.max(0, across - vw * (bottom ? 1.12 : 0.44 - 0.3 * track(o, t)));
      const aside = tall && front && first ? edge * sine(part(t, 0, 760)) : track(o, t) * across;
      const pose = { x: side * aside, y: 0, r: side * -track(o, t) * 6 + sway * 0.5 };
      if (name === 'front-top') pose.y = -0.05 * track(o, t) * high;
      if (bottom) pose.y = (tall ? track([[0, 0], [760, 0.07], [2400, 0.1], [4300, 0.185]], t) : 0.12 * track(o, t)) * high;
      if (!first || t < b.wipe) return pose;
      const gather = sine(part(t, b.wipe, b.wipe + 330));
      if (side > 0) return { x: mix(pose.x, 0, front ? 1 : gather) + (seam - vw), y: mix(pose.y, 0, gather), r: mix(pose.r, 0, gather) };
      // The left curtain leaves to the left, then follows the right one across.
      // On an upright screen its big leaf stays at the foot until it is covered: the flat waists and roots are behind it.
      const gone = tall && bottom ? 0 : sine(part(t, b.wipe, b.wipe + 190));
      if (seam > vw * 0.98) return { ...pose, x: mix(pose.x, -across * 1.2, gone) };
      return { x: seam - 2, y: 0, r: 0 };
    }),
  );

  return {
    view, poses, lids, lid, fly, leaves, seam,
    crest: crestGives,
    rocky: (1 - (1 - (1 - run) ** 2)) * dx * 1.1,
    canopy: first && pass < 1 ? { x: track([[0, 0], [900, 0.01], [2030, 0.035], [3600, 0.05], [4560, -0.02], [b.off, -0.05], [b.clear, -0.09]], t), y: track([[0, 0], [900, -0.07], [2030, -0.045], [3600, -0.03], [4560, 0.01], [b.clear, 0.02]], t), scale: track([[0, 1], [900, 1.22], [2030, 1.17], [3600, 1.12], [4560, 1.1], [b.clear, 1.2]], t) } : null,
    breeze: first ? 4 * bump(t, 3550, 3760, 3900, 4700) : 2.5 * bump(t, b.leaves - 60, b.leaves + 120, b.leaves + 200, b.leaves + 700),
  };
}

/** The friend who says hello lifts its head to the child and tips it for as long as it is heard; a laugh shakes it. */
function greet(p: Pose, since: number, { ms, laugh }: Hello): void {
  const up = bump(since, 0, 150, ms - 260, ms);
  const tip = bump(since, 40, 230, ms - 300, ms);
  p.stretch += (laugh ? 0.02 : 0.045) * up;
  p.head += 5 * DEG * tip;
  p.high += 2 * DEG * tip;
  if (!laugh) return;
  // As the laughs were recorded: five a second, dying down. The head comes a little after the body.
  const ha = (late: number): number => up * (1 - (0.5 * since) / ms) * Math.sin(((since - late) * 2 * Math.PI) / 205);
  p.stretch += 0.032 * ha(0);
  p.head += 1.3 * DEG * ha(55);
}

/** The butterfly's place on the crest, whose upper part gives by `give`. */
function crestPoint(s: Stand, p: Pose, give: number): Point {
  const k = CREST_ROOT - CREST.y;
  return onStage(s, p, { x: CREST.x + Math.sin(give) * k, y: CREST.y + (1 - Math.cos(give)) * k });
}

// ---------------------------------------------------------------------------
// The player

const SHEET = 'intro-hill';
export const CLOSE = 'intro-hill-close';
/** From the start of the leaves' sweep until they fill an upright screen (ms). */
export const SWEPT = 480;
/** A sound this late (ms) has missed its moment. */
const LATE = 500;
const CANOPY = 'intro-canopy';
/** The welcome screen's sand (scene.ts). */
const SAND = 'bg-jungle';
/** Over the welcome screen's backdrop, behind everybody. */
const CANOPY_DEPTH = 0.5;
/** The far wings are in the shade of the near ones. */
const SHADE = 0xb98a62;

/**
 * The jungle covers the sand until the leaves have passed, and the close-up needs the room: until
 * then the sand is off the GPU. Its picture stays at hand, so it is back at once.
 */
function putSandAway(scene: Phaser.Scene): void {
  const sand = scene.textures.get(SAND).source[0];
  if (!sand?.glTexture) return;
  (scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).deleteTexture(sand.glTexture);
  sand.glTexture = null;
}

function bringSand(scene: Phaser.Scene, backdrop: Phaser.GameObjects.Image): void {
  const sand = scene.textures.exists(SAND) ? scene.textures.get(SAND).source[0] : null;
  if (sand && !sand.glTexture) sand.init(scene.game);
  backdrop.setVisible(true);
}

/** Queue the opening's own pictures in the boot preload. */
export function preloadHill(scene: Phaser.Scene, mode: HillMode, backdrop: () => Phaser.GameObjects.Image): void {
  const sheet = (key: string, name: string): void => void scene.load.multiatlas(key, assetUrl(`assets/intro/${name}.json`), assetUrl('assets/intro/'));
  sheet(SHEET, 'hill');
  if (mode !== 'hill') return;
  // A small screen cannot show the finest painting: half of it is a quarter of the memory.
  const px = window.innerWidth * Math.min(2, window.devicePixelRatio || 1);
  sheet(CLOSE, px < 1100 ? 'hill-close-s' : 'hill-close');
  scene.load.image(CANOPY, assetUrl(ASSETS.entry.backing.image));
  scene.load.once(`filecomplete-image-${SAND}`, () => putSandAway(scene));
  scene.events.once(Phaser.Scenes.Events.CREATE, () => {
    hangCanopy(scene);
    backdrop().setVisible(false);
  });
}

/**
 * The clearing behind the closed leaves is drawn by the game from the moment it can be: the page's
 * own copy of the same picture (ui.ts) is let go before the first tap, not held twice.
 */
function hangCanopy(scene: Phaser.Scene): void {
  const far = scene.add.image(0, 0, CANOPY).setName(CANOPY).setDepth(CANOPY_DEPTH);
  const fit = (): void => void far.setPosition(window.innerWidth / 2, window.innerHeight / 2).setScale(Math.max(window.innerWidth / far.width, window.innerHeight / far.height));
  scene.scale.on(Phaser.Scale.Events.RESIZE, fit);
  far.once(Phaser.GameObjects.Events.DESTROY, () => scene.scale.off(Phaser.Scale.Events.RESIZE, fit));
  fit();
}

interface FlyRig {
  canvas: [number, number];
  root: [number, number];
  back: number;
  feet: [number, number];
}

/** The painted butterfly in pieces: one body, and each wing turned about the line of its back. */
class Butterfly {
  readonly body: Phaser.GameObjects.Container;
  /** Its weight on what it stands on. */
  readonly shade: Phaser.GameObjects.Image;
  private readonly wings: Array<{ hinge: Phaser.GameObjects.Container; near: boolean; pair: 'fore' | 'hind' }> = [];

  constructor(scene: Phaser.Scene, depth: number) {
    const rig = (scene.textures.get(SHEET).customData as { fly: FlyRig }).fly;
    const [cw, ch] = rig.canvas;
    const [rx, ry] = rig.root;
    const [fx, fy] = rig.feet;
    this.shade = scene.add.image(0, 0, 'spark').setTint(0x26330a).setDepth(depth - 0.1);
    this.body = scene.add.container(0, 0).setDepth(depth);
    const wing = (pair: 'fore' | 'hind', near: boolean): void => {
      const img = scene.add.image(0, 0, SHEET, `fly/${pair}`).setOrigin(rx / cw, ry / ch).setAngle(-rig.back);
      if (!near) img.setTint(SHADE);
      const hinge = scene.add.container(rx - fx, ry - fy, [img]).setAngle(rig.back);
      this.wings.push({ hinge, near, pair });
      this.body.add(hinge);
    };
    wing('fore', false);
    wing('hind', false);
    this.body.add(scene.add.image(0, 0, SHEET, 'fly/body').setOrigin(fx / cw, fy / ch));
    wing('fore', true);
    wing('hind', true);
  }

  pose(f: Fly): void {
    this.body.setVisible(f.shown).setPosition(f.x, f.y).setScale(f.size).setRotation(f.turn);
    const wide = 300 * f.size;
    this.shade.setVisible(f.shown && f.weight > 0).setAlpha(0.5 * f.weight).setPosition(f.x, f.y + wide * 0.05).setRotation(f.turn).setDisplaySize(wide, wide * 0.22);
    for (const { hinge, near, pair } of this.wings) {
      const open = f[pair];
      // Seen a little from above: the far wing stays tall as they open, the near one comes at us.
      hinge.setScale(1, Math.cos(open) + (near ? -0.3 : 0.3) * Math.sin(open)).setVisible(near || open > 0.03);
    }
  }
}

interface CloseRig {
  boxes: Record<string, [number, number, number, number]>;
  iris: [number, number];
  crease: Array<[number, number]>;
  upper: Array<[number, number]>;
  lower: Array<[number, number]>;
}

/** The parts of the head, in the order they are drawn: what is seen through the opening of the eye comes first. */
const HEAD = ['white', 'iris', 'back', 'spike', 'jaw', 'brow', 'ridge'] as const;
/** The finer painting gives way to the plate as the camera leaves with the butterfly (ms after it lets go). */
const CLOSE_OUT = [60, 460] as const;

/**
 * Giganto's head painted finer (tools/art/hill.py), laid over his plate while the camera is close.
 * It bends with the plate and is the same drawing, so it comes and goes unseen. Its eye opens the
 * way an eye does: the shut lid is parted along its crease, the upper half folds up to the brow.
 */
class CloseUp {
  private readonly scene: Phaser.Scene;
  private readonly rig: Rig;
  private readonly close: CloseRig;
  private readonly head: Phaser.GameObjects.Mesh2D;
  private readonly lid: Phaser.GameObjects.Mesh2D;
  /** Where each vertex rests (px of the plate's canvas), in the order of the mesh. */
  private readonly at: Array<{ x: number; y: number; eye: 'white' | 'iris' | null }> = [];
  private readonly lidAt: Array<{ x: number; y: number; k: number; upper: boolean }> = [];

  constructor(scene: Phaser.Scene, rig: Rig, depth: number) {
    this.scene = scene;
    this.rig = rig;
    const tex = scene.textures.get(CLOSE);
    this.close = (tex.customData as { close: CloseRig }).close;
    const source = tex.source[0] as Phaser.Textures.TextureSource;
    /** The painted part of a piece: its rect on the canvas, and the texture under any point of it. */
    const piece = (name: string): { rect: [number, number, number, number]; uv: (x: number, y: number) => [number, number] } => {
      const f = tex.get(name);
      const [x0, y0, x1, y1] = this.close.boxes[name] as [number, number, number, number];
      const kx = f.realWidth / (x1 - x0);
      const ky = f.realHeight / (y1 - y0);
      return {
        rect: [x0 + f.x / kx, y0 + f.y / ky, x0 + (f.x + f.cutWidth) / kx, y0 + (f.y + f.cutHeight) / ky],
        uv: (x, y) => [(f.cutX + (x - x0) * kx - f.x) / source.width, 1 - (f.cutY + (y - y0) * ky - f.y) / source.height],
      };
    };
    const mesh = (vertices: number[], grids: Array<[first: number, cols: number, rows: number]>): Phaser.GameObjects.Mesh2D => {
      const indices: number[] = [];
      for (const [first, cols, rows] of grids)
        for (let r = 0; r + 1 < rows; r++)
          for (let c = 0; c + 1 < cols; c++) {
            const i = first + r * cols + c;
            indices.push(i, i + 1, i + cols, 0, i + 1, i + cols, i + cols + 1, 0);
          }
      const m = scene.add.mesh2d(0, 0, CLOSE, vertices, indices).setDepth(depth);
      m.indicesOrdered = indices;
      m.useOrderedIndices = true;
      return m;
    };

    const v: number[] = [];
    const grids: Array<[number, number, number]> = [];
    for (const name of HEAD) {
      const { rect: [x0, y0, x1, y1], uv } = piece(name);
      const eye = name === 'white' || name === 'iris' ? name : null;
      const n = eye ? 2 : 7;
      grids.push([this.at.length, n, n]);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const x = mix(x0, x1, c / (n - 1));
          const y = mix(y0, y1, r / (n - 1));
          this.at.push({ x, y, eye });
          v.push(0, 0, ...uv(x, y));
        }
    }
    this.head = mesh(v, grids);

    const lid = piece('lid');
    const [x0, y0, x1, y1] = lid.rect;
    const lv: number[] = [];
    const lids: Array<[number, number, number]> = [];
    const cols = 31;
    const rows = 4;
    for (const upper of [true, false]) {
      lids.push([this.lidAt.length, cols, rows]);
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const x = mix(x0, x1, c / (cols - 1));
          // 0 at the lid's root, 1 at its edge.
          const k = upper ? r / (rows - 1) : 1 - r / (rows - 1);
          const y = mix(upper ? y0 : y1, along(this.close.crease, x), k);
          this.lidAt.push({ x, y, k, upper });
          lv.push(0, 0, ...lid.uv(x, y));
        }
    }
    this.lid = mesh(lv, lids);
  }

  /** `box`: where the plate's canvas is on the screen. */
  pose(box: Rect, p: Pose, upper: number, lower: number, alpha: number): void {
    const [cw, ch] = this.rig.canvas;
    const eye = this.rig.eyes.l.width;
    const put = (m: Phaser.GameObjects.Mesh2D, i: number, x: number, y: number): void => {
      const b = bendPoint(this.rig, p, x, y);
      m.vertices[i * 4] = b.x;
      m.vertices[i * 4 + 1] = b.y;
    };
    this.at.forEach((a, i) => {
      const [cx, cy] = this.close.iris;
      // As the painting fades, what lies behind its eyelids would show through them: from its first
      // moment on the plate's own eye, the same drawing, looks out instead.
      if (a.eye && alpha < 1) return put(this.head, i, cx, cy);
      if (a.eye !== 'iris') return put(this.head, i, a.x, a.y);
      put(this.head, i, cx + (a.x - cx) * (1 + p.iris) + p.eyeX * eye, cy + (a.y - cy) * (1 + p.iris) + p.eyeY * eye);
    });
    this.lidAt.forEach((a, i) => {
      const crease = along(this.close.crease, a.x);
      const open = along(a.upper ? this.close.upper : this.close.lower, a.x);
      put(this.lid, i, a.x, a.y + (open - crease) * (1 - (a.upper ? upper : lower)) * a.k * a.k);
    });
    // Almost open, the lid gives way to the open eye's own painted folds.
    const shown = sine(part(Math.max(upper, lower), 0, 0.12));
    for (const [m, a] of [[this.head, alpha], [this.lid, alpha * shown]] as const) m.setPosition(box.x, box.y).setScale(box.w / cw, box.h / ch).setAlpha(a).setVisible(a > 0);
  }

  destroy(): void {
    this.head.destroy();
    this.lid.destroy();
    this.scene.textures.remove(CLOSE);
  }
}

/** A line's height at `x`. */
function along(line: ReadonlyArray<[number, number]>, x: number): number {
  return track(line, x);
}

/** The inside of a friend's puppet the opening needs (actor.ts keeps it to itself). */
interface Borrowed {
  motor: Motor;
  lid: Eyes | null;
  mesh: Phaser.GameObjects.Mesh2D;
  rows: number[];
  cols: number[];
}

export class HillOpening {
  private readonly host: HillHost;
  private readonly mode: HillMode;
  /**
   * The game clock's time at the first frame that begins after the tap. It stands still within a frame, and
   * the tap's own frame can be a long one (the close-up goes to the GPU): counted from there, the picture
   * would jump ahead of its music.
   */
  private t0: number | null = null;
  private readonly asked: number;
  private readonly stage: Stage;
  private readonly borrowed = new Map<CharacterId, Borrowed>();
  private objects: Phaser.GameObjects.GameObject[] = [];
  private fly: Butterfly | null = null;
  private canopy: Phaser.GameObjects.Image | null = null;
  private close: CloseUp | null = null;
  private shot: Shot;
  private t = 0;
  private played = 0;
  private hello: Hello | null = null;
  private finished = false;
  private readonly cues: Array<{ at: number; run: () => void }>;

  constructor(host: HillHost, mode: HillMode) {
    this.host = host;
    this.mode = mode;
    this.asked = host.scene.time.now;
    this.stage = this.measure();
    this.shot = hillShot(mode, this.stage, 0);
    this.cues = this.score();
  }

  /** Picture and sound on one clock. */
  private score(): Array<{ at: number; run: () => void }> {
    const h = this.host;
    const b = BEATS[this.mode];
    const first = this.mode === 'hill';
    /** Heard at its moment or not at all: a page that comes back from hiding does not play all it missed at once. */
    const heard = (at: number, run: () => void): { at: number; run: () => void } => ({ at, run: () => void (this.t - at < LATE && run()) });
    const cues = first
      ? [
          // The jungle keeps low under the music, lowest for the discovery.
          { at: 0, run: () => h.ambience(0.75, 400) },
          heard(127, () => h.rustle(0.4)),
          { at: 1580, run: () => h.ambience(0.25, 420) },
          { at: 2640, run: () => h.ambience(0.5, 460) },
          heard(b.breath, () => h.rumble(0.8)),
          // While Czupur keeps still nobody would see a frame come late; by the sweep it has to be there.
          { at: 5500, run: () => this.unpackSand() },
          { at: b.wipe, run: () => bringSand(this.scene, h.backdrop()) },
          { at: b.wipe, run: () => h.ambience(0.625, 1100) },
          { at: 6037, run: () => h.bed(1950) },
        ]
      : [
          { at: 0, run: () => h.ambience(0.56, 400) },
          heard(527, () => h.rumble(0.5)),
          { at: 1540, run: () => h.bed(980) },
        ];
    const board = !first && isLow(this.stage.vw, this.stage.vh) ? LOW_RETURN : b;
    return [
      ...cues,
      { at: 0, run: () => h.music(this.t) },
      { at: board.sign, run: () => h.step('sign', board.signMs) },
      { at: board.leaf, run: () => h.step('leaf', board.leafMs) },
      heard(b.hello, () => void (this.hello = h.hello())),
      { at: b.end, run: () => this.finish() },
    ].sort((x, y) => x.at - y.at);
  }

  /** The picture is unpacked away from the drawing, then goes back to the GPU. */
  private unpackSand(): void {
    const { scene } = this;
    const image = scene.textures.get(SAND).source[0]?.image as HTMLImageElement | undefined;
    void image?.decode?.().catch(() => undefined).then(() => this.finished || bringSand(scene, this.host.backdrop()));
  }

  private get scene(): Phaser.Scene {
    return this.host.scene;
  }

  private measure(): Stage {
    const cast = {} as Record<CharacterId, Stand>;
    for (const a of this.host.cast()) {
      const s = a.sprite;
      const rig = (this.scene.textures.get(s.texture.key).customData as { rig?: Rig } | undefined)?.rig;
      if (rig) cast[a.id] = { rig, box: { x: s.x, y: s.y - s.displayHeight, w: s.displayWidth, h: s.displayHeight } };
    }
    return { vw: this.host.vw(), vh: this.host.vh(), cast };
  }

  start(): void {
    const scene = this.scene;
    for (const a of this.host.cast()) this.borrow(a);
    this.fly = new Butterfly(scene, this.host.depth.shafts);
    this.objects.push(this.fly.shade, this.fly.body);
    if (this.mode === 'hill' && scene.textures.exists(CLOSE)) this.close = new CloseUp(scene, this.stage.cast.giganto.rig, this.host.depth.popup + 1.5);
    this.canopy = scene.children.getByName(CANOPY) as Phaser.GameObjects.Image | null;
    if (this.canopy) this.objects.push(this.canopy);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick);
    // After the friends have been drawn (their listeners came first).
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.after);
    this.before();
    this.after();
  }

  /** From now on the friend's pose is the score's; the puppet still draws itself. */
  private borrow(a: CharacterActor): void {
    const p = (a as unknown as { puppet: Borrowed | null }).puppet;
    if (!p) return;
    this.borrowed.set(a.id, p);
    p.motor.step = () => {
      p.lid = this.shot.lids[a.id] ?? null;
      p.motor.mouth = this.hello?.who === a.id ? this.says() : 0;
      return Object.assign(p.motor.pose, this.shot.poses[a.id]);
    };
  }

  private readonly tick = (): void => {
    const { now } = this.scene.time;
    if (now > this.asked) this.t0 ??= now;
    this.before();
  };

  private before(): void {
    if (this.finished) return;
    this.t = this.t0 === null ? 0 : this.scene.time.now - this.t0;
    this.shot = hillShot(this.mode, this.stage, this.t);
    if (this.hello) greet(this.shot.poses[this.hello.who], this.t - BEATS[this.mode].hello, this.hello);
    this.lay();
    while (this.t0 !== null && !this.finished && this.played < this.cues.length && (this.cues[this.played] as { at: number }).at <= this.t) (this.cues[this.played++] as { run: () => void }).run();
  }

  /** Camera, backdrops, leaves. */
  private lay(): void {
    const { view, canopy, seam } = this.shot;
    const { vw, vh } = this.stage;
    const cam = this.scene.cameras.main;
    const dpr = cam.width / vw;
    cam.setZoom(dpr * view.zoom).setScroll(view.x, view.y);
    /** Puts a backdrop at a place of the screen, whatever the camera does; it always covers all of it. */
    const pin = (o: Phaser.GameObjects.Image, x: number, y: number, scale: number): void => {
      const w = (o.width * scale) / 2;
      const h = (o.height * scale) / 2;
      o.setPosition(view.x + clamp(x, vw - w, w) / view.zoom, view.y + clamp(y, vh - h, h) / view.zoom).setScale(scale / view.zoom);
    };
    const bg = this.host.backdrop();
    // Far away: it moves and grows less than the friends. In the return its leafy border stays in the frame.
    const near = view.zoom ** (this.mode === 'hill' ? 0.4 : 0.12);
    pin(bg, vw / 2 - view.x * near * 0.6, vh / 2 - view.y * near * 0.25, Math.max(vw / bg.width, vh / bg.height) * near);
    const far = this.canopy;
    if (far) {
      far.setVisible(!!canopy);
      if (canopy) {
        const scale = Math.max(vw / far.width, vh / far.height) * canopy.scale;
        const x = vw * (0.5 + canopy.x);
        pin(far, x, vh * (0.5 + canopy.y), scale);
        const cut = clamp((seam - x) / scale + far.width / 2, 0, far.width);
        far.setCrop(0, 0, cut, far.height);
      }
    }
    this.host.leaves(this.shot.leaves, 1 - sine(part(this.t, 0, 700)), canopy && this.t >= BEATS.hill.wipe ? seam : undefined);
    for (const p of this.host.plants()) p.setData('baseAngle', ((p.getData('restAngle') as number | undefined) ?? 0) + this.shot.breeze);
    const rocky = this.host.cast().find((a) => a.id === 'rocky');
    if (rocky) rocky.sprite.setX(this.stage.cast.rocky.box.x + this.shot.rocky);
  }

  private readonly after = (): void => {
    if (this.finished) return;
    this.bendCrest();
    this.fly?.pose(this.shot.fly);
    if (!this.close) return;
    const out = this.t - BEATS.hill.leaves;
    this.close.pose(this.stage.cast.giganto.box, this.shot.poses.giganto, this.shot.lid.upper, this.shot.lid.lower, 1 - sine(part(out, ...CLOSE_OUT)));
    // The camera never comes back this close: the picture has done its work.
    if (out > CLOSE_OUT[1]) this.letGo();
  };

  /** The mouth of the one who says hello: open while the voice is heard, on the picture it is painted for. */
  private says(): number {
    const { hello } = this;
    return hello?.mouth?.(this.scene.time.now - (this.t0 ?? 0) - BEATS[this.mode].hello) ?? 0;
  }

  /** The friend who says hello is heard past the landing: it goes on moving with it, over its own live motion. */
  private goOnGreeting(): void {
    const { hello, scene } = this;
    const motor = hello && this.borrowed.get(hello.who)?.motor;
    if (!motor) return;
    const began = (this.t0 ?? 0) + BEATS[this.mode].hello;
    const own = motor.step.bind(motor);
    motor.step = (dt) => {
      const since = scene.time.now - began;
      const pose = own(dt);
      if (since < hello.ms) greet(pose, since, hello);
      // Its own mouth closes softly behind the voice; a tap that makes it speak opens it wider.
      motor.mouth = Math.max(motor.mouth, this.says());
      if (since >= hello.ms) delete (motor as { step?: unknown }).step;
      return pose;
    };
  }

  private letGo(): void {
    this.close?.destroy();
    this.close = null;
  }

  /** The tip of the crest gives way: the top row of Czupur's mesh, above his eyes. */
  private bendCrest(): void {
    const p = this.borrowed.get('rocky');
    const give = this.shot.crest;
    if (!p || give === 0 || !p.mesh.visible) return;
    const s = this.host.cast().find((a) => a.id === 'rocky')?.sprite;
    if (!s) return;
    const dx = Math.sin(give) * (CREST_ROOT - CREST.y) * (s.width / this.stage.cast.rocky.rig.canvas[0]);
    for (let i = 0; i < p.cols.length; i++) p.mesh.vertices[i * 4] = (p.mesh.vertices[i * 4] as number) + dx;
  }

  /** Jump to the end state immediately (tap, key or resize). */
  skip(): void {
    if (this.finished) return;
    this.host.bed(1500, true);
    this.finish();
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    const scene = this.scene;
    scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick);
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.after);
    for (const p of this.borrowed.values()) {
      delete (p.motor as { step?: unknown }).step;
      p.lid = null;
      p.motor.wake();
    }
    this.goOnGreeting();
    const { vw, vh } = { vw: this.host.vw(), vh: this.host.vh() };
    const cam = scene.cameras.main;
    cam.setZoom(cam.width / vw).setScroll(0, 0);
    const bg = this.host.backdrop();
    bg.setPosition(vw / 2, vh / 2).setScale(Math.max(vw / bg.width, vh / bg.height));
    for (const p of this.host.plants()) p.setData('baseAngle', (p.getData('restAngle') as number | undefined) ?? 0);
    const rocky = this.host.cast().find((a) => a.id === 'rocky');
    const slot = this.host.castSlots()[this.host.cast().findIndex((a) => a.id === 'rocky')];
    if (rocky && slot) rocky.sprite.setX(slot.x);
    this.letGo();
    bringSand(scene, bg);
    for (const o of this.objects) o.destroy();
    this.objects = [];
    for (const key of [SHEET, CANOPY, CLOSE]) if (scene.textures.exists(key)) scene.textures.remove(key);
    this.host.leaves(null);
    this.host.step('finish', 0);
    this.host.done();
  }
}
