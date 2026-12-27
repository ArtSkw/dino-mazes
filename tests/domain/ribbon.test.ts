import { describe, expect, it } from 'vitest';
import type { Point } from '../../src/domain/types';
import { corners, RIBBON_OFF, thin } from '../../src/game/ribbon';

/** A child's line: right angles through the corridors, 5 px a step, never quite straight. */
function wobbly(n: number): Point[] {
  const out: Point[] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) {
    if (Math.floor(i / 40) % 2) y += 5;
    else x += 5;
    out.push({ x: x + 3 * Math.sin(i * 0.31) + 1.5 * Math.sin(i * 0.83), y: y + 3 * Math.cos(i * 0.27) + 1.5 * Math.cos(i * 0.71) });
  }
  return out;
}

const toSegment = (p: Point, a: Point, b: Point): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k);
};

describe('the line, drawn from few points', () => {
  const line = wobbly(400);
  const few = thin(line);

  it('lies where the real one does, and ends where it ends', () => {
    expect(few[0]).toEqual(line[0]);
    expect(few[few.length - 1]).toEqual(line[line.length - 1]);
    for (const p of line) expect(Math.min(...few.slice(1).map((b, i) => toSegment(p, few[i]!, b)))).toBeLessThanOrEqual(RIBBON_OFF * 1.01);
  });

  it('takes far fewer: a straight run is one stretch, a long wobbly way under 2500 corner points', () => {
    expect(thin(Array.from({ length: 200 }, (_, i) => ({ x: i * 4, y: 10 })))).toHaveLength(2);
    expect(few.length).toBeLessThan(line.length * 0.6);
    expect(corners(few, 7).length).toBeLessThan(2500);
  });

  it('does not move what is already drawn when the line grows', () => {
    for (const n of [120, 121, 250, 333]) {
      const before = thin(line.slice(0, n));
      expect(few.slice(0, before.length - 1)).toEqual(before.slice(0, -1));
    }
  });

  it('keeps the far end of a line that turns back, and takes one point or none', () => {
    expect(thin([{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 10, y: 0 }])).toHaveLength(3);
    expect(thin([{ x: 1, y: 2 }])).toEqual([{ x: 1, y: 2 }]);
    expect(thin([])).toEqual([]);
  });

  it('rounds the outside of a bend, whichever way it goes', () => {
    for (const way of [1, -1]) {
      const c = corners([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 * way }], 4);
      expect(c.length).toBeGreaterThan(0);
      for (const p of c) {
        expect(Math.hypot(p.x - 10, p.y)).toBeLessThan(4.01);
        expect(p.x).toBeGreaterThanOrEqual(10 - 1e-9);
        expect(p.y * way).toBeLessThanOrEqual(1e-9);
      }
    }
  });
});
