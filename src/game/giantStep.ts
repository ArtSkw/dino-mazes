/**
 * What his last step does to the ground of the next place: an inch of water is pressed out, tall
 * grass gives up its seeds, sand puffs and pebbles jump, ferns lose a few leaves. A function of the
 * ms since that foot is down.
 */
import Phaser from 'phaser';
import { clamp } from './giantWash';

export type Into = 'water' | 'grass' | 'stones' | 'ferns';

/** The same numbers in every film. */
export const chance = (i: number): number => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
export const smooth = (u: number): number => clamp(u) ** 2 * (3 - 2 * clamp(u));

/** What flies: how many, how fast up (px of his painting per s) and how much more at most, sideways, how fast it falls, its size. */
const FLIES = {
  grass: { count: 22, up: 420, more: 520, wide: 900, falls: 620, size: 9 },
  stones: { count: 12, up: 300, more: 380, wide: 760, falls: 1700, size: 9 },
  ferns: { count: 13, up: 360, more: 460, wide: 860, falls: 760, size: 17 },
} as const;

export class GiantStep {
  readonly parts: Array<Phaser.GameObjects.Image | Phaser.GameObjects.Graphics>;
  private readonly into: Into;
  private readonly crown: Phaser.GameObjects.Image | null;
  private readonly rings: Phaser.GameObjects.Image[];
  private readonly puffs: Phaser.GameObjects.Image[];
  private readonly bits: Phaser.GameObjects.Graphics;

  /** `key`: the texture of a picture. Rings lie under him, so they are made before him: `under`. */
  constructor(scene: Phaser.Scene, key: (name: string) => string, into: Into, under: Phaser.GameObjects.Image[]) {
    this.into = into;
    this.rings = under;
    this.crown = into === 'water' ? scene.add.image(0, 0, key('splash')).setOrigin(0.5, 0.86) : null;
    this.puffs = into === 'stones' ? Array.from({ length: 7 }, (_, n) => scene.add.image(0, 0, key(`puff-${(n % 3) + 1}`)).setOrigin(0.5, 0.8)) : [];
    this.bits = scene.add.graphics();
    this.parts = [...this.rings, ...(this.crown ? [this.crown] : []), ...this.puffs, this.bits];
  }

  /** `pad`: where that foot stands. */
  draw(since: number, pad: { x: number; y: number }): void {
    this.bits.clear();
    for (const o of this.parts) if (o !== this.bits) o.setVisible(since >= 0);
    if (since < 0) return;
    const mid = pad.x + 96;
    if (this.into === 'water') this.water(since, mid, pad.y);
    else this.fly(FLIES[this.into], since, mid, pad.y);
    for (const [n, q] of this.puffs.entries()) {
      // Low and wide: out along the ground on both sides, thinner and thinner.
      const side = n - (this.puffs.length - 1) / 2;
      const u = clamp((since - 24 * Math.abs(side)) / 900);
      const out = 1 - (1 - u) ** 3;
      const w = (90 + 60 * chance(n + 5)) * (0.5 + 1.5 * out);
      q.setPosition(mid + side * (34 + 92 * out), pad.y + 22 - 26 * out * chance(n + 9)).setDisplaySize(w, (w * q.height) / q.width).setFlipX(n % 2 > 0).setAlpha(u <= 0 ? 0 : 0.95 * (1 - smooth((u - 0.35) / 0.65)));
    }
  }

  /** An inch of water under tons of him: it is pressed out in a low crown, a few drops fly, rings run away. */
  private water(since: number, mid: number, ground: number): void {
    // Up in 130 ms, then it sinks back and only a lip of foam stays round the claws.
    const up = since < 130 ? Math.sin((since / 130) * (Math.PI / 2)) : 0.34 + 0.66 * (1 - smooth((since - 130) / 420));
    const out = 1 - (1 - clamp(since / 520)) ** 3;
    this.crown?.setPosition(mid, ground + 16).setDisplaySize(330 + 130 * out, 190 * up).setAlpha(0.96 - 0.4 * smooth((since - 260) / 600));
    for (const [n, r] of this.rings.entries()) {
      const u = (since - n * 170) / 1150;
      const wide = 260 + 1500 * (1 - (1 - clamp(u)) ** 1.8);
      const a = u <= 0 || u >= 1 ? 0 : 0.75 * (1 - u) ** 1.4;
      // They run out into the lagoon and die on the sand (the corners: far left, far right, near left, near right).
      r.setPosition(mid, ground + 10).setDisplaySize(wide, wide * 0.17).setAlpha(0.3 * a, a, 0, 0.8 * a);
    }
    for (let i = 0; i < 11; i++) {
      const [a, b] = [chance(i + 11), chance(i + 31)];
      const s = since / 1000 - 0.03 * b;
      const y = ground - 10 - (330 + 330 * b) * s + 1500 * s * s;
      if (s <= 0 || y > ground + 14) continue;
      const x = mid - 150 + 300 * a + (a - 0.5) * 560 * s;
      const r = 3.2 + 5 * chance(i + 51);
      this.bits.fillStyle(0x8fe0e6, 0.75).fillCircle(x, y, r).fillStyle(0xffffff, 0.95).fillCircle(x - 0.3 * r, y - 0.32 * r, 0.42 * r);
    }
  }

  private fly({ count, up, more, wide, falls, size }: (typeof FLIES)[keyof typeof FLIES], since: number, mid: number, ground: number): void {
    for (let i = 0; i < count; i++) {
      const [a, b, c] = [chance(i + 11), chance(i + 31), chance(i + 51)];
      const s = since / 1000 - 0.05 * b;
      const y = ground - 12 - (up + more * b) * s + (falls / 2) * s * s * 2;
      if (s <= 0 || y > ground + 24) continue;
      const x = mid - 130 + 260 * a + (a - 0.5) * wide * s;
      this.bit(x, y, size * (0.6 + 0.7 * c), 7 * a + (6 + 7 * c) * s * (a > 0.5 ? 1 : -1), c);
    }
  }

  /** One seed, pebble or leaf, `r` long, turned by `t` rad. */
  private bit(x: number, y: number, r: number, t: number, c: number): void {
    const g = this.bits;
    const [cos, sin] = [Math.cos(t), Math.sin(t)];
    const at = (px: number, py: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(x + r * (px * cos - py * sin), y + r * (px * sin + py * cos));
    const lens = (w: number): Phaser.Math.Vector2[] => [at(-1, 0), at(-0.45, -w), at(0.35, -0.8 * w), at(1, 0), at(0.35, 0.8 * w), at(-0.45, w)];
    if (this.into === 'grass') {
      // Gold grains, and between them fluff.
      if (c > 0.7) {
        g.lineStyle(0.07 * r, 0xfffaf0, 0.85);
        for (const [px, py] of [[1, 0], [0.8, 0.6], [0.3, 0.95], [-0.3, 0.95], [0.8, -0.6], [0.3, -0.95], [-0.3, -0.95]] as const) g.lineBetween(x, y, at(px, py).x, at(px, py).y);
        g.lineStyle(0.1 * r, 0xb08a4a, 1).lineBetween(x, y, at(-1.3, 0).x, at(-1.3, 0).y);
      } else g.fillStyle(0xb9781f, 1).fillPoints(lens(0.42), true).fillStyle(c > 0.35 ? 0xf6c95a : 0xffe39a, 1).fillPoints(lens(0.3), true);
    } else if (this.into === 'stones') {
      g.fillStyle(0x7c3218, 1).fillPoints([at(-1, 0.2), at(-0.6, -0.7), at(0.4, -0.85), at(1, -0.1), at(0.6, 0.75), at(-0.5, 0.8)], true);
      g.fillStyle(c > 0.5 ? 0xd9793f : 0xc9602f, 1).fillPoints([at(-0.85, 0.05), at(-0.5, -0.65), at(0.35, -0.75), at(0.8, -0.1), at(0.2, 0.3)], true);
    } else {
      g.fillStyle(0x1f5f2a, 1).fillPoints(lens(0.5), true).fillStyle(c > 0.5 ? 0x7cc043 : 0x4f9f3a, 1).fillPoints(lens(0.38), true);
      g.lineStyle(0.09 * r, 0xc9e98a, 0.9).lineBetween(at(-0.9, 0).x, at(-0.9, 0).y, at(0.9, 0).x, at(0.9, 0).y);
    }
  }
}
