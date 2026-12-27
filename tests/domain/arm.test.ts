/** The arm that is a piece of its own (src/game/arm.ts): at rest it is the painted plate, and it moves without a break. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CharacterId } from '../../src/domain/types';
import { across, ARM_REST, ArmMotor, elbow, handOn, heaved, inPicture, layHand, layLimb, layUpper, SWAP, type ArmAim, type ArmPose, type ArmRig, type Hand, type LimbRig, type Rib } from '../../src/game/arm';
import { ARM_TEMPERS, blown } from '../../src/game/greetings';

const rigOf = (id: string): ArmRig => (JSON.parse(readFileSync(`public/assets/characters/${id}/arm/arm.json`, 'utf8')) as { textures: [{ rig: { arm: ArmRig } }] }).textures[0].rig.arm;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
const seeded = (seed: number): (() => number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const DT = 1 / 60;

describe.each(['rocky'] as CharacterId[])('the arm of %s', (id) => {
  const rig = rigOf(id);
  const temper = ARM_TEMPERS[id]!;
  const N = 12;
  const some = (rand: () => number): ArmAim => ({ up: rand() * 1.75, upper: 0.6 + rand() * 0.55, fore: -rand() * 1.6, lower: 0.9 + rand() * 0.7, hand: rand() - 0.5, shape: rand() < 0.5 ? 'open' : 'scratch', behind: rand() < 0.5 });

  it('at rest every piece lies where it was painted', () => {
    for (const [piece, ribs] of [[rig.upper, layUpper(rig, rig.upper, ARM_REST, N)], [rig.core, layUpper(rig, rig.core, ARM_REST, N)]] as const) {
      ribs.forEach((r, i) => {
        for (const side of [-piece.half[0], 0, piece.half[1]]) expect(dist(across(r, side), inPicture(piece, i / N, side))).toBeLessThan(0.2);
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

describe('the forearm of giganto, cut from his plate', () => {
  const { rig: whole } = (JSON.parse(readFileSync('public/assets/characters/giganto/arm/arm.json', 'utf8')) as { textures: [{ rig: { canvas: [number, number]; limb: LimbRig } }] }).textures[0];
  const rig = whole.limb;
  const temper = ARM_TEMPERS.giganto!;

  it('at rest lies where it was painted', () => {
    layLimb(rig, ARM_REST).forEach((p, i) => {
      const r = rig.ribs[i >> 1]!;
      expect(dist(p, i % 2 ? { x: r[2], y: r[3] } : { x: r[0], y: r[1] })).toBeLessThan(1e-6);
    });
  });

  it('the whole elbow rises with the shoulder, and nothing at the lower edge of the picture does', () => {
    const [ex, ey] = rig.elbow;
    const lift = ey - heaved(rig, 1, ex, ey).y;
    expect(lift).toBeGreaterThan(20);
    for (let a = 0; a < 360; a += 15) {
      const x = ex + 49 * Math.cos((a * Math.PI) / 180);
      const y = ey + 49 * Math.sin((a * Math.PI) / 180);
      expect(Math.abs(y - heaved(rig, 1, x, y).y - lift), `${a} degrees`).toBeLessThan(1.5);
    }
    for (let x = 0; x <= whole.canvas[0]; x += 20) expect(heaved(rig, 1, x, whole.canvas[1])).toEqual({ x, y: whole.canvas[1] });
  });

  it('turns without a break and comes home in the time it is given', () => {
    const rand = seeded(4);
    const fine = 16;
    const m = new ArmMotor(temper);
    let before = layLimb(rig, m.pose);
    for (let i = 0; i < 60 * 40 * fine; i++) {
      if (rand() < 0.03 / fine) m.take(rand() < 0.3 ? null : { up: rand(), fore: -rand() * 0.8, hand: -rand() * 1.8, fingers: rand() * 0.6 - 0.3 });
      if (rand() < 0.01 / fine) m.toRest(200);
      m.step(DT / fine);
      const now = layLimb(rig, m.pose);
      now.forEach((p, k) => expect(dist(p, before[k]!), `step ${i}`).toBeLessThan(12));
      before = now;
    }
    m.take({ up: 1, fore: -0.4, hand: -1.7 });
    for (let i = 0; i < 90; i++) m.step(DT);
    expect(m.high).toBe(true);
    m.toRest(200);
    for (let i = 0; i < 12; i++) m.step(DT);
    expect(m.resting).toBe(true);
  });

  it('the shoulder goes first, then the forearm, then the paw', () => {
    const m = new ArmMotor(temper);
    m.take({ up: 1, fore: -1, hand: -1 });
    const half: Partial<Record<'up' | 'fore' | 'hand', number>> = {};
    for (let i = 0; i < 180; i++) {
      m.step(DT);
      for (const k of ['up', 'fore', 'hand'] as const) if (Math.abs(m.pose[k]) > 0.5) half[k] ??= i;
    }
    expect(half.up!).toBeLessThanOrEqual(half.fore!);
    expect(half.fore!).toBeLessThan(half.hand!);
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
