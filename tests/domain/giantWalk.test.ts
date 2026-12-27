import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Point } from '../../src/domain/types';
import { GiantSkin, type Figure } from '../../src/game/giantFigure';
import { cyclic, eyeAt, gaitFor, kneeBetween, Limb, onTrunk, poseAt, squeezed, stretch, trunkJoints, WALK, walkedAt, weightsAt, type Gait, type GiantRig, type LegRig } from '../../src/game/giantWalk';

/** The figure the game draws, as tools/art/giant.py cut it. */
const FIGURE = JSON.parse(readFileSync('public/assets/passage/giganto.json', 'utf8')) as Figure;
const GIANT = FIGURE.rig;

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const SIDES = ['near', 'far'] as const;
const at = (x: number, y: number): Point => ({ x, y });

/** The first full painting (27 December 2026): short legs, the hock low over a long flat foot. */
const FIRST: GiantRig = (() => {
  const near: LegRig = { hip: at(920, 516), knee: at(1062, 645), ankle: at(973, 789), ball: at(1080, 880), tip: at(1190, 910) };
  const back = (p: Point): Point => at(p.x + 20, p.y - 5);
  return { ...GIANT, head: 438, ground: 910, farther: 5, near, far: { hip: back(near.hip), knee: back(near.knee), ankle: back(near.ankle), ball: back(near.ball), tip: back(near.tip) }, neck: [at(1110, 407), at(1200, 260)], tail: [at(752, 505), at(600, 500), at(418, 523), at(33, 550)] };
})();

/** Him with other bones: longer, shorter, another share between them. */
function varied(seed: number): GiantRig {
  let s = seed * 7919 + 1;
  const rand = (a: number, b: number): number => a + ((b - a) * ((s = (s * 16807) % 2147483647) / 2147483647));
  const H = GIANT.head * rand(0.9, 1.7);
  const G = GIANT.ground;
  const hip = at(800, G - H);
  const thigh = H * rand(0.4, 0.5);
  const shin = H * rand(0.42, 0.52);
  const foot = H * rand(0.24, 0.34);
  const lean = rand(0.4, 0.8);
  const ball = at(840 + rand(0, 60), G - H * rand(0.05, 0.08));
  const ankle = at(ball.x - foot * Math.sin(lean), ball.y - foot * Math.cos(lean));
  const near: LegRig = { hip, knee: kneeBetween(hip, ankle, thigh, shin), ankle, ball, tip: at(ball.x + H * rand(0.18, 0.27), G) };
  return { ...GIANT, near, far: near };
}

const RIGS: Array<[string, GiantRig]> = [['his painting', GIANT], ['the first painting', FIRST], ...Array.from({ length: 12 }, (_, i): [string, GiantRig] => [`varied ${i + 1}`, varied(i + 1)])];
/** Two whole cycles and the seams between them, every few ms. */
const times = (g: Gait, step = 4): number[] => Array.from({ length: Math.ceil((4 * g.stepMs) / step) }, (_, i) => i * step);

describe.each(RIGS)('the walk: %s', (_, rig) => {
  const gait = gaitFor(rig);
  const joints = trunkJoints(rig);
  const limbs = { near: new Limb(rig, 'near'), far: new Limb(rig, 'far') };

  it('keeps the painted sole and toes of a standing foot on the same grains of sand', () => {
    for (const side of SIDES) {
      const leg = rig[side];
      // Points of the paint, not of the skeleton: under the ball, along the toes, over the knuckle, the claw.
      const paint = [at(leg.ball.x, leg.tip.y), at((leg.ball.x + leg.tip.x) / 2, leg.tip.y), at((leg.ball.x + leg.tip.x) / 2, leg.ball.y - 12), leg.tip];
      const places = paint.map((p) => limbs[side].find(p));
      let held: { step: number; pts: Point[] } | null = null;
      let stood = 0;
      for (const t of times(gait, 2)) {
        const pose = poseAt(rig, gait, t);
        const c = t / (2 * gait.stepMs) - (side === 'near' ? 0 : 0.5);
        // The toes of an arriving foot come down just after its pad.
        if (!pose[side].planted || c - Math.floor(c) < 0.0401) {
          held = null;
          continue;
        }
        const line = limbs[side].posed(pose);
        const pts = places.map((q) => limbs[side].place(line, q));
        if (held?.step === Math.floor(c)) pts.forEach((p, i) => expect(dist(p, held!.pts[i]!)).toBeLessThan(0.001));
        else held = { step: Math.floor(c), pts };
        stood++;
      }
      expect(stood).toBeGreaterThan(times(gait, 2).length / 2);
    }
  });

  it('puts the pad down where it stands: no slide as it lands, none as the toes peel', () => {
    for (const side of SIDES) {
      const off = side === 'near' ? 0 : gait.stepMs;
      const contact = 2 * gait.stepMs + off;
      const ball = (t: number): Point => poseAt(rig, gait, t)[side].ball;
      expect(Math.abs(ball(contact - 20).x - ball(contact).x)).toBeLessThan(1);
      expect(dist(ball(contact), ball(contact + 0.6 * gait.stepMs))).toBeLessThan(1e-6);
      const tip = (p: number): Point => poseAt(rig, gait, contact + 2 * gait.stepMs * p)[side].tip;
      for (const p of [0.63, 0.65, 0.69]) expect(dist(tip(p), tip(0.5))).toBeLessThan(1e-6);
    }
  });

  it('never jumps: not at a contact, not where the cycle closes, not as a foot lifts', () => {
    const run = (step: number): Point[][] =>
      times(gait, step).map((t) => {
        const p = poseAt(rig, gait, t);
        const x = walkedAt(gait, t);
        return [p.near.hip, p.near.knee, p.near.ankle, p.near.ball, p.near.tip, p.far.knee, p.far.ankle, p.far.ball, p.far.tip, at(p.body.x, p.body.y)].map((q) => at(q.x - x, q.y));
      });
    const most = (frames: Point[][]): number => Math.max(...frames.slice(1).map((f, i) => Math.max(...f.map((q, j) => dist(q, frames[i]![j]!)))));
    // Halve the time between two frames and the largest move halves too: a jump would stay.
    expect(most(run(1))).toBeLessThan(0.62 * most(run(2)));
    const a = poseAt(rig, gait, 0);
    const b = poseAt(rig, gait, 2 * gait.stepMs);
    a.turns.forEach((v, i) => expect(b.turns[i]).toBeCloseTo(v, 9));
    expect(b.farArm.tip.y).toBeCloseTo(a.farArm.tip.y, 6);
    expect(b.near.ball.x - a.near.ball.x).toBeCloseTo(2 * gait.step, 6);
  });

  it('keeps every bone its length, the knee bent forward, and the far end of the paint on the skeleton', () => {
    for (const t of times(gait, 16)) {
      const pose = poseAt(rig, gait, t);
      for (const side of SIDES) {
        const l = rig[side];
        const w = pose[side];
        for (const [a, b] of [['hip', 'knee'], ['knee', 'ankle'], ['ankle', 'ball'], ['ball', 'tip']] as const) expect(dist(w[a], w[b])).toBeCloseTo(dist(l[a], l[b]), 6);
        const straight = (w.knee.y - w.hip.y) / (w.ankle.y - w.hip.y);
        expect(w.knee.x).toBeGreaterThan(w.hip.x + (w.ankle.x - w.hip.x) * straight);
        for (const j of ['ball', 'tip'] as const) expect(dist(limbs[side].place(limbs[side].posed(pose), limbs[side].find(l[j])), w[j])).toBeLessThan(0.01);
      }
    }
    expect(stretch(rig, gait)).toBeLessThanOrEqual(0.985);
  });

  it('carries the passing foot clear of the sand, claws and all', () => {
    for (const side of SIDES) {
      const sand = side === 'near' ? 0 : -rig.farther;
      let highest = 0;
      for (const t of times(gait)) {
        const w = poseAt(rig, gait, t)[side];
        expect(w.tip.y).toBeLessThan(sand + 0.01);
        expect(w.lift).toBeGreaterThan(-0.01);
        highest = Math.max(highest, w.lift);
      }
      expect(highest).toBeGreaterThan(0.08 * gait.hips);
    }
  });

  it('is heavy: the hips are lowest after the contact, then the chest, the head and the tail, and they rise slower than they fell', () => {
    const lowest = (y: (t: number) => number): number => {
      const ts = Array.from({ length: 400 }, (_, i) => gait.stepMs * (2 + i / 400));
      return (ts.reduce((a, b) => (y(b) > y(a) ? b : a)) - 2 * gait.stepMs) / gait.stepMs;
    };
    const on = (p: Point) => (t: number): number => {
      return onTrunk(rig, joints, weightsAt(joints, p), poseAt(rig, gait, t), p).y;
    };
    const hips = lowest((t) => poseAt(rig, gait, t).body.y);
    const chest = lowest(on(rig.neck[0]));
    const head = lowest(on(at(rig.neck[1].x + rig.head / 2, rig.neck[1].y)));
    const tip = lowest(on(rig.tail[rig.tail.length - 1]!));
    expect(hips).toBeGreaterThan(0.12);
    expect(chest).toBeGreaterThan(hips + 0.03);
    expect(head).toBeGreaterThan(hips + 0.06);
    expect(tip).toBeGreaterThan(head + 0.08);
    expect(tip).toBeLessThan(0.75);
    // Falls for 0.4 of the step, rises for the rest.
    const highest = lowest((t) => -poseAt(rig, gait, t).body.y);
    expect(1 - (highest - hips)).toBeLessThan(0.45);
  });
});

describe('the step', () => {
  it('comes from the leg: a longer one goes slower and further; 0.9 head lengths is the 880 ms of the walk chart, taken calmly', () => {
    expect(gaitFor(FIRST).stepMs * WALK.calm).toBeCloseTo(880, 0);
    const now = gaitFor(GIANT);
    expect(now.stepMs).toBeGreaterThan(1280);
    expect(now.stepMs).toBeLessThan(1340);
    expect(now.step / GIANT.head).toBeGreaterThan(gaitFor(FIRST).step / FIRST.head);
  });

  it('follows the two sliders, and never asks for a step his legs cannot reach', () => {
    const now = gaitFor(GIANT);
    expect(gaitFor(GIANT, 0.8).stepMs).toBeCloseTo(now.stepMs / 0.8, 6);
    expect(gaitFor(GIANT, 1, 0.8).step).toBeCloseTo(now.step * 0.8, 6);
    const far = gaitFor(GIANT, 1, 3);
    expect(far.step).toBeLessThan(1.4 * now.hips); // not the 2.1 it asked for
    expect(stretch(GIANT, far)).toBeLessThanOrEqual(0.986);
  });
});

describe('the bend across a joint', () => {
  const gait = gaitFor(GIANT);

  /** Half the leg's thickness round each joint and along each bone, hip to toes. */
  const THICK = [110, 95, 80, 62, 46, 42, 38, 34];
  /** The cells of the mesh that hold paint, as corners in the painting. */
  const cells = (limb: Limb, box: readonly number[]): Point[][] => {
    const [x0, y0, w, h] = box as [number, number, number, number];
    const out: Point[][] = [];
    for (let x = x0; x + 14 <= x0 + w; x += 14) {
      for (let y = y0; y + 14 <= y0 + h; y += 14) {
        const quad = [at(x, y), at(x + 14, y), at(x + 14, y + 14), at(x, y + 14)];
        if (quad.map((p) => limb.find(p)).every((q) => Math.abs(q.side) < THICK[q.i]! && Math.abs(q.past) < 1)) out.push(quad);
      }
    }
    return out;
  };
  const area = (q: Point[]): number => q.reduce((sum, p, i) => sum + p.x * q[(i + 1) % 4]!.y - p.y * q[(i + 1) % 4]!.x, 0) / 2;

  it('puts every point of a limb back where it was painted when nothing turns', () => {
    const still = { ...poseAt(GIANT, gait, 0), ...GIANT, body: { x: GIANT.near.hip.x, y: GIANT.near.hip.y, pitch: 0 } } as unknown as ReturnType<typeof poseAt>;
    for (const piece of FIGURE.pieces) {
      if (piece.of === 'trunk') continue;
      const limb = new Limb(GIANT, piece.of);
      const line = limb.posed(still);
      const [x, y, w, h] = piece.box;
      for (let i = 0; i <= 30; i++) for (let j = 0; j <= 30; j++) expect(dist(limb.place(line, limb.find(at(x + (w * i) / 30, y + (h * j) / 30))), at(x + (w * i) / 30, y + (h * j) / 30))).toBeLessThan(1e-6);
    }
  });

  it('never turns the skin over that shows: down the middle of a leg and over the outside of every bend', () => {
    const box = FIGURE.pieces.find((p) => p.name === 'near-leg')!.box;
    const limb = new Limb(GIANT, 'near');
    // The knee folds towards the calf (side +), the hock and the toes towards the shin (side -). On the
    // inside the thigh may come to lie over the calf: that is a crease, drawn from the far end up.
    const shows = (q: Point): boolean => {
      const { i, side } = limb.find(q);
      return i < 2 || (i < 4 ? side < 18 : side > -12);
    };
    const quads = cells(limb, box).filter((q) => q.every(shows)).map((q) => q.map((p) => limb.find(p)));
    expect(quads.length).toBeGreaterThan(200);
    let worst = Infinity;
    for (const t of times(gait, 60)) {
      const line = limb.posed(poseAt(GIANT, gait, t));
      for (const q of quads) worst = Math.min(worst, area(q.map((o) => limb.place(line, o))));
    }
    expect(worst).toBeGreaterThan(0);
  });
});

describe('the skin of the figure', () => {
  afterEach(() => vi.restoreAllMocks());

  type Line = { at: Point; dir: Point };
  /** The place of a point on a limb by asking the whole line every time: slow, and the measure of the quick way. */
  function plain(limb: Limb, p: Point): { i: number; u: number } {
    const { on, rest, spans } = limb as unknown as { on(line: unknown, i: number, u: number): Line; rest: unknown; spans: number[] };
    const far = (i: number, u: number): number => {
      const q = on.call(limb, rest, i, u).at;
      return Math.hypot(p.x - q.x, p.y - q.y);
    };
    let best = { i: 0, u: 0, d: Infinity };
    for (let i = 0; i < spans.length; i++) {
      for (let n = 0; n <= 40; n++) {
        const d = far(i, n / 40);
        if (d < best.d) best = { i, u: n / 40, d };
      }
    }
    let [low, high] = [Math.max(0, best.u - 1 / 40), Math.min(1, best.u + 1 / 40)];
    for (let n = 0; n < 30; n++) {
      const [a, b] = [low + (high - low) / 3, high - (high - low) / 3];
      if (far(best.i, a) < far(best.i, b)) high = b;
      else low = a;
    }
    return { i: best.i, u: (low + high) / 2 };
  }

  it('every vertex lies where the slow search puts it, to the last digit', () => {
    const skin = new GiantSkin(FIGURE);
    skin.work();
    expect(skin.ready).toBe(true);
    let places = 0;
    for (const { piece, limb, cols, rows, points } of skin.parts) {
      expect(points, piece.name).toHaveLength((cols + 1) * (rows + 1));
      const [x, y, w, h] = piece.box;
      points.forEach((q, n) => {
        if (!limb || !('on' in q)) return;
        const p = { x: x + (w * (n % (cols + 1))) / cols, y: y + (h * Math.floor(n / (cols + 1))) / rows };
        const { i, u } = plain(limb, p);
        // Not `toBe`, ten thousand times over: that alone takes seconds.
        if (q.on.i !== i || q.on.u !== u) throw new Error(`${piece.name} ${n}: ${q.on.i} ${q.on.u}, not ${i} ${u}`);
        places++;
      });
    }
    expect(places).toBeGreaterThan(9000);
  });

  it('is the same whether found in one go, in slices, or half ahead and the rest at once', () => {
    const [whole, sliced, late] = [new GiantSkin(FIGURE), new GiantSkin(FIGURE), new GiantSkin(FIGURE)];
    whole.work();
    // A clock that says a millisecond has gone by every time it is asked: a slice of 4 ms is a handful of places.
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now++);
    const found = (skin: GiantSkin): number => skin.parts.reduce((n, { points }) => n + points.length, 0);
    let slices = 0;
    while (!sliced.ready) {
      const before = found(sliced);
      sliced.work(4);
      expect(found(sliced) - before).toBeLessThanOrEqual(4);
      if (++slices === 700) late.work(3000);
    }
    expect(slices).toBeGreaterThan(2000);
    expect(late.ready).toBe(false);
    expect(found(late)).toBeGreaterThan(1000);
    clock.mockRestore();
    late.work();
    const digits = (skin: GiantSkin): string => JSON.stringify(skin.parts.map(({ points }) => points));
    expect(digits(sliced)).toBe(digits(whole));
    expect(digits(late)).toBe(digits(whole));
  });
});

describe('small things', () => {
  it('skin inside a tightening bend is squeezed: in its order, short of the middle, untouched where the bend is as painted', () => {
    const [painted, now] = [1 / 160, 1 / 100];
    let last = 0;
    for (let side = 1; side <= 1 / painted; side++) {
      const s = squeezed(side, painted, now);
      expect(s).toBeGreaterThan(last);
      expect(s).toBeLessThanOrEqual(1 / now + 1e-9);
      expect(squeezed(-side, painted, now)).toBeCloseTo(-s, 9);
      expect(squeezed(side, painted, painted)).toBe(side);
      expect(squeezed(side, now, painted)).toBe(side);
      last = s;
    }
    expect(squeezed(20, painted, now)).toBeCloseTo(20, 1);
  });

  it('curves never pass their keys and stay flat between equal ones', () => {
    const f = cyclic([[0, 1], [0.2, 4], [0.5, 4], [0.8, -2]]);
    for (let i = 0; i <= 300; i++) {
      const v = f(i / 100 - 1);
      expect(v).toBeLessThanOrEqual(4 + 1e-9);
      expect(v).toBeGreaterThanOrEqual(-2 - 1e-9);
    }
    expect(f(0.33)).toBe(4);
    expect(f(1.2)).toBeCloseTo(4, 9);
  });

  it('the eye blinks slowly, at least 600 ms apart, and looks at the child once', () => {
    let looks = 0;
    let shut = -Infinity;
    let was = eyeAt(0);
    for (let t = 0; t < 9200; t += 5) {
      const e = eyeAt(t);
      if (e.look > 0.5 && was.look <= 0.5) looks++;
      if (e.lid > 0.99 && was.lid <= 0.99) {
        expect(t - shut).toBeGreaterThan(600);
        shut = t;
      }
      expect(Math.abs(e.lid - was.lid)).toBeLessThan(0.12);
      was = e;
    }
    expect(looks).toBe(1);
  });
});
