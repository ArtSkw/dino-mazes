import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateMaze, nodeNeighbors, profileFor } from '../../src/domain/maze';
import { TrailEngine } from '../../src/domain/trail';
import { ASSETS } from '../../src/game/assets';
import { LEAD_IN } from '../../src/game/actorTiming';
import { amplify, bendPoint, BLINK_GAP, LIMIT, lookAt, MOTION, Motor, oneBlink, press, PUPPET, REST, sectionAt, STRONG_LIMIT, watchTrail, type Pose, type Rig } from '../../src/game/puppet';
import type { Layout } from '../../src/platform/layout';
import { centerlinePath } from './helpers';

const DIR = 'public/assets/characters/bill';
interface Sheet {
  textures: Array<{ size: { w: number; h: number }; frames: Array<{ filename: string; spriteSourceSize: { w: number; h: number }; sourceSize: { w: number; h: number } }>; rig: Rig & { decodedBytes: number } }>;
}
const sheet = (JSON.parse(readFileSync(`${DIR}/puppet/puppet.json`, 'utf8')) as Sheet).textures[0]!;
const rig = sheet.rig;
const [W, H] = rig.canvas;
const { chest, chin } = rig.spine;
const grid = Array.from({ length: 21 * 41 }, (_, i) => ({ x: ((i % 21) / 20) * W, y: (Math.floor(i / 21) / 40) * H }));
const FURTHEST: Pose[] = [
  { low: LIMIT.bend / 2, high: LIMIT.bend / 2, head: LIMIT.head, stretch: LIMIT.stretch, breath: LIMIT.breath, eyeX: LIMIT.eye, eyeY: LIMIT.eye, iris: LIMIT.iris },
  { low: -LIMIT.bend / 2, high: -LIMIT.bend / 2, head: -LIMIT.head, stretch: -LIMIT.dip, breath: 0, eyeX: -LIMIT.eye, eyeY: -LIMIT.eye, iris: 0 },
];
/** The furthest the stronger version goes: bent to each side, stretched and dipped. */
const STRONGEST: Pose[] = [1, -1].map((side) => ({
  ...REST,
  low: (side * STRONG_LIMIT.bend) / 2,
  high: (side * STRONG_LIMIT.bend) / 2,
  head: side * STRONG_LIMIT.head,
  stretch: side > 0 ? STRONG_LIMIT.stretch : -STRONG_LIMIT.dip,
}));
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
/** The child everywhere at once: looks, dips, glances and eagerness thrown at him at random (seeded). */
function restless(motor: Motor, dt: number, seconds: number, each: (p: Pose) => void): void {
  let seed = 7;
  const rand = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < seconds; t += dt) {
    if (rand() < 0.05) motor.look = rand() < 0.3 ? null : { bend: rand() * 4 - 2, rise: rand() - 0.5, eyeX: rand() - 0.5, eyeY: rand() - 0.5 };
    if (rand() < 0.03) motor.eager = rand() < 0.5;
    if (rand() < 0.02) motor.dip();
    if (rand() < 0.02) motor.glance({ bend: rand() - 0.5, rise: 0, eyeX: 0.04, eyeY: 0 }, 1);
    each(motor.step(dt));
  }
}

describe('puppet pose', () => {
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
    for (const pose of [...FURTHEST, ...STRONGEST]) {
      expect(angle(pose, 1)).toBeCloseTo(pose.head, 6);
      // No tenth of the neck takes more than a fifth of the head's and the neck's largest turn together.
      const most = (Math.abs(pose.head) + Math.abs(pose.low + pose.high) / 2) / 5;
      for (let s = 0; s < 1; s += 0.02) expect(Math.abs(angle(pose, Math.min(1, s + 0.1)) - angle(pose, s))).toBeLessThan(most);
    }
  });

  it('bends without a cut or a fold', () => {
    for (const pose of [...FURTHEST, ...STRONGEST]) {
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

describe('puppet motion', () => {
  it('keeps every limit, whatever he is asked to follow', () => {
    restless(new Motor(3), 1 / 60, 120, (p) => {
      expect(Math.abs(p.low + p.high)).toBeLessThanOrEqual(LIMIT.bend + 1e-9);
      expect(Math.abs(p.head)).toBeLessThanOrEqual(LIMIT.head + 1e-9);
      expect(p.stretch).toBeLessThanOrEqual(LIMIT.stretch);
      expect(p.stretch).toBeGreaterThanOrEqual(-LIMIT.dip);
      expect(p.breath).toBeGreaterThanOrEqual(0);
      expect(p.breath).toBeLessThanOrEqual(LIMIT.breath);
      expect(Math.max(Math.abs(p.eyeX), Math.abs(p.eyeY))).toBeLessThanOrEqual(LIMIT.eye);
      expect(p.iris).toBeLessThanOrEqual(LIMIT.iris);
    });
  });

  it('moves the head without a jump between frames', () => {
    const motor = new Motor(1);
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
    for (const bend of [0.05, 0.12, 0.2, -0.2]) {
      const motor = new Motor(5);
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
      for (let i = peak + 1; i < speed.length; i++) expect(speed[i]!).toBeLessThan(speed[i - 1]! + 1e-4);
    }
  });

  it('is the same movement at 30 and 120 frames a second', () => {
    const run = (dt: number): Pose => {
      const m = new Motor(2);
      m.look = { bend: 0.2, rise: 0.02, eyeX: 0.04, eyeY: 0 };
      for (let i = 0; i < Math.round(0.6 / dt); i++) m.step(dt);
      return m.pose;
    };
    expect(run(1 / 30).low).toBeCloseTo(run(1 / 120).low, 2);
    expect(run(1 / 30).eyeX).toBeCloseTo(run(1 / 120).eyeX, 2);
  });

  it('hands over at the plate, at a standstill, and wakes from it', () => {
    const motor = new Motor(4);
    motor.look = { bend: 0.21, rise: 0, eyeX: 0.04, eyeY: -0.02 };
    motor.eager = true;
    for (let i = 0; i < 90; i++) motor.step(1 / 60);
    const before = { ...motor.pose };
    const ms = motor.restMs();
    expect(ms).toBeLessThanOrEqual(MOTION.restMs[1]);
    motor.toRest(ms);
    // No kick at the start of the way back.
    expect(Math.abs(motor.step(1 / 240).high - before.high)).toBeLessThan(0.002);
    for (let t = 1 / 240; t < ms / 1000; t += 1 / 240) motor.step(1 / 240);
    motor.step(1 / 60);
    for (const k of Object.keys(REST) as Array<keyof Pose>) expect(motor.pose[k]).toBeCloseTo(0, 12);
    motor.wake();
    for (const v of Object.values(motor.step(1 / 60))) expect(Math.abs(v as number)).toBeLessThan(0.002);
  });

  it('comes back from a stretched neck without a spike of speed', () => {
    const motor = new Motor(4);
    motor.look = { bend: 0.15, rise: 0, eyeX: 0.03, eyeY: 0 };
    motor.eager = true;
    for (let i = 0; i < 120; i++) motor.step(1 / 60);
    const at = (): number => bendPoint(rig, motor.pose, rig.spine.x, 0).y;
    const far = Math.abs(at() - bendPoint(rig, REST, rig.spine.x, 0).y);
    const ms = motor.restMs();
    expect(ms).toBeGreaterThan(190);
    motor.toRest(ms);
    let last = at();
    let peak = 0;
    for (let t = 0; t < ms / 1000; t += 1 / 120) {
      motor.step(1 / 120);
      peak = Math.max(peak, Math.abs(at() - last) * 120);
      last = at();
    }
    // A move that swells and dies away peaks at about twice its average speed.
    expect(peak).toBeLessThan((2.1 * far * 1000) / ms);
  });

  it('lives on when the painting never comes', () => {
    const motor = new Motor(4);
    motor.toRest(100);
    for (let i = 0; i < 240; i++) motor.step(1 / 60);
    expect(motor.pose.breath + Math.abs(motor.pose.low)).toBeGreaterThan(0.001);
  });

  it('presses from a standstill and lets go completely', () => {
    expect(press(0, 116)).toBeCloseTo(0, 9);
    expect(press(8, 116)).toBeGreaterThan(-0.001);
    expect(press(116, 116)).toBeCloseTo(-MOTION.press, 9);
    expect(press(1e9, 116)).toBeCloseTo(0, 9);
    expect(press(Infinity, 116)).toBeCloseTo(0, 9);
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
    const at = (x: number, y: number): ReturnType<typeof lookAt> => lookAt({ x: 0, y: 0 }, { x, y }, { w: 1000, h: 800 });
    expect(at(0, 0)).toMatchObject({ bend: 0, eyeX: 0, eyeY: 0 });
    expect(at(800, 0).bend).toBeGreaterThan(at(300, 0).bend * 1.25);
    expect(at(300, 0).bend).toBeGreaterThan(at(100, 0).bend * 1.5);
    expect(at(-300, 0).bend).toBeCloseTo(-at(300, 0).bend, 9);
    expect(at(0, -500).rise).toBeGreaterThan(0.02);
    expect(at(0, 500).rise).toBeLessThan(-0.02);
    expect(Math.abs(at(9999, 0).eyeX)).toBeLessThanOrEqual(LIMIT.eye);
  });
});

describe('puppet files', () => {
  it('is off without the dev switch: the game loads the painted idle frames', () => {
    expect(PUPPET).toBeNull();
    expect(ASSETS.characters.bill.atlases.idle).not.toContain('puppet');
  });

  it('has every layer at both sizes and costs less memory than the idle frames it replaces', () => {
    const names = new Set(sheet.frames.map((f) => f.filename));
    const layers = ['plate', ...['iris', 'rim', 'idle-03', 'idle-04', 'idle-05'].flatMap((n) => [`${n}-l`, `${n}-r`])];
    for (const n of layers) for (const s of ['', '@2']) expect(names, n + s).toContain(n + s);
    const painted = JSON.parse(readFileSync(`public/${ASSETS.characters.bill.atlases.idle}`, 'utf8')) as { textures: Array<{ size: { w: number; h: number } }> };
    const bytes = (t: Array<{ size: { w: number; h: number } }>): number => t.reduce((n, { size }) => n + size.w * size.h * 4, 0);
    expect(bytes([sheet])).toBeLessThan(bytes(painted.textures));
  });

  it('still holds the painted corner frames the collection copies from the idle atlas', () => {
    const corner = ASSETS.characters.bill;
    for (const name of ['idle-00', 'idle-04']) {
      const f = sheet.frames.find((x) => x.filename === name);
      expect(f?.sourceSize, name).toEqual({ w: corner.frameWidth, h: corner.frameHeight });
      // Painted, not an empty stand-in.
      expect(f!.spriteSourceSize.h, name).toBeGreaterThan(corner.frameHeight * 0.9);
    }
  });
});

describe('the stronger version', () => {
  it('rests on the same painted plate', () => {
    expect(amplify({ ...REST })).toEqual(REST);
  });

  it('moves more than the calm one and keeps its own limits', () => {
    for (const pose of FURTHEST) {
      const p = amplify(pose);
      expect(Math.abs(p.low + p.high)).toBeGreaterThan(Math.abs(pose.low + pose.high) * 1.1);
      expect(Math.abs(p.low + p.high)).toBeLessThanOrEqual(STRONG_LIMIT.bend);
      expect(Math.abs(p.head)).toBeGreaterThan(Math.abs(pose.head) * 1.1);
      expect(Math.abs(p.head)).toBeLessThanOrEqual(STRONG_LIMIT.head);
      expect(p.stretch).toBeLessThanOrEqual(STRONG_LIMIT.stretch);
      expect(p.stretch).toBeGreaterThanOrEqual(-STRONG_LIMIT.dip);
      expect(Math.max(Math.abs(p.eyeX), Math.abs(p.eyeY))).toBeLessThanOrEqual(STRONG_LIMIT.eye + 1e-9);
    }
  });
});
