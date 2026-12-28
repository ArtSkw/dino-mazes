import { readFileSync, statSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateMaze, nodeNeighbors, profileFor } from '../../src/domain/maze';
import { TrailEngine } from '../../src/domain/trail';
import type { CharacterId } from '../../src/domain/types';
import { CharacterActor } from '../../src/game/actor';
import { chartDuration, LEAD_IN } from '../../src/game/actorTiming';
import { across, elbow, inPicture, layHand, pieceLength } from '../../src/game/arm';
import { ASSETS } from '../../src/game/assets';
import { CharacterTextures } from '../../src/game/characterTextures';
import { GESTURES, type Spots } from '../../src/game/gestures';
import { ARM_TEMPERS, NAPES } from '../../src/game/greetings';
import { REACTIONS } from '../../src/game/reactions';
import { bendPoint, BLINK_GAP, lookAt, Motor, MOVES, oneBlink, oneBlinkFirst, press, Puppet, PUPPETS, REST, sectionAt, watchTrail, type Beat, type Moves, type Pose, type Rig, type Watch } from '../../src/game/puppet';
import type { Layout } from '../../src/platform/layout';
import { RETIRED, UNUSED_AT_RUNTIME } from '../../vite.config';
import { centerlinePath } from './helpers';

const DIR = 'assets/characters';
interface Sheet {
  textures: Array<{ size: { w: number; h: number }; frames: Array<{ filename: string; spriteSourceSize: { w: number; h: number }; sourceSize: { w: number; h: number } }>; rig: Rig & { decodedBytes: number } }>;
}
const sheetOf = (id: string): Sheet['textures'][number] => (JSON.parse(readFileSync(`public/${DIR}/${id}/puppet/puppet.json`, 'utf8')) as Sheet).textures[0]!;
/** Friends with an arm of their own (arm.ts). */
const ARMED = new Set(Object.keys(ARM_TEMPERS) as CharacterId[]);
/** In the maze: both arms, or a jaw that comes down (tools/art/arm.py). */
const MAZE_SHEET = (id: CharacterId): string => (ARMED.has(id) ? 'arm/both' : 'jaw/jaw');
/** Every friend who has a puppet, shipped or waiting. */
const FRIENDS = Object.keys(MOVES) as CharacterId[];
/** The furthest a friend goes: everything at once to each side. */
const furthest = ({ limit }: Moves): Pose[] => [
  { low: limit.bend / 2, high: limit.bend / 2, head: limit.head, stretch: limit.stretch, breath: limit.breath, eyeX: limit.eye, eyeY: limit.eye, iris: limit.iris, bow: 9 * (Math.PI / 180) },
  { low: -limit.bend / 2, high: -limit.bend / 2, head: -limit.head, stretch: -limit.dip, breath: 0, eyeX: -limit.eye, eyeY: -limit.eye, iris: 0, bow: 0 },
];
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
/** The child everywhere at once: looks, dips, glances and eagerness thrown at him at random (seeded). */
function restless(motor: Motor, dt: number, seconds: number, each: (p: Pose) => void): void {
  let seed = 7;
  const rand = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < seconds; t += dt) {
    if (rand() < 0.05) motor.look = rand() < 0.3 ? null : { bend: rand() * 4 - 2, rise: rand() - 0.5, eyeX: rand() - 0.5, eyeY: rand() - 0.5 };
    if (rand() < 0.03) motor.eager = rand() < 0.5;
    if (rand() < 0.02) motor.dip();
    if (rand() < 0.02) motor.glance(1, 1, { bend: rand() - 0.5, rise: 0, eyeX: 0.04, eyeY: 0 });
    each(motor.step(dt));
  }
}

describe.each(FRIENDS)('puppet pose: %s', (id) => {
  const moves = MOVES[id]!;
  const { rig } = sheetOf(id);
  const [W, H] = rig.canvas;
  const { chest, chin } = rig.spine;
  const grid = Array.from({ length: 21 * 41 }, (_, i) => ({ x: ((i % 21) / 20) * W, y: (Math.floor(i / 21) / 40) * H }));
  const FURTHEST = furthest(moves);

  it('at rest is the painted plate exactly', () => {
    for (const p of grid) {
      const at = bendPoint(rig, REST, p.x, p.y);
      expect(at.x).toBeCloseTo(p.x, 9);
      expect(at.y).toBeCloseTo(p.y, 9);
    }
  });

  it('never lifts or moves the base', () => {
    for (const pose of FURTHEST) {
      for (const p of grid.filter((q) => q.y >= chest)) {
        const at = bendPoint(rig, { ...pose, breath: 0 }, p.x, p.y);
        expect(at.x).toBeCloseTo(p.x, 9);
        expect(at.y).toBeCloseTo(p.y, 9);
      }
      expect(bendPoint(rig, pose, W / 2, H).y).toBeCloseTo(H, 9);
    }
  });

  it('moves the head as one rigid piece: the face is never stretched', () => {
    const head = grid.filter((q) => q.y <= chin);
    for (const pose of FURTHEST) {
      const moved = head.map((p) => bendPoint(rig, pose, p.x, p.y));
      for (let i = 1; i < head.length; i++) expect(dist(moved[i]!, moved[0]!)).toBeCloseTo(dist(head[i]!, head[0]!), 6);
    }
  });

  it('turns the head over the whole neck: no hinge under the jaw', () => {
    const angle = (pose: Pose, s: number): number => {
      const c = sectionAt(rig, pose, chest - s * (chest - chin));
      return Math.atan2(c.sin, c.cos);
    };
    for (const pose of FURTHEST) {
      expect(angle(pose, 1)).toBeCloseTo(pose.head, 6);
      // No tenth of the neck takes more than a fifth of the head's and the neck's largest turn together.
      const most = (Math.abs(pose.head) + Math.abs(pose.low + pose.high) / 2) / 5;
      for (let s = 0; s < 1; s += 0.02) expect(Math.abs(angle(pose, Math.min(1, s + 0.1)) - angle(pose, s))).toBeLessThan(most);
    }
  });

  it('bends without a cut or a fold', () => {
    for (const pose of FURTHEST) {
      for (const x of [rig.spine.x - 90, rig.spine.x, rig.spine.x + 90]) {
        for (let y = 1; y < H; y++) {
          const gap = dist(bendPoint(rig, pose, x, y), bendPoint(rig, pose, x, y - 1));
          expect(gap).toBeGreaterThan(0.4);
          expect(gap).toBeLessThan(1.6);
        }
      }
    }
  });
});

describe.each(FRIENDS)('puppet motion: %s', (id) => {
  const moves = MOVES[id]!;
  const { limit } = moves;
  const { rig } = sheetOf(id);
  const [, H] = rig.canvas;

  it('slows down before its limits: no spring runs into one and stops dead', () => {
    const motor = new Motor(id, 3);
    restless(motor, 1 / 60, 240, (p) => {
      for (const v of [p.low / (limit.bend / 2), p.high / (limit.bend / 2), p.stretch / (p.stretch > 0 ? limit.stretch : limit.dip), p.iris / limit.iris]) expect(Math.abs(v)).toBeLessThan(1);
    });
  });

  it('keeps every limit, whatever he is asked to follow', () => {
    restless(new Motor(id, 3), 1 / 60, 120, (p) => {
      expect(Math.abs(p.low + p.high)).toBeLessThanOrEqual(limit.bend + 1e-9);
      expect(Math.abs(p.head)).toBeLessThanOrEqual(limit.head + 1e-9);
      expect(p.stretch).toBeLessThanOrEqual(limit.stretch);
      expect(p.stretch).toBeGreaterThanOrEqual(-limit.dip);
      expect(p.breath).toBeGreaterThanOrEqual(0);
      expect(p.breath).toBeLessThanOrEqual(limit.breath);
      expect(Math.max(Math.abs(p.eyeX), Math.abs(p.eyeY))).toBeLessThanOrEqual(limit.eye);
      expect(p.iris).toBeLessThanOrEqual(limit.iris);
    });
  });

  it('moves the head without a jump between frames', () => {
    const motor = new Motor(id, 1);
    let last = bendPoint(rig, motor.pose, rig.spine.x, 0);
    let speed = { x: 0, y: 0 };
    restless(motor, 1 / 60, 60, (p) => {
      const at = bendPoint(rig, p, rig.spine.x, 0);
      const v = { x: at.x - last.x, y: at.y - last.y };
      expect(Math.hypot(v.x, v.y)).toBeLessThan(H * 0.02);
      expect(dist(v, speed)).toBeLessThan(H * 0.004);
      last = at;
      speed = v;
    });
  });

  it('turns to the line in one move: no way back, one swell of speed', () => {
    for (const bend of [0.22, 0.55, 0.92, -0.92].map((k) => k * moves.reach)) {
      const motor = new Motor(id, 5);
      for (let i = 0; i < 180; i++) motor.step(1 / 60);
      const from = motor.pose.low + motor.pose.high;
      motor.look = { bend, rise: 0, eyeX: 0, eyeY: 0 };
      const path = Array.from({ length: 48 }, () => {
        const p = motor.step(1 / 60);
        return (p.low + p.high - from) * Math.sign(bend - from);
      });
      const speed = path.map((v, i) => v - (path[i - 1] ?? 0));
      const peak = speed.indexOf(Math.max(...speed));
      expect(Math.min(...speed.slice(0, peak + 1))).toBeGreaterThan(-1e-3);
      for (let i = 1; i <= peak; i++) expect(speed[i]!).toBeGreaterThan(speed[i - 1]! - 1e-4);
      const there = speed.findIndex((v, i) => i > peak && v <= 0);
      const end = there < 0 ? speed.length : there;
      for (let i = peak + 1; i < end; i++) expect(speed[i]!).toBeLessThan(speed[i - 1]! + 1e-4);
      // Then it stays; only a springy neck swings back, by no more than its spring gives (and the sway).
      const [zeta] = moves.spring;
      const most = Math.max(...path);
      expect(most - Math.min(...path.slice(end - 1))).toBeLessThan(moves.sway / 4 + most * Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta)));
    }
  });

  it('is the same movement at 30 and 120 frames a second', () => {
    const run = (dt: number): Pose => {
      const m = new Motor(id, 2);
      m.look = { bend: moves.reach * 0.92, rise: 0.02, eyeX: limit.eye, eyeY: 0 };
      for (let i = 0; i < Math.round(0.6 / dt); i++) m.step(dt);
      return m.pose;
    };
    expect(run(1 / 30).low).toBeCloseTo(run(1 / 120).low, 2);
    expect(run(1 / 30).eyeX).toBeCloseTo(run(1 / 120).eyeX, 2);
  });

  it('hands over at the plate, at a standstill, and wakes from it', () => {
    const motor = new Motor(id, 4);
    motor.look = { bend: moves.reach * 0.96, rise: 0, eyeX: limit.eye, eyeY: -limit.eye / 2 };
    motor.eager = true;
    for (let i = 0; i < 90; i++) motor.step(1 / 60);
    const before = { ...motor.pose };
    const ms = motor.restMs();
    expect(ms).toBeLessThanOrEqual(moves.restMs[1]);
    motor.toRest(ms);
    // No kick at the start of the way back.
    expect(Math.abs(motor.step(1 / 240).high - before.high)).toBeLessThan(0.002);
    for (let t = 1 / 240; t < ms / 1000; t += 1 / 240) motor.step(1 / 240);
    motor.step(1 / 60);
    for (const k of Object.keys(REST) as Array<keyof Pose>) expect(motor.pose[k]).toBeCloseTo(0, 12);
    motor.wake();
    // The first frame back is a twentieth of any movement at most; eyes may dart, a tenth.
    const most = furthest(moves)[0]!;
    const first = { ...motor.step(1 / 60) };
    for (const k of Object.keys(REST) as Array<keyof Pose>) expect(Math.abs(first[k]), k).toBeLessThan(most[k] / (k.startsWith('eye') ? 10 : 20));
  });

  it('comes back from a stretched neck without a spike of speed', () => {
    const motor = new Motor(id, 4);
    motor.look = { bend: moves.reach * 0.7, rise: 0, eyeX: limit.eye * 0.75, eyeY: 0 };
    motor.eager = true;
    for (let i = 0; i < 120; i++) motor.step(1 / 60);
    const at = (): { x: number; y: number } => bendPoint(rig, motor.pose, rig.spine.x, 0);
    const far = dist(at(), bendPoint(rig, REST, rig.spine.x, 0));
    const ms = motor.restMs();
    expect(ms).toBeGreaterThan(moves.restMs[1] * 0.6);
    motor.toRest(ms);
    let last = at();
    let peak = 0;
    for (let t = 0; t < ms / 1000; t += 1 / 120) {
      motor.step(1 / 120);
      peak = Math.max(peak, dist(at(), last) * 120);
      last = at();
    }
    // A move that swells and dies away peaks at about twice its average speed.
    expect(peak).toBeLessThan((2.1 * far * 1000) / ms);
  });

  it('lives on when the painting never comes', () => {
    const motor = new Motor(id, 4);
    motor.toRest(100);
    for (let i = 0; i < 240; i++) motor.step(1 / 60);
    expect(motor.pose.breath + Math.abs(motor.pose.low)).toBeGreaterThan(0.001);
  });

  it('presses from a standstill and lets go completely', () => {
    expect(press(0, 116, moves.press)).toBeCloseTo(0, 9);
    expect(press(8, 116, moves.press)).toBeGreaterThan(-0.001);
    expect(press(116, 116, moves.press)).toBeCloseTo(-moves.press, 9);
    expect(press(1e9, 116, moves.press)).toBeCloseTo(0, 9);
    expect(press(Infinity, 116, moves.press)).toBeCloseTo(0, 9);
  });
});

describe('the blink into a painting', () => {
  const eyes = (lid: Parameters<typeof oneBlink>[1], since: number): Array<string | undefined> => oneBlink([{ frame: 'idle-00', ms: 90 }, ...LEAD_IN], lid, since).map((s) => s.eyes);

  it('covers the end of the way back when he has not blinked lately', () => {
    expect(eyes(null, Infinity)).toEqual([undefined, 'idle-03', 'idle-04']);
    expect(eyes(null, BLINK_GAP + 121)).toEqual([undefined, 'idle-03', 'idle-04']);
  });

  it('never blinks twice: a blink under way stays shut, one just over is not repeated', () => {
    for (const lid of ['idle-03', 'idle-04'] as const) expect(eyes(lid, 40)).toEqual(['idle-04', 'idle-04', 'idle-04']);
    expect(eyes('idle-05', 100)).toEqual([undefined, undefined, undefined]);
    expect(eyes(null, 400)).toEqual([undefined, undefined, undefined]);
  });

  it('opens sleeping eyes only in the painting, and changes no timing', () => {
    expect(eyes('idle-04', Infinity)).toEqual(['idle-04', 'idle-04', 'idle-04']);
    expect(oneBlink([...LEAD_IN], null, 300).map((s) => s.ms)).toEqual(LEAD_IN.map((s) => s.ms));
  });
});

/** Just enough of a scene for a friend to live in: a clock, the names in the sheets, a sprite and a mesh without pixels. */
function onStage(id: CharacterId, puppet: boolean, sheet = 'puppet/puppet') {
  (PUPPETS as Set<CharacterId>)[puppet ? 'add' : 'delete'](id);
  const sheets = new Map<string, object>(
    (['idle', 'wave', 'more'] as const).map((group) => {
      // (Who cheers on the bending picture has a sheet for the maze: reactions.ts.)
      const file = group === 'idle' && puppet ? sheet : group === 'more' && puppet && REACTIONS[id] ? MAZE_SHEET(id) : group;
      const { textures } = JSON.parse(readFileSync(`public/${DIR}/${id}/${file}.json`, 'utf8')) as Sheet;
      const names = new Set(textures.flatMap((t) => t.frames.map((f) => f.filename)));
      const box = { x: 0, y: 0, cutX: 0, cutY: 0, cutWidth: 100, cutHeight: 100, realWidth: 1000 };
      return [`char-${id}-${group}`, { has: (n: string) => names.has(n), get: (n?: string) => (n?.endsWith('@2') ? { ...box, cutX: 500 } : box), customData: { rig: textures[0]!.rig }, source: textures.map(() => ({ width: 2048, height: 2048, glTexture: {} as object | null })) }] as const;
    }),
  );
  const thing = (own: object): object => {
    const it: object = new Proxy({ x: 200, y: 700, scaleX: 0.4, scaleY: 0.4, originX: 0.3, originY: 1, width: 700, height: 700, displayWidth: 280, displayHeight: 280, visible: true, active: true, cameraFilter: 0, ...own }, {
      get: (o, k) => (k in o ? (o as Record<PropertyKey, unknown>)[k] : (): object => it),
    });
    return it;
  };
  const sprite = { texture: { key: '' }, frame: { name: '' }, getData: () => 0.4, setTexture(key: string, name: string) { this.texture.key = key; this.frame.name = name; }, setFrame(name: string) { this.frame.name = name; }, setScale(x: number, y: number) { Object.assign(this, { scaleX: x, scaleY: y }); } };
  let tick = (): void => {};
  const scene = {
    time: { now: 1000 },
    renderer: { gl: 1, deleteTexture: () => {} },
    textures: { exists: (k: string) => sheets.has(k), get: (k: string) => sheets.get(k) },
    tweens: { isTweening: () => false },
    cameras: { main: { id: 1, zoom: 1, ignore: () => {} } },
    events: { on: (_: string, f: () => void) => void (tick = f), once: () => {}, off: () => {} },
    add: { sprite: (_x: number, _y: number, key: string, name: string) => (sprite.setTexture(key, name), thing(sprite)), mesh2d: () => thing({}) },
  } as unknown as Phaser.Scene;
  const actor = new CharacterActor(scene, id, false, new CharacterTextures(scene));
  return {
    actor,
    /** Which pages of the sheet she stands on are on the GPU. */
    pages: (): boolean[] => (sheets.get(`char-${id}-${actor['sheet']}`) as { source: Array<{ glTexture: object | null }> }).source.map((p) => p.glTexture !== null),
    /** A sheet that has not come. */
    lose: (group: string): void => void sheets.delete(`char-${id}-${group}`),
    now: (): number => scene.time.now,
    frame: (line: Watch | null = null): void => {
      scene.time.now += 1000 / 60;
      actor.watch(() => line);
      tick();
    },
    /** Lids on the plate's eyes right now. */
    lids: (): boolean => !!actor['puppet']?.active && actor['puppet'].lid !== null,
  };
}

describe.each(FRIENDS)('a greeting cut short leaves nothing behind: %s', (id) => {
  const shipped = PUPPETS.has(id);
  const body = (s: ReturnType<typeof onStage>): number[] => {
    const { motor } = s.actor['puppet']!;
    return [motor.arm?.raised ? 1 : 0, motor.mouth, motor.pose.bow, motor.act ? 1 : 0];
  };
  beforeEach(() => {
    vi.stubGlobal('window', { innerWidth: 1024, innerHeight: 768 });
    vi.spyOn(Puppet.prototype as unknown as { draw: () => void }, 'draw').mockImplementation(() => {});
  });
  afterEach(() => {
    (PUPPETS as Set<CharacterId>)[shipped ? 'add' : 'delete'](id);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // "Szukajmy!" pressed while she still says hello on the quest card: she goes down and comes up in the maze's corner.
  it('gone to the corner on any frame, or calmed by reduced motion, she is on her plate', () => {
    let greeted = 0;
    for (let k = 6; k < 270; k += 12) {
      for (const cut of ['corner', 'reduced'] as const) {
        const s = onStage(id, true, id === 'giganto' ? undefined : 'arm/arm');
        for (let i = 0; i < 20; i++) s.frame();
        s.actor.react('encouragement', true);
        for (let i = 0; i < k; i++) s.frame();
        if (body(s).some((v) => Math.abs(v) > 0.05)) greeted++;
        if (cut === 'corner') {
          // Only the size of her picture differs between the two places: she greeted on the quest card.
          s.actor['tier'] = 'stage';
          s.actor.setTier('corner');
        }
        if (cut === 'reduced') {
          s.actor.setReduced(true);
          for (let i = 0; i < 120; i++) s.frame();
          s.actor.setReduced(false);
        }
        for (let i = 0; i < 90; i++) s.frame();
        for (const v of body(s)) expect(Math.abs(v), `${cut} at frame ${k}: ${body(s).join()}`).toBeLessThan(0.02);
      }
    }
    expect(greeted).toBeGreaterThan(8);
  });
});

describe.each(FRIENDS)('a friend on the stage: %s', (id) => {
  const shipped = PUPPETS.has(id);
  const seeded = (seed: number): (() => number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  afterEach(() => {
    (PUPPETS as Set<CharacterId>)[shipped ? 'add' : 'delete'](id);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('never blinks twice in a row: the eyes stay open for BLINK_GAP whatever the child does', () => {
    vi.stubGlobal('window', { innerWidth: 1024, innerHeight: 768 });
    const rand = seeded(11);
    vi.spyOn(Math, 'random').mockImplementation(seeded(5));
    const s = onStage(id, true);
    const treasure = { x: 700, y: 200 };
    let line: Watch | null = null;
    let was = false;
    let openAt = -Infinity;
    let blinks = 0;
    for (let i = 0; i < 60 * 240; i++) {
      const r = rand();
      if (r < 0.012) {
        s.actor.react('drawing');
        line = { tip: { x: rand() * 1000, y: rand() * 700 }, treasure, close: rand() < 0.1, deadEnd: false };
      } else if (r < 0.1 && line) line = Object.assign({}, line as Watch, { tip: { x: (line as Watch).tip.x + 9, y: 300 }, deadEnd: rand() < 0.1 });
      else if (r < 0.103) line = null;
      else if (r < 0.105) s.actor.sympathise();
      else if (r < 0.1055) s.actor.cheer(1500);
      else if (r < 0.106) s.actor.react('encouragement');
      else if (r < 0.1065) s.actor.talk(900);
      else if (r < 0.108) s.actor.glance();
      s.frame(line);
      const lids = s.lids();
      if (lids && !was) {
        blinks++;
        expect(s.now() - openAt).toBeGreaterThanOrEqual(BLINK_GAP - 1);
      }
      if (!lids && was) openAt = s.now();
      was = lids;
    }
    expect(blinks).toBeGreaterThan(20);
  });

  it('answers the solve on time: a stomp lands where the painted one does, before the treasure performs', () => {
    vi.stubGlobal('window', { innerWidth: 1024, innerHeight: 768 });
    const beat = (puppet: boolean, seed: number): number | null => {
      vi.spyOn(Math, 'random').mockImplementation(seeded(seed));
      const s = onStage(id, puppet);
      const line: Watch = { tip: { x: 900, y: 300 }, treasure: { x: 940, y: 200 }, close: true, deadEnd: false };
      s.actor.react('drawing');
      for (let i = 0; i < 100 + seed * 7; i++) s.frame({ ...line, tip: { x: 500 + i, y: 300 } });
      const solve = s.now();
      let at: number | null = null;
      s.actor.onAccent = (kind) => void (kind === 'stomp' && (at = s.now() - solve));
      s.actor.cheer(3000);
      for (let i = 0; i < 120; i++) s.frame(line);
      return at;
    };
    for (let seed = 1; seed <= 12; seed++) {
      const painted = beat(false, seed);
      const puppet = beat(true, seed);
      if (id !== 'giganto') {
        expect(puppet).toBeNull();
        continue;
      }
      expect(Math.abs(puppet! - painted!)).toBeLessThanOrEqual(50);
      expect(puppet!).toBeLessThan(1000);
    }
  });
});

describe.each(Object.values(GESTURES).flat())('the child touches the screen during a gesture: $id', (gesture) => {
  const FRAME = 1000 / 60;
  const spots: Spots = { play: { x: 590, y: 445 }, head: (id) => ({ giganto: { x: 150, y: 560 }, rocky: { x: 440, y: 630 }, tiny: { x: 620, y: 650 }, mazu: { x: 830, y: 600 }, bill: { x: 1050, y: 590 } })[id], moves: (id) => MOVES[id]!, leaves: () => 0.35 };
  const parts = (side: 1 | -1 = 1): Array<[CharacterId, Beat[]]> => Object.entries(gesture.parts(spots, (ms) => ms * 1.15, side)) as Array<[CharacterId, Beat[]]>;
  /** The friend in the middle of her part, `frames` after it began (or just over: her body still swings). */
  const playing = (id: CharacterId, beats: Beat[], frames: number): ReturnType<typeof onStage> => {
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 });
    const s = onStage(id, true, ARMED.has(id) ? 'arm/arm' : undefined);
    for (let i = 0; i < 20; i++) s.frame();
    expect(s.actor.act(beats)).toBe(true);
    for (let i = 0; i < frames; i++) s.frame();
    return s;
  };
  /** On the plate; her breath may be starting again (a tenth of a degree, a pixel). */
  const resting = (s: ReturnType<typeof onStage>): boolean => {
    const puppet = s.actor['puppet']!;
    const { arm, mouth } = puppet.motor;
    return puppet.active && puppet.lid === null && (!arm || arm.resting) && mouth === 0 && Math.abs(s.actor.sprite.scaleY - 0.4) < 1e-9 && Object.values(puppet.motor.pose).every((v) => Math.abs(v) < 2e-3);
  };
  // Where the mesh lies does not matter here, only how it moves.
  beforeEach(() => void vi.spyOn(Puppet.prototype as unknown as { draw: () => void }, 'draw').mockImplementation(() => {}));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('on any frame: over at once, and at rest within 230 ms', () => {
    for (const [id, beats] of parts()) {
      for (let k = 1; k * FRAME < chartDuration(beats); k++) {
        const s = playing(id, beats, k);
        expect(s.actor.acting, `${id} ${k}`).toBe(true);
        s.actor.dropAct();
        expect(s.actor.acting).toBe(false);
        const at = s.now();
        while (!resting(s) && s.now() - at < 1000) s.frame();
        expect(s.now() - at, `${id}, frame ${k}`).toBeLessThanOrEqual(230);
      }
    }
  });

  it('on any frame: a tapped friend greets once, with at most one blink before it, and does not go on with the gesture', () => {
    for (const [id, beats] of parts()) {
      for (let k = 1; k * FRAME < chartDuration(beats); k++) {
        const s = playing(id, beats, k);
        const puppet = s.actor['puppet']!;
        const { arm } = puppet.motor;
        let lids = s.lids();
        let shut = Number(lids);
        let greetings = 0;
        let greeting = false;
        let fore = arm?.pose.fore ?? 0;
        s.actor.dropAct();
        for (let i = 0; i < 90; i++) {
          // The click comes a moment after the finger.
          if (i === k % 9) s.actor.react('encouragement', true);
          s.frame();
          expect(s.actor.acting).toBe(false);
          // Who greets on the bending picture never leaves it, and an arm goes on from where it was.
          const now = puppet.greets ? s.actor['current'] === 'encouragement' : !puppet.active;
          if (puppet.greets) expect(puppet.active, `${id}, frame ${k}`).toBe(true);
          if (arm) {
            expect(Math.abs(arm.pose.fore - fore), `${id}, frame ${k}+${i}`).toBeLessThan(0.45);
            fore = arm.pose.fore;
          }
          if (now && !greeting) greetings++;
          greeting = now;
          if (greetings && !puppet.greets) continue;
          if (s.lids() && !lids) shut++;
          lids = s.lids();
        }
        expect(greetings, `${id}, frame ${k}`).toBe(1);
        expect(shut, `${id}, frame ${k}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('left alone, it plays to its end and the body comes home', () => {
    for (const [id, beats] of [...parts(), ...parts(-1)]) {
      const s = playing(id, beats, Math.ceil(chartDuration(beats) / FRAME) + 1);
      expect(s.actor.acting).toBe(false);
      expect(s.actor['puppet']!.motor.act).toBeNull();
      expect(s.actor.busy).toBe(false);
    }
  });
});

/** They cheer, speak and marvel on the bending picture; the rest of the friends still change to a painting for it. */
const FIGURED = Object.keys(REACTIONS) as CharacterId[];

describe.each([...ARMED])('a friend with an arm of her own: %s', (id) => {
  const FRAME = 1000 / 60;
  const stage = (): ReturnType<typeof onStage> => {
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 });
    const s = onStage(id, true, 'arm/arm');
    for (let i = 0; i < 20; i++) s.frame();
    return s;
  };
  const greet = (s: ReturnType<typeof onStage>): number => {
    s.actor.react('encouragement', true);
    let frames = 0;
    while (s.actor.busy && frames < 600) {
      s.frame();
      expect(s.actor['puppet']!.active, `frame ${frames}`).toBe(true);
      frames++;
    }
    return frames * FRAME;
  };
  afterEach(() => void vi.unstubAllGlobals());

  it('keeps the painted frames of her sheet off the GPU, and never falls back on them when a painting is not here', () => {
    const s = stage();
    expect(s.pages()).toEqual([true, false]);
    s.actor['show']('celebration-31');
    expect(s.actor['puppet']!.active).toBe(!!REACTIONS[id]);
    s.actor['show']('idle-00');
    s.lose('more');
    s.actor['show']('celebration-31');
    expect(s.actor['puppet']!.active).toBe(true);
  });

  it('greets without a painted frame, and the arm comes home', () => {
    const s = stage();
    const { arm } = s.actor['puppet']!.motor;
    s.actor.react('encouragement', true);
    let up = 0;
    while (s.actor.busy) {
      s.frame();
      up += Number(arm!.raised);
      expect(s.actor.sprite.frame.name).toBe('idle-00');
    }
    expect(up * FRAME).toBeGreaterThan(600);
    for (let i = 0; i < 40; i++) s.frame();
    expect(arm!.resting).toBe(true);
  });

  it('a hand turned toward the child is drawn from the half-size picture, and at rest every piece from the full one', () => {
    const s = stage();
    // A big screen: the full-size pictures are on, with little to spare.
    Object.assign(s.actor.sprite, { getData: () => 0.85 });
    s.frame();
    const puppet = s.actor['puppet']!;
    const [strips, mesh, motor] = [puppet['strips'], puppet['mesh'], puppet.motor];
    const pictures = strips.filter((q) => q.uv);
    const drawn = (q: (typeof strips)[number], from: number[]): boolean => from.every((x, k) => (mesh.vertices as number[])[q.at + (k >> 1) * 4 + 2 + (k & 1)] === x);
    const allFull = (): void => {
      for (const q of pictures.filter((x) => x.points())) expect([q.half, drawn(q, q.uv![0])]).toEqual([false, true]);
    };
    allFull();
    s.actor.react('encouragement', true);
    let short = 0;
    while (s.actor.busy) {
      s.frame();
      const { fore } = motor.arm!.pose;
      const small = pictures.filter((q) => q.half);
      for (const q of small) expect(drawn(q, q.uv![1])).toBe(true);
      if (Math.abs(Math.abs(fore) - 0.62) > 0.1) continue;
      short++;
      expect(small.length, `fore ${fore.toFixed(2)}`).toBeGreaterThan(0);
    }
    expect(short).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) s.frame();
    allFull();
  });

  it('tapped again with the hand up, it stays up and waves on', () => {
    const s = stage();
    const once = greet(s);
    s.actor.react('encouragement', true);
    for (let i = 0; i < 40; i++) s.frame();
    const { arm } = s.actor['puppet']!.motor;
    expect(arm!.raised).toBe(true);
    let low = false;
    s.actor.react('encouragement', true);
    for (let i = 0; i < 30; i++) {
      s.frame();
      low ||= !arm!.raised;
    }
    expect(low).toBe(false);
    expect(greet(s)).toBeLessThan(once);
  });

  it.skipIf(REACTIONS[id])('a cheer in the middle waits until the arm hangs again: the painting starts from the plate', () => {
    for (let k = 5; k < 90; k += 7) {
      const s = stage();
      s.actor.react('encouragement', true);
      for (let i = 0; i < k; i++) s.frame();
      const puppet = s.actor['puppet']!;
      s.actor.react('celebration', true);
      for (let i = 0; i < 60 && puppet.active; i++) s.frame();
      expect(puppet.active).toBe(false);
      expect(puppet.motor.arm!.resting, `frame ${k}`).toBe(true);
      expect(puppet.motor.mouth, `frame ${k}`).toBe(0);
    }
  });

  it('reduced motion: the hand is up, still, then down', () => {
    const s = stage();
    s.actor.setReduced(true);
    s.frame();
    s.actor.react('encouragement', true);
    const { arm } = s.actor['puppet']!.motor;
    const pose = { ...arm!.pose };
    expect(arm!.raised).toBe(true);
    for (let i = 0; i < 60; i++) {
      s.frame();
      expect(arm!.pose).toEqual(pose);
    }
    for (let i = 0; i < 60; i++) s.frame();
    expect(arm!.resting).toBe(true);
    expect(s.actor.act([])).toBe(false);
  });
});

describe.each(FIGURED)('a friend who does everything on one picture: %s', (id) => {
  const FRAME = 1000 / 60;
  const stage = (): ReturnType<typeof onStage> => {
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 });
    const s = onStage(id, true, ARMED.has(id) ? 'arm/arm' : undefined);
    for (let i = 0; i < 20; i++) s.frame();
    return s;
  };
  const DEEDS = {
    greets: (s) => s.actor.react('encouragement', true),
    cheers: (s) => s.actor.cheer(3000),
    marvels: (s) => s.actor.awe(2100),
    speaks: (s) => s.actor.talk(1800),
  } satisfies Record<string, (s: ReturnType<typeof onStage>) => void>;
  const body = (s: ReturnType<typeof onStage>): Record<string, number> => {
    const { arm, other, pose, mouth } = s.actor['puppet']!.motor;
    const arms: Record<string, number> = arm && other ? { up: arm.pose.up, fore: arm.pose.fore, up2: other.pose.up, fore2: other.pose.fore } : {};
    return { ...arms, bend: pose.low + pose.high, head: pose.head, stretch: pose.stretch, bow: pose.bow, breath: pose.breath, eye: pose.eyeY, mouth };
  };
  /** The furthest each may go in one frame: about what the greetings need. */
  const MOST: Record<string, number> = { up: 0.42, fore: 0.36, up2: 0.42, fore2: 0.36, bend: 0.03, head: 0.03, stretch: 0.02, bow: 0.006, breath: 0.004, eye: 0.03, mouth: 0.95 };
  /** One more frame: no painting, no jump. */
  const on = (s: ReturnType<typeof onStage>, was: Record<string, number>, why: string): Record<string, number> => {
    s.frame();
    // (Tens of thousands of frames: `expect` speaks only when something is wrong.)
    if (!s.actor['puppet']!.active || s.actor.sprite.frame.name !== 'idle-00') expect([s.actor['puppet']!.active, s.actor.sprite.frame.name], why).toEqual([true, 'idle-00']);
    const is = body(s);
    for (const k in is) if (!(Math.abs(is[k]! - was[k]!) < MOST[k]!)) expect(Math.abs(is[k]! - was[k]!), `${why}: ${k}`).toBeLessThan(MOST[k]!);
    return is;
  };
  afterEach(() => void vi.unstubAllGlobals());

  it.each(Object.keys(DEEDS) as Array<keyof typeof DEEDS>)('%s, or anything cuts in on any frame: one picture, no jump, and home', (first) => {
    for (const then of Object.keys(DEEDS) as Array<keyof typeof DEEDS>) {
      for (let k = 3; k < 200; k += 47) {
        const s = stage();
        DEEDS[first](s);
        let was = body(s);
        for (let i = 0; i < k; i++) was = on(s, was, `${first} ${i}`);
        DEEDS[then](s);
        for (let i = 0; i < 700 && s.actor.busy; i++) was = on(s, was, `${first} ${k}, ${then} ${i}`);
        expect(s.actor.busy).toBe(false);
        for (let i = 0; i < 60; i++) was = on(s, was, 'home');
        const { motor } = s.actor['puppet']!;
        expect([motor.arm?.resting ?? true, motor.other?.resting ?? true, motor.mouth], `${first} ${k}, ${then}`).toEqual([true, true, 0]);
      }
    }
  });

  it.skipIf(!ARMED.has(id))('cheers with both arms up, and again from wherever they are; Dudek is shy: one arm later than the other', () => {
    const { arm, other } = REACTIONS[id]!.still.celebration as { arm: { up: number }; other: { up: number } };
    const high = { up: Math.abs(arm.up) * 0.72, up2: Math.abs(other.up) * 0.63 };
    const s = stage();
    s.actor.cheer(3000);
    const upAt = { up: 0, up2: 0 };
    for (let i = 1; i < 90; i++) {
      s.frame();
      const b = body(s);
      for (const k of ['up', 'up2'] as const) if (!upAt[k] && Math.abs(b[k]!) > high[k]) upAt[k] = i * FRAME;
    }
    // First they gather.
    expect(Math.min(upAt.up, upAt.up2)).toBeGreaterThan(150);
    expect(Math.max(upAt.up, upAt.up2)).toBeLessThan(900);
    if (id === 'bill') expect(upAt.up2).toBeGreaterThan(upAt.up + 60);
    // Seen as both arms going up, never as a wave.
    expect(Math.abs(upAt.up2 - upAt.up)).toBeLessThan(200);
    // The held joy: the arms come down by themselves, and she is not a still.
    let frames = 0;
    while (s.actor['puppet']!.motor.other!.raised && frames++ < 600) s.frame();
    expect(frames).toBeLessThan(600);
    s.actor.cheer(3000);
    for (let i = 0; i < 40; i++) s.frame();
    expect(Math.abs(body(s).up!)).toBeGreaterThan(high.up);
    expect(Math.abs(body(s).up2!)).toBeGreaterThan(high.up2);
  });

  it.skipIf(ARMED.has(id))('Giganto does not cheer: he puts his foot down, once, with his mouth shut, and asked again he only stands there longer', () => {
    const s = stage();
    let stomps = 0;
    s.actor.onAccent = (kind) => {
      expect(kind).toBe('stomp');
      stomps++;
    };
    s.actor.cheer(3000);
    for (let i = 0; i < 300; i++) {
      if (i === 60 || i === 150) s.actor.cheer(2600);
      s.frame();
      expect(body(s).mouth).toBe(0);
      expect(s.actor['puppet']!.laughs).toBe(false);
    }
    expect(stomps).toBe(1);
  });

  it('a cheer right after a blink still laughs, and lids caught half shut do not stay so', () => {
    const cheer = REACTIONS[id]!.cheer(false);
    const laughs = (beats: Beat[]): number => beats.reduce((ms, s) => ms + (s.laugh && s.eyes ? s.ms : 0), 0);
    for (const [lid, since] of [[null, 0], [null, 250], ['idle-03', 0], ['idle-05', 0]] as const) {
      const beats = oneBlinkFirst(cheer, lid, since);
      expect(beats.reduce((ms, s) => ms + s.ms, 0)).toBeCloseTo(cheer.reduce((ms, s) => ms + s.ms, 0));
      expect(laughs(beats), `${lid} ${since}`).toBeGreaterThanOrEqual(laughs(cheer) * 0.55);
    }
    for (const what of ['answer', 'home'] as const) {
      let half = 0;
      for (const s of oneBlinkFirst(REACTIONS[id]!.board[what](), 'idle-03', 0)) {
        half = s.eyes === 'idle-03' || s.eyes === 'idle-05' ? half + s.ms : 0;
        expect(half, what).toBeLessThan(150);
      }
    }
  });

  // (Giganto does not laugh; he blinks as slowly as ever.)
  it.skipIf(!ARMED.has(id))('out of a laugh the eyes open in one move and stay open, also when the gift takes over: no heavy lids, no blink on top', () => {
    for (const gift of [false, true]) {
      const s = stage();
      s.actor.cheer(4700);
      const lids: Array<string | null> = [];
      for (let i = 0; i < 230; i++) {
        if (gift && i === 102) s.actor.awe(2100);
        s.frame();
        const { lid, laughs } = s.actor['puppet']!;
        lids.push(lid === 'idle-04' && laughs ? 'laugh' : lid);
      }
      const out = lids.lastIndexOf('laugh') + 1;
      expect(out, 'she laughs').toBeGreaterThan(60);
      const after = lids.slice(out, out + BLINK_GAP / FRAME);
      expect(after.filter((l) => l).length, `${gift ? 'at the gift' : 'left alone'}: ${after.slice(0, 40).map((l) => l ?? 'open').join(' ')}`).toBeLessThanOrEqual(2);
      expect(after.slice(2).every((l) => l === null)).toBe(true);
    }
  });

  it('speaks with the voice: open where it is loud, shut where it is silent, and not a frame longer', () => {
    const s = stage();
    const from = s.now();
    const voice = (): number | null => (s.now() - from > 1500 ? null : Math.floor((s.now() - from) / 300) % 2 ? 0 : 0.8);
    s.actor.talk(1500, voice);
    const at = (ms: number): number => {
      while (s.now() - from < ms) s.frame();
      return body(s).mouth!;
    };
    // (A great jaw goes with how strongly he speaks, not with every syllable: half as far, and never shut in one of them.)
    const heavy = !!REACTIONS[id]!.heavy;
    expect(at(280)).toBeGreaterThan(heavy ? 0.3 : 0.6);
    expect(at(560)).toBeLessThan(heavy ? 0.25 : 0.1);
    expect(at(860)).toBeGreaterThan(heavy ? 0.3 : 0.6);
    while (s.actor.busy) s.frame();
    expect(s.now() - from).toBeLessThan(1700);
  });

  it.skipIf(ARMED.has(id))('Giganto puts his weight on one word of a line: there the jaw opens half as far again, and nowhere else', () => {
    const words = [[200, 0.55], [700, 0.8], [1300, 0.65]] as const;
    const line = (since: number, ahead = 0): number => words.reduce((open, [at, how]) => Math.max(open, how * Math.max(0, 1 - ((since + ahead - at) / 170) ** 2)), 0);
    const widest = (lips: (since: number, ahead?: number) => number): number[] => {
      const s = stage();
      const from = s.now();
      s.actor.talk(1600, lips);
      const most = words.map(() => 0);
      while (s.now() - from < 1600) {
        s.frame();
        const k = [450, 1000, 1600].findIndex((end) => s.now() - from <= end);
        if (k >= 0) most[k] = Math.max(most[k]!, body(s).mouth!);
      }
      return most;
    };
    // (Told nothing of what comes, he puts it where he starts: on none of them.)
    const even = widest((since) => line(since));
    const [first, loud, last] = widest(line).map((v, i) => v / even[i]!) as [number, number, number];
    expect(loud).toBeGreaterThan(1.4);
    expect(loud).toBeLessThan(1.55);
    expect(last).toBeCloseTo(1, 1);
    expect(first).toBeLessThan(1.02);
  });

  /** How far the hold of her palms is from what was painted as one picture with her body (px of it), or null: another hand is on. */
  const praying = (s: ReturnType<typeof stage>): { elbows: number; gap: number; over: number; aside: number; arms: number } | null => {
    const { motor, rig } = s.actor['puppet']!;
    const both = [[motor.arm!, rig.arm!], [motor.other!, rig.other!]] as const;
    if (both.some(([m]) => m.hand !== 'palm')) return null;
    const N = 200;
    const at = both.map(([, own]) => own.hands.palm!.lay!);
    // Each point of the line where they touch, carried by this hand and by that one.
    const touch = both.map(([{ pose }, own], k) => {
      const palm = own.hands.palm!;
      const [x, y, a] = at[k]!;
      const L = pieceLength(palm);
      const painted = inPicture({ ...palm, from: [x, y], to: [x + Math.cos(a) * L, y + Math.sin(a) * L] }, N);
      const laid = layHand(own, 'palm', pose, N);
      return rig.meet!.map(([mx, my]) => {
        const far = painted.map((r) => dist(r, { x: mx, y: my }));
        const i = far.indexOf(Math.min(...far));
        const r = painted[i]!;
        return across(laid[i]!, (my - r.y) * Math.cos(r.a) - (mx - r.x) * Math.sin(r.a));
      });
    });
    const [right, left] = [at[0]![0], at[1]![0]];
    const gaps = touch[0]!.map((p, i) => (p.x - touch[1]![i]!.x) * Math.sign(right - left));
    return {
      // Each upper arm ends in the elbow it was painted with, and the forearm starts there: no gap, and nothing hangs beside her.
      elbows: Math.max(...both.map(([{ pose }, own], k) => dist(elbow(own, pose), { x: at[k]![0], y: at[k]![1] }))),
      gap: Math.max(...gaps),
      over: -Math.min(...gaps),
      aside: Math.max(...touch.flat().map((p) => Math.abs(p.x - (left + right) / 2))) / Math.abs(right - left),
      arms: Math.min(...both.map(([m]) => m.pose.upper)),
    };
  };
  const joined = (p: ReturnType<typeof praying>): boolean => !!p && p.elbows < 9 && p.gap < 4 && p.over < 6 && p.aside < 0.12 && p.arms > 0.55;

  it.skipIf(!ARMED.has(id))('at the gift her palms meet on the middle of her chest, each forearm joined to its body, wide-eyed, for two seconds and more; the hand changes in one frame on the way', () => {
    for (const cheering of [true, false]) {
      const s = stage();
      if (cheering) s.actor.cheer(4700);
      for (let i = 0; i < 102; i++) s.frame();
      const { motor, rig } = s.actor['puppet']!;
      expect(rig.meet!.every(([, y]) => y > rig.spine.chin && y < rig.spine.chest * 1.05), 'high on the chest').toBe(true);
      const arms = [motor.arm!, motor.other!];
      // As they were before it: a hand may change in the very first frame.
      const shapes = arms.map((a) => [a.hand]);
      s.actor.awe(3200);
      const met: boolean[] = [];
      let still = 0;
      for (let i = 0; i < 192; i++) {
        const before = arms.map((a) => ({ ...a.pose }));
        s.frame();
        arms.forEach((a, k) => {
          if (a.hand === shapes[k]!.at(-1)) return;
          shapes[k]!.push(a.hand);
          // It never changes on a hand that stands still.
          expect(Math.abs(a.pose.fore - before[k]!.fore) + Math.abs(a.pose.up - before[k]!.up), `${a.hand} at ${i}`).toBeGreaterThan(0.02);
        });
        const p = praying(s);
        met.push(joined(p));
        if (joined(p) && s.actor['puppet']!.lid === null && motor.pose.iris > 0.02) still++;
      }
      for (const seen of shapes) expect(seen.join(' ')).toMatch(cheering ? /^open palm( rest)?$/ : /^rest palm( rest)?$/);
      const [from, to] = [met.indexOf(true), met.lastIndexOf(true)];
      expect(from * FRAME, 'soon there').toBeLessThan(600);
      expect(met.slice(from, to).every(Boolean), 'and does not come apart').toBe(true);
      expect((to - from) * FRAME, 'the hold').toBeGreaterThan(2000);
      // (She may blink once in a while.)
      expect(still * FRAME).toBeGreaterThan(1800);
    }
  });

  it.skipIf(!ARMED.has(id))('the same palms by the board, when the treasure is home, and in the still picture of reduced motion', () => {
    const s = stage();
    s.actor.setReduced(true);
    s.frame();
    s.actor.awe(2000);
    s.frame();
    expect(joined(praying(s)), JSON.stringify(praying(s))).toBe(true);
    const home = REACTIONS[id]!.board.home();
    expect(home.some((b) => b.arm?.shape === 'palm' && b.other?.shape === 'palm')).toBe(true);
  });

  it('reduced motion: one still pose each, on the same picture, then the plate', () => {
    for (const [name, deed] of Object.entries(DEEDS)) {
      const s = stage();
      s.actor.setReduced(true);
      s.frame();
      deed(s);
      s.frame();
      const still = body(s);
      expect(Object.values(still).some((v) => v !== 0), name).toBe(true);
      for (let i = 0; i < 20; i++) {
        s.frame();
        expect(body(s), name).toEqual(still);
        expect(s.actor['puppet']!.active).toBe(true);
      }
      for (let i = 0; i < 300; i++) s.frame();
      expect(Object.values(body(s)).every((v) => v === 0), name).toBe(true);
    }
  });
});

describe('giganto greets on one picture', () => {
  const stage = (): ReturnType<typeof onStage> => {
    vi.stubGlobal('window', { innerWidth: 1180, innerHeight: 820 });
    const s = onStage('giganto', true);
    for (let i = 0; i < 20; i++) s.frame();
    return s;
  };
  const bow = (s: ReturnType<typeof onStage>): number => s.actor['puppet']!.motor.pose.bow;
  beforeEach(() => void vi.spyOn(Puppet.prototype as unknown as { draw: () => void }, 'draw').mockImplementation(() => {}));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('never shows a painted frame, does it once, slowly, and comes home', () => {
    const s = stage();
    let puffs = 0;
    s.actor.onPuff = () => puffs++;
    s.actor.react('encouragement', true);
    let far = 0;
    let was = bow(s);
    let frames = 0;
    while (s.actor.busy && frames < 600) {
      s.frame();
      frames++;
      expect(s.actor.sprite.frame.name).toBe('idle-00');
      // A giant: his head turns no faster than this in one frame, and his mouth stays shut.
      expect(Math.abs(bow(s) - was)).toBeLessThan(0.006);
      expect(s.actor['puppet']!.motor.mouth).toBe(0);
      was = bow(s);
      far = Math.max(far, was);
    }
    expect(frames / 60).toBeGreaterThan(2.5);
    expect(frames / 60).toBeLessThan(5);
    expect(far).toBeGreaterThan(0.13);
    expect(puffs).toBe(1);
    for (let i = 0; i < 60; i++) s.frame();
    expect(Math.abs(bow(s))).toBeLessThan(1e-3);
  });

  it('on any frame another tap, or a stomp, goes on from where he is', () => {
    for (let k = 4; k < 240; k += 9) {
      const s = stage();
      s.actor.react('encouragement', true);
      for (let i = 0; i < k; i++) s.frame();
      let was = bow(s);
      s.actor.react('encouragement', true);
      for (let i = 0; i < 30; i++) {
        s.frame();
        expect(Math.abs(bow(s) - was), `frame ${k}+${i}`).toBeLessThan(0.006);
        was = bow(s);
      }
      // Nor for anything else: the head goes on from where it hangs.
      s.actor.react('celebration', true);
      for (let i = 0; i < 90; i++) {
        s.frame();
        expect(s.actor['puppet']!.active, `frame ${k}`).toBe(true);
        expect(Math.abs(bow(s) - was), `frame ${k}+${i}`).toBeLessThan(0.006);
        was = bow(s);
      }
    }
  });

  it('reduced motion: one still pose, held, then the plate', () => {
    const s = stage();
    s.actor.setReduced(true);
    s.frame();
    s.actor.react('encouragement', true);
    s.frame();
    const still = bow(s);
    expect(still).toBeGreaterThan(0);
    for (let i = 0; i < 30; i++) {
      s.frame();
      expect(bow(s)).toEqual(still);
    }
    for (let i = 0; i < 60; i++) s.frame();
    expect(bow(s)).toBe(0);
  });

  it('bowed, the head is one rigid piece and the picture never folds', () => {
    const { rig } = sheetOf('giganto');
    const soft: Rig = { ...rig, nape: NAPES.giganto! };
    const at = (x: number, y: number, bow: number): { x: number; y: number } => bendPoint(soft, { ...REST, bow }, x, y);
    // Eye, brow, nose, chin: as far from each other as they were painted.
    const head = [[600, 330], [760, 380], [1080, 450], [900, 800], [450, 420]] as const;
    for (const a of head) for (const b of head) expect(Math.abs(dist(at(a[0], a[1], 0.15), at(b[0], b[1], 0.15)) - Math.hypot(a[0] - b[0], a[1] - b[1]))).toBeLessThan(1.5);
    // The chest and the arms stay.
    for (const [x, y] of [[300, 1000], [480, 950], [800, 1000]] as const) expect(dist(at(x, y, 0.15), at(x, y, 0))).toBeLessThan(0.5);
    for (let x = 60; x < 700; x += 20)
      for (let y = 300; y < 1100; y += 20) {
        const [o, r, d] = [at(x, y, 0.15), at(x + 4, y, 0.15), at(x, y + 4, 0.15)];
        const area = ((r.x - o.x) * (d.y - o.y) - (r.y - o.y) * (d.x - o.x)) / 16;
        expect(area, `${x},${y}`).toBeGreaterThan(0.35);
        expect(area, `${x},${y}`).toBeLessThan(2);
      }
  });
});

describe('what the puppet watches', () => {
  const layout = { transform: { ox: 0, oy: 0, pitch: 50 } } as unknown as Layout;
  const maze = generateMaze('puppet', profileFor('medium', { cols: 7, rows: 7 }));
  const draw = (nodes: number[]): TrailEngine => {
    const engine = new TrailEngine(maze);
    const [first, ...rest] = centerlinePath(maze, nodes);
    engine.begin(first!);
    for (const p of rest) engine.move(p);
    return engine;
  };
  const solution = maze.metrics.solution;

  it('nothing before the line and off the maze', () => {
    expect(watchTrail(null, layout, 'play')).toBeNull();
    expect(watchTrail(new TrailEngine(maze), layout, 'play')).toBeNull();
    expect(watchTrail(draw([maze.entranceNode, solution[0]!, solution[1]!]), layout, 'intro')).toBeNull();
  });

  it('is eager in the last three cells only', () => {
    const at = (n: number): boolean | undefined => watchTrail(draw([maze.entranceNode, ...solution.slice(0, n)]), layout, 'play')?.close;
    expect(at(solution.length - 4)).toBe(false);
    expect(at(solution.length - 2)).toBe(true);
  });

  it('sees a dead end, and no dead end on the way', () => {
    const goal = maze.goal.cellId;
    const paths: number[][] = [];
    const walk = (path: number[]): void => {
      const n = path.at(-1)!;
      if (n === goal) return;
      const next = nodeNeighbors(maze, n).filter((q) => q !== path.at(-2));
      if (next.length === 0) paths.push(path);
      for (const q of next) if (path.length < 60) walk([...path, q]);
    };
    walk([maze.entranceNode]);
    const wrong = paths.sort((a, b) => a.length - b.length)[0]!;
    expect(watchTrail(draw(wrong), layout, 'play')?.deadEnd).toBe(true);
    expect(watchTrail(draw(wrong.slice(0, -1)), layout, 'play')?.deadEnd).toBe(false);
    expect(watchTrail(draw([maze.entranceNode, ...solution.slice(0, 3)]), layout, 'play')?.deadEnd).toBe(false);
  });

  it('follows the finger across the maze: near and far, up and down', () => {
    const at = (x: number, y: number): ReturnType<typeof lookAt> => lookAt(MOVES.bill!, { x: 0, y: 0 }, { x, y }, { w: 1000, h: 800 });
    expect(at(0, 0)).toMatchObject({ bend: 0, eyeX: 0, eyeY: 0 });
    expect(at(800, 0).bend).toBeGreaterThan(at(300, 0).bend * 1.25);
    expect(at(300, 0).bend).toBeGreaterThan(at(100, 0).bend * 1.5);
    expect(at(-300, 0).bend).toBeCloseTo(-at(300, 0).bend, 9);
    expect(at(0, -500).rise).toBeGreaterThan(0.02);
    expect(at(0, 500).rise).toBeLessThan(-0.02);
    expect(Math.abs(at(9999, 0).eyeX)).toBeLessThanOrEqual(MOVES.bill!.limit.eye);
  });
});

describe('puppet files', () => {
  const size = (path: string): number => statSync(`public/${path}`).size;
  const offline = (path: string): boolean => !UNUSED_AT_RUNTIME.some((re) => re.test(path));
  // From the file: the game points a puppet's friend at other pictures in the imported one.
  const painted = (JSON.parse(readFileSync('src/data/assetManifest.json', 'utf8')) as { characters: unknown }).characters as Record<string, { atlases: { idle: string }; decodedBytes: { idle: number; wave: number; more: number }; frameWidth: number; frameHeight: number }>;

  it('every friend moves as a bending picture', () => {
    expect([...PUPPETS].sort()).toEqual(Object.keys(painted).sort());
  });

  it.each(FRIENDS)('%s: the game loads one set of idle pictures, and the offline download holds exactly that one', (id) => {
    const puppet = [`${DIR}/${id}/puppet/puppet.json`, `${DIR}/${id}/puppet/puppet-0.webp`];
    const arm = [`${DIR}/${id}/arm/arm.json`, `${DIR}/${id}/arm/arm-0.webp`, `${DIR}/${id}/arm/corner-0.webp`];
    const idle = [painted[id]!.atlases.idle, `${DIR}/${id}/idle-0.webp`];
    const on = PUPPETS.has(id);
    const armed = ARMED.has(id);
    expect(ASSETS.characters[id].atlases.idle).toBe(armed ? arm[0] : on ? puppet[0] : idle[0]);
    if (armed) for (const f of arm) expect([f, offline(f), size(f) > 0]).toEqual([f, true, true]);
    for (const f of puppet) expect([f, offline(f), size(f) > 0]).toEqual([f, on && !armed, true]);
    for (const f of idle) expect([f, offline(f), size(f) > 0]).toEqual([f, !on, true]);
  });

  it.each(FRIENDS)('%s: who greets on the bending picture loads no painted wave, and it is not in the offline download', (id) => {
    const greets = ARMED.has(id) || !!NAPES[id];
    const { atlases } = ASSETS.characters[id];
    const still = (n: string): string[] => [`${DIR}/${id}/still/${n}.json`, `${DIR}/${id}/still/${n}-0.webp`];
    expect([atlases.wave, atlases.stage]).toEqual(greets ? [still('mouth')[0], still('stage')[0]] : [`${DIR}/${id}/wave.json`, `${DIR}/${id}/stage.json`]);
    expect(!!atlases.stageExtra).toBe(!greets);
    // (Who speaks on the bending picture does not need the painted half-open mouth either.)
    for (const n of ['mouth', 'stage']) for (const f of still(n)) expect([f, offline(f), size(f) > 0]).toEqual([f, greets && !(n === 'mouth' && REACTIONS[id]), true]);
    for (const n of ['wave', 'stage', 'stage-extra']) for (const f of [`${DIR}/${id}/${n}.json`, `${DIR}/${id}/${n}-0.webp`]) expect([f, offline(f), size(f) > 0]).toEqual([f, !greets, true]);
    if (!greets) return;
    // What stays of them is what is asked for by name, at the size of the sheets it stands for.
    const frames = (path: string): Array<{ filename: string; sourceSize: object; spriteSourceSize: object }> => (JSON.parse(readFileSync(`public/${path}`, 'utf8')) as Sheet).textures.flatMap((t) => t.frames);
    for (const [small, whole, frame] of [[atlases.wave, 'wave', 'mouth-a'], [atlases.stage, 'stage', 'idle-00']] as const) {
      const was = frames(`${DIR}/${id}/${whole}.json`).find((f) => f.filename === frame)!;
      expect(frames(small)).toMatchObject([{ filename: frame, sourceSize: was.sourceSize, spriteSourceSize: was.spriteSourceSize }]);
    }
  });

  it.each(FIGURED)('%s: who does everything on the bending picture has a sheet for it, and her paintings are neither loaded nor shipped', (id) => {
    const both = [`${DIR}/${id}/${MAZE_SHEET(id)}.json`, `${DIR}/${id}/${MAZE_SHEET(id)}-0.webp`];
    expect(ASSETS.characters[id].atlases.more).toBe(both[0]);
    for (const f of both) expect([f, offline(f), size(f) > 0]).toEqual([f, true, true]);
    for (const f of ['more.json', 'more-0.webp'].map((n) => `${DIR}/${id}/${n}`)) expect([f, offline(f), RETIRED.some((re) => re.test(f)), size(f) > 0]).toEqual([f, false, true, true]);
    const { size: s, frames, rig } = (JSON.parse(readFileSync(`public/${both[0]}`, 'utf8')) as Sheet).textures[0]!;
    expect(rig.decodedBytes).toBe(s.w * s.h * 4);
    expect(rig.decodedBytes).toBeLessThanOrEqual(painted[id]!.decodedBytes.more / 2);
    expect(Math.max(s.w, s.h)).toBeLessThanOrEqual(2048);
    const names = new Set(frames.map((f) => f.filename));
    const own = ARMED.has(id) ? ['mouth', 'laugh-l', 'laugh-r', ...(['arm', 'other'] as const).flatMap((a) => [`${a}-upper`, ...Object.keys(rig[a]!.hands).map((h) => `${a}-${h}`)])] : ['jaw', 'fangs'];
    for (const n of ['plate', ...own]) for (const k of ['', '@2']) expect(names, n + k).toContain(n + k);
  });

  it.each([...ARMED])('%s: her sheet with the arm takes no more memory than the painted idle frames and the painted wave it replaces', (id) => {
    const { size: s, frames, rig } = (JSON.parse(readFileSync(`public/${DIR}/${id}/arm/arm.json`, 'utf8')) as Sheet).textures[0]!;
    expect(rig.decodedBytes).toBe(s.w * s.h * 4);
    expect(rig.decodedBytes).toBeLessThanOrEqual(painted[id]!.decodedBytes.idle + painted[id]!.decodedBytes.wave);
    expect(Math.max(s.w, s.h)).toBeLessThanOrEqual(2048);
    const names = new Set(frames.map((f) => f.filename));
    for (const n of ['plate', 'mouth', 'arm-upper', ...Object.keys(rig.arm!.hands).map((h) => `arm-${h}`)]) for (const k of ['', '@2']) expect(names, n + k).toContain(n + k);
  });

  it.each(FRIENDS)('%s: has every layer at both sizes, within the 2048 px edge', (id) => {
    const sheet = sheetOf(id);
    const names = new Set(sheet.frames.map((f) => f.filename));
    const layers = ['plate', ...['iris', 'rim', 'idle-03', 'idle-04', 'idle-05'].flatMap((n) => Object.keys(sheet.rig.eyes).map((side) => `${n}-${side}`))];
    for (const n of layers) for (const s of ['', '@2']) expect(names, n + s).toContain(n + s);
    expect(Math.max(sheet.size.w, sheet.size.h)).toBeLessThanOrEqual(2048);
  });

  it.each(FRIENDS)('%s: takes no more memory than the painted idle frames it replaces', (id) => {
    const { size, rig } = sheetOf(id);
    expect(rig.decodedBytes).toBe(size.w * size.h * 4);
    expect(rig.decodedBytes).toBeLessThanOrEqual(painted[id]!.decodedBytes.idle);
  });

  it.each(FRIENDS)('%s: still holds the painted corner frames the collection copies from the idle atlas', (id) => {
    const corner = painted[id]!;
    const pages = (JSON.parse(readFileSync(`public/${ASSETS.characters[id].atlases.idle}`, 'utf8')) as Sheet).textures;
    // Beside an arm they are a page of their own, which the mesh never needs.
    if (ARMED.has(id)) expect(pages.map((p) => p.frames.some((x) => x.filename.startsWith('idle-') && !/-[lr](@2)?$/.test(x.filename)))).toEqual([false, true]);
    for (const name of ['idle-00', 'idle-04']) {
      const f = pages.flatMap((p) => p.frames).find((x) => x.filename === name);
      expect(f?.sourceSize, name).toEqual({ w: corner.frameWidth, h: corner.frameHeight });
      // Painted, not an empty stand-in.
      expect(f!.spriteSourceSize.h, name).toBeGreaterThan(corner.frameHeight * 0.9);
    }
  });
});
