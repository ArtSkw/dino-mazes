/** The arm that is a piece of its own (src/game/arm.ts): at rest it is the painted plate, and it moves without a break. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CharacterId } from '../../src/domain/types';
import { across, ARM_REST, ArmMotor, elbow, handOn, inPicture, layHand, layUpper, pieceLength, SWAP, type ArmAim, type ArmPose, type ArmRig, type Hand, type Rib } from '../../src/game/arm';
import { ARM_TEMPERS, billArm, blown } from '../../src/game/greetings';
import { REACTIONS } from '../../src/game/reactions';

const rigOf = (id: string): ArmRig => (JSON.parse(readFileSync(`public/assets/characters/${id}/arm/arm.json`, 'utf8')) as { textures: [{ rig: { arm: ArmRig } }] }).textures[0].rig.arm;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
const seeded = (seed: number): (() => number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const DT = 1 / 60;

/** The arm is on the picture's left: raising it turns it the other way than the others'. */
const LEFT = new Set<CharacterId>(['rocky']);

describe.each(Object.keys(ARM_TEMPERS) as CharacterId[])('the arm of %s', (id) => {
  const rig = rigOf(id);
  const temper = ARM_TEMPERS[id]!;
  const N = 12;
  const some = (rand: () => number): ArmAim => ({ up: rand() * 1.75, upper: 0.6 + rand() * 0.55, fore: (LEFT.has(id) ? -1 : 1) * rand() * 1.6, lower: 0.9 + rand() * 0.7, hand: rand() - 0.5, shape: rand() < 0.5 && rig.hands.scratch ? 'scratch' : 'open', behind: rand() < 0.5 });

  it('at rest every piece lies where it was painted', () => {
    for (const [piece, ribs] of [rig.upper, ...(rig.core ? [rig.core] : [])].map((p) => [p, layUpper(rig, p, ARM_REST, N)] as const)) {
      ribs.forEach((r, i) => {
        for (const side of [-piece.half[0], 0, piece.half[1]]) expect(dist(across(r, side), across(inPicture(piece, N)[i]!, side))).toBeLessThan(0.2);
      });
    }
    // The forearm turns about the elbow; there its picture and its place are the same too.
    expect(dist(elbow(rig, ARM_REST), { x: rig.hands.rest.from[0], y: rig.hands.rest.from[1] })).toBeLessThan(0.2);
  });

  it('the shoulder never leaves the body', () => {
    const at = (up: number): Rib => layUpper(rig, rig.upper, { ...ARM_REST, up, upper: 0.7 }, N)[0]!;
    for (const up of [0.4, 0.8, 1.2, 1.75]) expect(dist(at(up), at(0))).toBeLessThan(12);
  });

  it('moves without a jump, whatever it is asked, except for the one moment the hands change', () => {
    const rand = seeded(9);
    const m = new ArmMotor(temper);
    let before: Rib[] | null = null;
    let was: Hand = 'rest';
    // The finer time is cut the shorter each step (here a sixteenth of a frame); a break would stay as it is.
    const fine = 16;
    for (let i = 0; i < 60 * 60 * fine; i++) {
      if (rand() < 0.03 / fine) m.take(rand() < 0.3 ? null : some(rand));
      if (rand() < 0.01 / fine) m.toRest(200);
      m.step(DT / fine);
      const now = handOn(m.pose, m.shape);
      const ribs = layHand(rig, now, m.pose, N);
      if (before && now === was) ribs.forEach((r, k) => expect(dist(r, before![k]!), `frame ${i}`).toBeLessThan(20));
      before = ribs;
      was = now;
    }
  });

  it('comes home within the time it is given, from any pose and speed, and stays there', () => {
    const rand = seeded(3);
    for (let k = 0; k < 200; k++) {
      const m = new ArmMotor(temper);
      m.take(some(rand));
      for (let i = 0; i < 3 + rand() * 60; i++) m.step(DT);
      m.toRest(200);
      for (let i = 0; i < 12; i++) m.step(DT);
      expect(m.resting).toBe(true);
      for (let i = 0; i < 30; i++) m.step(DT);
      expect(m.pose).toEqual(ARM_REST);
      expect(m.behind).toBe(false);
    }
  });

  it('the fingers never press the picture on their inner side to nothing, and a small turn is what was asked', () => {
    for (const [name, p] of Object.entries(rig.hands) as Array<[Hand, (typeof rig.hands)['rest']]>) {
      if (p.knuckles === undefined) continue;
      const L = pieceLength(p);
      const rib = (t: number): number => ((t + p.out[0]) / (L + p.out[0] + p.out[1])) * 60;
      for (const fore of [0, SWAP * 0.6, SWAP, SWAP * 1.5, 1.6]) {
        for (let fingers = -0.9; fingers <= 0.9; fingers += 0.1) {
          const ribs = layHand(rig, name, { ...ARM_REST, fore, fingers }, 60);
          for (let i = Math.ceil(rib(p.knuckles)); i < 60; i++) {
            const [a, b] = [ribs[i] as Rib, ribs[i + 1] as Rib];
            for (const side of [-p.half[0], p.half[1]]) expect(dist(across(a, side), across(b, side)) / dist(a, b), `${name} fore ${fore} fingers ${fingers.toFixed(1)}`).toBeGreaterThan(0.35);
          }
        }
      }
      const at = (fingers: number): number => (layHand(rig, name, { ...ARM_REST, fore: 1.6, fingers }, 60)[60] as Rib).a;
      expect(at(0.1) - at(0)).toBeCloseTo((0.1 * (L + p.out[1] - p.knuckles)) / (L - p.knuckles), 6);
    }
  });

  it('the hands change where they are about as long as each other', () => {
    const reach = (name: Hand, fore: number): number => {
      const pose: ArmPose = { ...ARM_REST, fore };
      const ribs = layHand(rig, name, pose, N);
      return dist(ribs[N]!, elbow(rig, pose));
    };
    const [rest, open] = [reach('rest', -SWAP + 0.01), reach('open', -SWAP - 0.01)];
    expect(open / rest).toBeGreaterThan(0.85);
    expect(open / rest).toBeLessThan(1.25);
  });
});

it('his breath presses the leaves for as long as it lasts, then they swing back to rest without a jump', () => {
  let was = blown(0);
  expect(was).toBe(0);
  for (let ms = 4; ms <= 2900; ms += 4) {
    const now = blown(ms);
    expect(Math.abs(now - was), `${ms} ms`).toBeLessThan(0.1);
    was = now;
  }
  for (let ms = 300; ms < 820; ms += 20) expect(blown(ms)).toBeGreaterThan(0.85);
  expect(Math.abs(was)).toBeLessThan(0.02);
});

it("Dudek's whole hand looks out over the leaves beside him, however high they reach, and stays in the picture; on its way there they hide it", () => {
  const rig = rigOf('bill');
  const [W, H] = (JSON.parse(readFileSync('public/assets/characters/bill/arm/arm.json', 'utf8')) as { textures: [{ rig: { canvas: [number, number] } }] }).textures[0].rig.canvas;
  const end = (aim: ArmAim, hand: Hand): Rib => layHand(rig, hand, { ...ARM_REST, ...aim }, 12)[12]!;
  // The picture of a leaf has air above it.
  for (let leaves = 0.33; leaves <= 0.57; leaves += 0.02) {
    const top = H * (1 - leaves * 0.86);
    const { up, slip, tips } = billArm(leaves);
    const hand = end(up, 'open');
    expect(top - hand.y, `${leaves}`).toBeGreaterThan(0.11 * H);
    expect(hand.x + 62).toBeLessThan(W);
    const out = top - end(tips, 'open').y;
    expect(out, `${leaves}`).toBeGreaterThan(0.02 * H);
    expect(out, `${leaves}`).toBeLessThan(0.11 * H);
    expect(end(slip, 'rest').y).toBeGreaterThan(top);
  }
});

describe.each((Object.keys(REACTIONS) as CharacterId[]).filter((id) => id !== 'giganto'))('both arms of %s, for a cheer', (id) => {
  const N = 12;
  const { arm, other } = (JSON.parse(readFileSync(`public/assets/characters/${id}/arm/both.json`, 'utf8')) as { textures: [{ rig: { arm: ArmRig; other: ArmRig } }] }).textures[0].rig;

  it('at rest every piece lies where it was painted', () => {
    for (const rig of [arm, other]) {
      layUpper(rig, rig.upper, ARM_REST, N).forEach((r, i) => {
        for (const side of [-rig.upper.half[0], 0, rig.upper.half[1]]) expect(dist(across(r, side), across(inPicture(rig.upper, N)[i]!, side))).toBeLessThan(0.2);
      });
      expect(dist(elbow(rig, ARM_REST), { x: rig.hands.rest.from[0], y: rig.hands.rest.from[1] })).toBeLessThan(0.2);
    }
  });

  it('up to where a greeting raises it, the first arm goes as it does with one arm', () => {
    const one = rigOf(id);
    for (let up = 0; up < 1.05; up += 0.1) {
      const pose = { ...ARM_REST, up: -up };
      layUpper(arm, arm.upper, pose, N).forEach((r, i) => expect(dist(r, layUpper(one, one.upper, pose, N)[i]!)).toBeLessThan(0.2));
    }
  });

  it('on the way up over the head the arm never jumps and never shrinks', () => {
    for (const rig of [arm, other]) {
      let was = elbow(rig, ARM_REST);
      for (let up = 0; up < 2.3; up += 0.02) {
        const is = elbow(rig, { ...ARM_REST, up: rig === arm ? -up : up });
        expect(dist(is, was), `${up.toFixed(2)}`).toBeLessThan(12);
        was = is;
      }
    }
  });
});
