/**
 * What closes over the picture after his last step on the ways that do not end in water, and opens on
 * the live place: many painted pieces before one sheet. A line runs in and carries every piece to its
 * place, then out again. Leaves come in from all sides, their tips first, and draw back the same way.
 * Tall grass grows up from his foot, as the water does (giantWash.ts), and is parted from above, as by
 * two hands: each tuft leans over its own foot, sinks and slides aside, the lower ones last, so that no
 * foot is ever bare. Dust does not leave: it comes to rest as the ground of the live place.
 */
import type Phaser from 'phaser';
import { chance, smooth } from './giantStep';
import { CLOSES, clamp, parting, PARTS, REACH, rimAt, ringMesh, SPOKES, spread, type Shoreline, type Tide } from './giantWash';

export interface Cover {
  /** The picture behind the pieces, repeated: nothing shows between them. */
  sheet: string;
  pieces: readonly string[];
  /** Width of a piece, as a share of the picture's size (the root of width × height). */
  size: number;
  /** `up`: it stands and leans away; `in`: its tip points to the middle; `roll`: it turns as it goes. */
  turns: 'up' | 'in' | 'roll';
  /** The hour of a place that never changes it, 0xrrggbb; without it the light is what the live place has now. */
  tint?: number;
  /** It lies down as the ground inside this line of the live place. Without it, all goes out of the picture. */
  settles?: Shoreline;
}

interface Piece {
  image: Phaser.GameObjects.Image;
  /** Its place while all is covered, screen px. */
  x: number;
  y: number;
  /** So far behind the line it runs, in its own widths. */
  lag: number;
  /** Degrees. */
  tilt: number;
  big: number;
}

/** A colour, 0xrrggbb, with so much of its light. */
const shaded = (colour: number, lit: number): number => [16, 8, 0].reduce((all, at) => all | (Math.round(((colour >> at) & 255) * lit) << at), 0);

/** Pieces across one width of a piece: they overlap by half and more. */
const CLOSE = 1.9;
export class GiantCover {
  readonly parts: Array<Phaser.GameObjects.Mesh2D | Phaser.GameObjects.Image>;
  private readonly cover: Cover;
  private readonly sheet: Phaser.GameObjects.Mesh2D;
  private readonly pieces: Piece[] = [];
  /** Width of a piece, screen px. */
  private readonly size: number;

  /** `key`: the texture of a picture; `hour`: the light the live place is in. */
  constructor(scene: Phaser.Scene, key: (name: string) => string, cover: Cover, W: number, H: number, hour: number) {
    this.cover = cover;
    this.sheet = ringMesh(scene, key(cover.sheet));
    const light = cover.tint ?? hour;
    this.size = cover.size * Math.sqrt(W * H);
    const step = this.size / CLOSE;
    const [cols, rows] = [Math.ceil(W / step) + 1, Math.ceil(H / step) + 1];
    const places: Array<Omit<Piece, 'image'> & { name: string; flip: boolean; order: number }> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const x = W / 2 + (c - (cols - 1) / 2 + (r % 2 ? 0.25 : -0.25) + 0.4 * (chance(i) - 0.5)) * step;
        const y = H / 2 + (r - (rows - 1) / 2 + 0.4 * (chance(i + 300) - 0.5)) * step;
        const middle = (Math.atan2(H / 2 - y, W / 2 - x) * 180) / Math.PI + 90;
        const tilt = (cover.turns === 'in' ? middle : 0) + (cover.turns === 'in' ? 58 : 22) * (chance(i + 600) - 0.5);
        // The nearest are drawn last: the lowest grass, the outermost leaves.
        const order = cover.turns === 'up' ? y : cover.turns === 'in' ? Math.hypot(x - W / 2, y - H / 2) : chance(i + 700);
        places.push({ x, y, lag: 0.55 * chance(i + 100), tilt, big: 0.86 + 0.34 * chance(i + 200), name: cover.pieces[Math.floor(chance(i + 400) * cover.pieces.length)]!, flip: chance(i + 800) > 0.5, order });
      }
    }
    places.sort((a, b) => a.order - b.order);
    for (const [n, { name, flip, x, y, lag, tilt, big }] of places.entries()) {
      // Leaves lie deep: the further back, the more in shade.
      const lit = cover.turns === 'in' ? Math.min(1, 0.52 + 0.4 * (n / places.length) + 0.16 * chance(n + 900)) : 1;
      this.pieces.push({ x, y, lag, tilt, big, image: scene.add.image(0, 0, key(name)).setFlipX(flip).setTint(shaded(light, lit)) });
    }
    (this.sheet as unknown as { tint: number }).tint = light;
    this.parts = [this.sheet, ...this.pieces.map((q) => q.image)];
    for (const m of this.parts) m.setVisible(false);
  }

  /** As `GiantWash.draw`. */
  draw(at: number, { swell: from, covered: full, end: gone }: Tide, x: number, y: number, k: number, W: number, H: number): void {
    const on = at > from && at < gone;
    for (const m of this.parts) m.setVisible(on);
    if (!on) return;
    const { size } = this;
    const { settles, turns } = this.cover;
    const comes = at < full;
    const rests = !comes && !!settles;
    const u = comes ? clamp((at - from) / (full - from)) : clamp((at - full) / (gone - full));
    // Leaves come as they go, their tips first: he walks in among them.
    const [cx, cy] = comes && turns !== 'in' ? [CLOSES[0] * W, CLOSES[1] * H] : [W / 2, H / 2];
    const reach = Math.hypot(W, H) * REACH;
    /** From the middle to the edge of the screen. */
    const border = (a: number): number => Math.min(W / 2 / Math.max(1e-6, Math.abs(Math.cos(a))), H / 2 / Math.max(1e-6, Math.abs(Math.sin(a))));
    const live = settles ? Math.max(W, H * settles.shape) : 0;
    const parts = !comes && turns === 'up';
    const half = (h: number): number => parting(h, u, W, H, size);
    // How far out the line is: it comes to a point, and goes from there out of the picture; dust draws in to its shore.
    const edge = (a: number): number => {
      if (comes && turns === 'in') return (border(a) + 1.1 * size) * (1 - u ** 1.2);
      if (comes) return reach * (1 - u ** 1.35);
      if (settles) return border(a) + size + (rimAt(settles, ((a / (2 * Math.PI)) % 1 + 1) % 1, 1) * live - border(a) - size) * smooth(u / 0.8);
      return (border(a) + 1.1 * size) * (0.25 * u + 0.75 * smooth(u));
    };
    const s = this.sheet.setPosition(x, y).setScale(k).vertices;
    for (let i = 0; i <= SPOKES; i++) {
      const a = (i / SPOKES) * 2 * Math.PI;
      if (parts) {
        // The same parting behind the tufts, its edge under their thickest part, seen from a point above the picture.
        const opens = u > 0 ? half(-size) + 0.36 * size : 0;
        const down = Math.abs(Math.cos(a)) + PARTS * Math.sin(a);
        spread(s, i, a, cx, -size, down > 0 ? Math.min(reach * 1.6, opens / down) : reach * 1.6, reach * 3, Math.max(W, H), 0);
        continue;
      }
      const e = edge(a);
      // Dust has no rim: its sheet thins out where it is.
      spread(s, i, a, cx, cy, rests ? 0 : e + Math.min(0.8 * size, 3 * e), reach * 1.6, Math.max(W, H), 0);
    }
    this.sheet.setAlpha(rests ? 1 - smooth(u / 0.55) : 1);
    for (const { image, x: hx, y: hy, lag, tilt, big } of this.pieces) {
      const w = size * big * k;
      const sway = 2 * Math.sin(at / 160 + 9 * lag);
      if (parts) {
        const side = Math.sign(hx - cx) || 1;
        const aside = Math.max(0, half(hy) + 0.3 * lag * size - Math.abs(hx - cx));
        const goes = smooth(aside / size);
        const lean = tilt + side * 34 * goes;
        // It leans over its foot, and the foot sinks behind the row before it.
        const [r0, r1] = [(tilt * Math.PI) / 180, (lean * Math.PI) / 180];
        const h = (w * image.height) / image.width;
        image.setPosition(x + (hx + side * aside) * k + (h / 2) * (Math.sin(r1) - Math.sin(r0)), y + (hy + 0.3 * size * goes) * k + (h / 2) * (Math.cos(r0) - Math.cos(r1)))
          .setAngle(lean + sway)
          .setDisplaySize(w, h)
          .setAlpha(1);
        continue;
      }
      const [dx, dy] = [hx - cx, hy - cy];
      const d = Math.hypot(dx, dy);
      const e = edge(Math.atan2(dy, dx));
      const behind = lag * Math.min(size, 2 * e);
      const to = rests ? Math.min(d, Math.max(0, e - behind)) : Math.max(d, e + behind);
      const gone01 = Math.abs(to - d) / size;
      const f = d > 0 ? to / d : 1;
      const away = dx / Math.max(1, d);
      const angle = turns === 'up' ? tilt + away * 38 * Math.min(1, gone01) : turns === 'in' ? tilt + 26 * (lag - 0.27) * Math.min(1.5, gone01) : tilt + 50 * (lag - 0.27) * gone01 + (at - full) / 45;
      image.setPosition(x + (cx + dx * f) * k, y + (cy + dy * f) * k)
        .setAngle(angle + sway)
        .setDisplaySize(w, ((w * image.height) / image.width) * (rests ? 1 - 0.5 * smooth(u) : 1))
        .setAlpha(rests ? 1 - smooth((u - 0.1 - 0.7 * lag) / 0.5) : 1);
    }
  }
}
