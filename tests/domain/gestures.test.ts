/**
 * When a gesture may come (src/game/gestures.ts Planner), over a simulated ten minutes on the welcome screen
 * with a seeded random. How one plays and is dropped: puppet.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { GESTURES, Planner, REPERTOIRE, WAIT, type Rule } from '../../src/game/gestures';

const seeded = (seed: number): (() => number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const TEN_MINUTES = 600_000;
const FRAME = 1000 / 60;
/** A repertoire for a longer visit than the pilot's three. */
const MANY: Rule[] = [{ id: 'once', once: true, from: 12_000 }, ...['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id }))];

interface Played {
  id: string;
  start: number;
  end: number;
}

/** One visit: gestures of 1-4.5 s, everybody always ready, the child touching the screen at `touches`. */
function visit(rules: readonly Rule[], seed: number, rate = 1, touches: number[] = [], length = TEN_MINUTES): Played[] {
  const rand = seeded(seed);
  const planner = new Planner(rules, rand, rate, 0);
  const out: Played[] = [];
  const left = [...touches];
  let on: Played | null = null;
  for (let now = 0; now < length; now += FRAME) {
    if (left.length && now >= left[0]!) {
      left.shift();
      if (on) on.end = now;
      on = null;
      planner.touch(now);
    }
    if (on && now < on.end) {
      planner.hold(now);
      continue;
    }
    on = null;
    if (!planner.due(now)) continue;
    const next = planner.next(now);
    if (next) out.push((on = { id: next.id, start: now, end: now + 1000 + rand() * 3500 }));
  }
  return out;
}

const SEEDS = Array.from({ length: 40 }, (_, i) => i * 7919 + 1);
const gaps = (p: Played[]): number[] => p.slice(1).map((g, i) => g.start - p[i]!.end);

describe('when a gesture comes: ten minutes on the welcome screen', () => {
  it('one at a time, the first after 6 s, 10-16 s apart, 30-45 s apart once four have passed without a touch', () => {
    for (const seed of SEEDS) {
      const p = visit(MANY, seed);
      expect(p[0]!.start).toBeGreaterThanOrEqual(WAIT.first);
      expect(p[0]!.start).toBeLessThan(WAIT.first + 2 * FRAME);
      gaps(p).forEach((gap, i) => {
        const [lo, hi] = i + 1 < WAIT.tired ? [10_000, 16_000] : [30_000, 45_000];
        expect(gap).toBeGreaterThanOrEqual(lo - FRAME);
        // The hold on repeats may make it longer, never shorter.
        if (i + 1 < WAIT.tired) expect(gap).toBeLessThanOrEqual(hi + 2 * FRAME);
      });
      const shown = p.reduce((a, g) => a + g.end - g.start, 0);
      expect(shown / TEN_MINUTES).toBeLessThan(0.2);
    }
  });

  it('never the same twice in a row, the same one at most every 90 s, the ones for once only once, "ready" not before 12 s', () => {
    for (const seed of SEEDS) {
      const p = visit(MANY, seed, 2, [50_000, 90_000, 91_000, 200_000, 340_000]);
      const last = new Map<string, number>();
      p.forEach((g, i) => {
        if (i) expect(g.id).not.toBe(p[i - 1]!.id);
        expect(g.start - (last.get(g.id) ?? -Infinity)).toBeGreaterThanOrEqual(WAIT.again / 2);
        last.set(g.id, g.start);
      });
      const once = p.filter((g) => g.id === 'once');
      expect(once.length).toBe(1);
      expect(once[0]!.start).toBeGreaterThanOrEqual(12_000 / 2);
    }
  });

  it('plays all of them before one returns', () => {
    for (const seed of SEEDS) {
      const ids = visit(MANY.slice(1), seed).map((g) => g.id);
      for (let i = 0; i + 6 <= ids.length; i += 6) expect(new Set(ids.slice(i, i + 6)).size).toBe(6);
    }
  });

  it('a touch starts the wait from zero, and the short waits again', () => {
    for (const seed of SEEDS) {
      const touch = 200_000;
      const p = visit(MANY, seed, 1, [touch]);
      const after = p.filter((g) => g.start > touch);
      expect(after[0]!.start - touch).toBeGreaterThanOrEqual(10_000);
      expect(after[0]!.start - touch).toBeLessThanOrEqual(16_000 + 2 * FRAME);
      expect(after[1]!.start - after[0]!.end).toBeLessThanOrEqual(16_000 + 2 * FRAME);
    }
  });

  it('the rate stretches or shortens the waits', () => {
    expect(visit(MANY, 3, 0.5)[0]!.start).toBeGreaterThanOrEqual(12_000);
    expect(visit(MANY, 3, 2)[0]!.start).toBeLessThan(3000 + 2 * FRAME);
    expect(visit(MANY, 3, 2).length).toBeGreaterThan(visit(MANY, 3, 0.5).length * 2);
  });

  it('is not due when nothing may come: the other friends go on looking around', () => {
    const planner = new Planner([{ id: 'once', once: true }], seeded(5), 1, 0);
    expect(planner.due(WAIT.first)).toBe(true);
    planner.next(WAIT.first);
    for (let now = WAIT.first; now < TEN_MINUTES; now += 1000) expect(planner.due(now)).toBe(false);
  });

  it("Czupur's own repertoire keeps the same rules: two of the three come once a visit, the scratch may return", () => {
    const rules = GESTURES.rocky;
    for (const seed of SEEDS) {
      const p = visit(rules, seed);
      for (const r of rules) {
        const of = p.filter((g) => g.id === r.id);
        expect(of.length).toBeGreaterThan(0);
        if (r.once) expect(of.length).toBe(1);
        of.slice(1).forEach((g, i) => expect(g.start - of[i]!.start).toBeGreaterThanOrEqual(WAIT.again));
      }
      p.slice(1).forEach((g, i) => expect(g.id).not.toBe(p[i]!.id));
    }
  });
});

describe('five friends, one act at a time: ten minutes on the welcome screen', () => {
  const by = (id: string): string => REPERTOIRE.find((g) => g.id === id)!.by!;

  it('never the same friend twice in a row, Giganto once in six at most and never among the first three', () => {
    for (const seed of SEEDS)
      for (const rate of [1, 2]) {
        const who = visit(REPERTOIRE, seed, rate, [70_000, 180_000, 181_000, 400_000]).map((g) => by(g.id));
        expect(who.length).toBeGreaterThan(12);
        who.slice(1).forEach((w, i) => expect(w).not.toBe(who[i]));
        expect(who.slice(0, 3)).not.toContain('giganto');
        for (let i = 0; i + 6 <= who.length; i++) expect(who.slice(i, i + 6).filter((w) => w === 'giganto').length).toBeLessThanOrEqual(1);
      }
  });

  it('everybody has a part in the first two minutes a child plays with the screen, in no fixed order', () => {
    const orders = new Set<string>();
    for (const seed of SEEDS) {
      const p = visit(REPERTOIRE, seed, 1, [40_000, 80_000], 120_000).map((g) => by(g.id));
      expect(new Set(p.filter((w) => w !== 'giganto')).size).toBe(4);
      orders.add(p.slice(0, 4).join());
    }
    expect(orders.size).toBeGreaterThan(8);
  });

  it('the pilot rules hold for all of them: the waits, a fifth of the time at most, 90 s before one returns, once is once', () => {
    for (const seed of SEEDS) {
      const p = visit(REPERTOIRE, seed);
      gaps(p).forEach((gap, i) => expect(gap).toBeGreaterThanOrEqual((i + 1 < WAIT.tired ? 10_000 : 30_000) - FRAME));
      expect(p.reduce((a, g) => a + g.end - g.start, 0) / TEN_MINUTES).toBeLessThan(0.2);
      const last = new Map<string, number>();
      for (const g of p) {
        expect(g.start - (last.get(g.id) ?? -Infinity)).toBeGreaterThanOrEqual(WAIT.again);
        last.set(g.id, g.start);
      }
      for (const g of REPERTOIRE.filter((r) => r.once)) expect(p.filter((x) => x.id === g.id).length).toBeLessThanOrEqual(1);
    }
  });
});
