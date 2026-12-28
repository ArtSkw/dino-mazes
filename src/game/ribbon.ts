/**
 * The child's line as few points and triangles: it is drawn anew every frame, three strokes of it, and a long
 * way through a big maze has hundreds of points. (A full circle at every bend made it the dearest thing on screen.)
 */
import type { Point } from '../domain/types';

/** How far the drawn line may lie from the real one (screen px): too little to see. */
export const RIBBON_OFF = 0.3;
/** One step of a round outer corner (rad). */
const ROUND = 0.5;
/** A bend this slight leaves no gap to fill (rad). */
const SLIGHT = 0.06;

/**
 * The points a line needs to look the same: straight runs become one stretch. Goes from the start, so what is
 * already drawn never moves when the line grows (only its last stretch is open).
 */
export function thin(pts: readonly Point[], off = RIBBON_OFF): Point[] {
  const first = pts[0];
  if (!first) return [];
  const out = [first];
  let from = 0;
  while (from < pts.length - 1) {
    const a = pts[from] as Point;
    let to = from + 1;
    // The directions from `a` that pass every point so far within `off`.
    let mid = 0;
    let lo = -Infinity;
    let hi = Infinity;
    let far = 0;
    for (let i = from + 1; i < pts.length; i++) {
      const p = pts[i] as Point;
      const d = Math.hypot(p.x - a.x, p.y - a.y);
      // It turns back: the far end has to stay.
      if (d < far) break;
      far = d;
      if (d > off) {
        const angle = Math.atan2(p.y - a.y, p.x - a.x);
        if (lo === -Infinity) mid = angle;
        const rel = Math.atan2(Math.sin(angle - mid), Math.cos(angle - mid));
        if (rel < lo || rel > hi) break;
        const room = Math.asin(off / d);
        lo = Math.max(lo, rel - room);
        hi = Math.min(hi, rel + room);
      }
      to = i;
    }
    out.push(pts[to] as Point);
    from = to;
  }
  return out;
}

/** Triangles (three points each) that round the outer side of every bend of a line `r` px to each side. */
export function corners(pts: readonly Point[], r: number): Point[] {
  const out: Point[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1] as Point, pts[i] as Point, pts[i + 1] as Point];
    const from = Math.atan2(b.y - a.y, b.x - a.x);
    const next = Math.atan2(c.y - b.y, c.x - b.x);
    const turn = Math.atan2(Math.sin(next - from), Math.cos(next - from));
    if (Math.abs(turn) < SLIGHT) continue;
    // The outer side: to the left of a right turn.
    const side = from - (Math.sign(turn) * Math.PI) / 2;
    const n = Math.ceil(Math.abs(turn) / ROUND);
    const at = (k: number): Point => ({ x: b.x + Math.cos(side + (turn * k) / n) * r, y: b.y + Math.sin(side + (turn * k) / n) * r });
    for (let k = 0; k < n; k++) out.push(b, at(k), at(k + 1));
  }
  return out;
}
