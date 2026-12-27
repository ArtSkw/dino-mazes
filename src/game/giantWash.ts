/**
 * The water his step pushes away: it runs up over the picture and back, and where it stops is the
 * shoreline of the live place's own painting. One sheet and one line of foam, both rings about a
 * point: closing about the first, the ring's hole is the dry rest of the film; opening about the
 * second, it is the new place.
 */
import type Phaser from 'phaser';

export const SPOKES = 96;
/** Spokes one length of the foam picture spans, on the great ring that comes and on the smaller one that opens; the next length is its mirror, so it never breaks. */
const FOAM = [8, 16] as const;
/** Lengths of the water's picture across the longer side of the screen. */
const WATER = 1.5;

/** A pool that opens is round; only as it grows does it take the shore's own line. `share`: how far round, 0 to 1, `open`: 0 a point, 1 the shore. */
export function rimAt({ shore, shape }: Shoreline, share: number, open: number): number {
  const at = share * shore.length;
  const i = Math.floor(at + 1e-9);
  const [p, q] = [shore[i % shore.length]!, shore[(i + 1) % shore.length]!];
  const a = share * 2 * Math.PI;
  const round = 0.42 / Math.hypot(Math.cos(a), shape * Math.sin(a));
  const much = clamp((open - 0.25) / 0.65);
  return open * (round + (p + (q - p) * Math.max(0, at - i) - round) * much * much * (3 - 2 * much));
}

/** Parted grass is open so much wider for every px further up, on either side: enough for each row to hide the feet of the one behind it. */
export const PARTS = 1.15;

/** Half the width of the parting in tufts `size` wide, at the height `h` of a `W` × `H` screen, `u` 0 to 1: it starts at the upper edge and ends below the lower one. */
export const parting = (h: number, u: number, W: number, H: number, size: number): number =>
  (W / 2 + 0.8 * size + PARTS * (H + 0.6 * size)) * (0.55 * u + 0.45 * u * u) - PARTS * h;

export const clamp = (u: number): number => Math.min(1, Math.max(0, u));

/** ms: it comes, all is water, it is back. */
export interface Tide {
  swell: number;
  covered: number;
  end: number;
}

/** The live place's picture: from its middle to its shoreline, clockwise from the right, as shares of its width; and its shape (width / height). */
export interface Shoreline {
  shore: readonly number[];
  shape: number;
}

/** The last dry spot, as shares of the screen: the water comes from below, where his foot is. */
export const CLOSES = [0.36, -0.12] as const;
/** The line starts so far from it, of the screen's diagonal. */
export const REACH = 1.15;

/** A flat ring of `SPOKES` fields, its picture repeated. */
export function ringMesh(scene: Phaser.Scene, key: string): Phaser.GameObjects.Mesh2D {
  const v = new Array<number>((SPOKES + 1) * 8).fill(0);
  const tri = Array.from({ length: SPOKES }, (_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 0, 2 * i + 1, 2 * i + 2, 2 * i + 3, 0]).flat();
  const mesh = scene.add.mesh2d(0, 0, key, v, tri);
  mesh.indicesOrdered = tri;
  mesh.useOrderedIndices = true;
  return mesh;
}

/** One spoke of such a ring from `near` to `far` of its middle; `long`: the longer side of the screen, `drift`: how far its picture has run, 1 to -1. */
export function spread(v: number[], i: number, a: number, cx: number, cy: number, near: number, far: number, long: number, drift: number): void {
  for (const [j, d] of [[i * 8, near], [i * 8 + 4, far]] as const) {
    v[j] = cx + Math.cos(a) * d;
    v[j + 1] = cy + Math.sin(a) * d;
    v[j + 2] = (v[j]! / long) * WATER + 0.05 * drift;
    v[j + 3] = (-v[j + 1]! / long) * WATER - 0.12 * drift;
  }
}

export class GiantWash {
  readonly parts: Phaser.GameObjects.Mesh2D[];
  private readonly to: Shoreline;
  private readonly sheet: Phaser.GameObjects.Mesh2D;
  private readonly foam: Phaser.GameObjects.Mesh2D;

  constructor(scene: Phaser.Scene, water: string, foam: string, to: Shoreline) {
    this.to = to;
    this.sheet = ringMesh(scene, water);
    this.foam = ringMesh(scene, foam);
    this.parts = [this.sheet, this.foam];
  }

  /** `x`, `y`: the picture's top left corner in the world, `k` world px per screen px, `W` × `H` the screen. */
  draw(at: number, { swell: from, covered: full, end: gone }: Tide, x: number, y: number, k: number, W: number, H: number): void {
    const on = at > from && at < gone;
    for (const m of this.parts) m.setVisible(on).setPosition(x, y).setScale(k);
    if (!on) return;
    const comes = at < full;
    const [cx, cy] = comes ? [CLOSES[0] * W, CLOSES[1] * H] : [W / 2, H / 2];
    const reach = Math.hypot(W, H) * REACH;
    // It rushes up, stands for a breath, and drains more and more slowly.
    const u = comes ? clamp((at - from) / (full - from)) : clamp((at - full) / (gone - full));
    const open = comes ? 1 - u ** 1.35 : 1 - (1 - u) ** 2.4;
    const live = Math.max(W, H * this.to.shape);
    const s = this.sheet.vertices;
    const f = this.foam.vertices;
    const foam = 0.1 * Math.max(W, H) * (comes ? 1 : 1 - 0.45 * u);
    const long = Math.max(W, H);
    const drift = 1 - (2 * (at - from)) / (gone - from);
    for (let i = 0; i <= SPOKES; i++) {
      const a = (i / SPOKES) * 2 * Math.PI;
      const lap = (comes ? 1 : 1 - u) * (0.05 * Math.sin(3 * a + at / 260) + 0.03 * Math.sin(7 * a - at / 170) + 0.015 * Math.sin(13 * a + at / 110));
      const r = Math.max(0, (comes ? reach * open : rimAt(this.to, i / SPOKES, open) * live) * (1 + lap));
      const o = i * 8;
      // A small pool has a thin rim, or its foam would stand on end.
      const wide = Math.min(foam, 0.06 * foam + 0.55 * r);
      const put = (v: number[], j: number, d: number): void => {
        v[j] = cx + Math.cos(a) * d;
        v[j + 1] = cy + Math.sin(a) * d;
      };
      // The light in it drifts the way it runs.
      spread(s, i, a, cx, cy, r + 0.3 * wide, reach * 1.6, long, drift);
      put(f, o, Math.max(0, r - 0.12 * wide));
      put(f, o + 4, r + wide);
      const m = (i / FOAM[comes ? 0 : 1]) % 2;
      f[o + 2] = f[o + 6] = m > 1 ? 2 - m : m;
      f[o + 3] = 1;
      f[o + 7] = 0;
    }
    this.sheet.setAlpha(comes ? 1 : 1 - clamp((u - 0.55) / 0.4));
    this.foam.setAlpha(comes ? 1 : 1 - clamp((u - 0.75) / 0.25));
  }
}
