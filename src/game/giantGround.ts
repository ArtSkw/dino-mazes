/**
 * What the ground does under Giganto: the shadow he throws, the hollows his feet leave, the sand a
 * landing foot pushes out. All of it is a function of the time of giantWalk.ts, like his pose.
 */
import type Phaser from 'phaser';
import { standAt, type Gait, type GiantPose, type GiantRig } from './giantWalk';
import { addPicture } from './worldKit';

/** The camera's small dip as a foot lands: down in 70 ms, back by 190, no swing. */
const DIP = { px: 1.5, down: 70, back: 190 } as const;
const ease = (u: number): number => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};
/** How far the picture dips, screen px, `since` ms after a contact. */
export const dipAt = (since: number): number => DIP.px * (since < DIP.down ? ease(since / DIP.down) : 1 - ease((since - DIP.down) / (DIP.back - DIP.down)));

const SHADE = 'giant-shade';
const PRINT = 'giant-print';

function shadeTexture(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    const s = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    s.addColorStop(0, 'rgba(70,42,12,1)');
    s.addColorStop(0.55, 'rgba(70,42,12,.62)');
    s.addColorStop(1, 'rgba(70,42,12,0)');
    g.fillStyle = s;
    g.fillRect(0, 0, 128, 128);
  }
  return c;
}

/** The print he leaves, as it lies before us: a pad and three toes pressed in, the sand heaped up a little on our side. */
function printTexture(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.filter = 'blur(1.6px)';
    const hollow = (dy: number, grow: number): void => {
      g.beginPath();
      g.ellipse(74, 32 + dy, 56 + grow, 15 + grow, 0, 0, 2 * Math.PI);
      for (const [x, y, tilt] of [[184, 16, -0.07], [214, 31, 0], [190, 46, 0.07]] as const) {
        g.moveTo(x + 78 + grow, y + dy);
        g.ellipse(x, y + dy, 78 + grow, 7 + grow, tilt, 0, 2 * Math.PI);
      }
      g.fill();
    };
    g.fillStyle = 'rgba(255,236,190,.5)';
    hollow(3.5, 1.5);
    g.fillStyle = 'rgba(122,78,30,.62)';
    hollow(0, 0);
    // Its floor catches the light again: only the far wall stays dark.
    g.fillStyle = 'rgba(214,164,92,.5)';
    hollow(3, -3);
  }
  return c;
}

export class GiantGround {
  /** In painter's order, all under him but the last. */
  readonly parts: Array<Phaser.GameObjects.Image | Phaser.GameObjects.Graphics>;
  private readonly prints: Phaser.GameObjects.Image[];
  private readonly shade: Phaser.GameObjects.Image[];
  private readonly dust: Phaser.GameObjects.Graphics;
  private readonly rig: GiantRig;
  private readonly dry: (x: number) => boolean;

  private readonly from: number;

  /** `dry`: whether there is sand at this x of his world; `from`: where that world's x 0 lies in the scene. */
  constructor(scene: Phaser.Scene, rig: GiantRig, dry: (x: number) => boolean = () => true, from = 0) {
    this.rig = rig;
    this.from = from;
    this.dry = dry;
    if (!scene.textures.exists(SHADE)) addPicture(scene.textures, SHADE, shadeTexture());
    if (!scene.textures.exists(PRINT)) addPicture(scene.textures, PRINT, printTexture());
    this.prints = Array.from({ length: 12 }, () => scene.add.image(0, 0, PRINT).setOrigin(0, 0.5));
    this.shade = Array.from({ length: 3 }, () => scene.add.image(0, 0, SHADE));
    this.dust = scene.add.graphics().setX(from);
    this.parts = [...this.prints, ...this.shade, this.dust];
  }

  /** The ground under the pad of the k-th step. */
  private under(gait: Gait, k: number): { x: number; y: number } {
    return { x: standAt(this.rig, gait, k).x, y: k % 2 === 0 ? 0 : -this.rig.farther };
  }

  draw(gait: Gait, t: number, pose: GiantPose): void {
    const { rig } = this;
    const now = Math.floor(t / gait.stepMs);
    for (const [i, q] of this.prints.entries()) {
      const k = now - i;
      const leg = rig[k % 2 === 0 ? 'near' : 'far'];
      const pad = this.under(gait, k);
      const toe = leg.tip.x - leg.ball.x;
      q.setPosition(this.from + pad.x - 0.5 * toe, pad.y + 5)
        .setDisplaySize(1.62 * toe, 34)
        .setAlpha(this.dry(pad.x) ? Math.min(1, (t - k * gait.stepMs) / 160) : 0);
    }
    for (const [i, side] of (['far', 'near'] as const).entries()) {
      const w = pose[side];
      const up = Math.min(1, w.lift / (0.16 * gait.hips));
      const toe = rig[side].tip.x - rig[side].ball.x;
      const sand = side === 'near' ? 0 : -rig.farther;
      this.shade[i]!.setPosition(this.from + (w.ball.x + w.tip.x) / 2 - 6, sand + 4).setDisplaySize(toe * (2.1 + 0.7 * up), 34 - 8 * up).setAlpha(0.62 - 0.42 * up);
    }
    this.shade[2]!.setPosition(this.from + pose.body.x + 60, -rig.farther / 2).setDisplaySize(3.1 * gait.hips, 86).setAlpha(0.26);
    this.grains(gait, t);
  }

  /** A little sand is pushed out from under a landing foot and is down again by 360 ms. */
  private grains(gait: Gait, t: number): void {
    const g = this.dust.clear();
    const { rig } = this;
    const k = Math.floor(t / gait.stepMs);
    const since = t - k * gait.stepMs;
    const leg = rig[k % 2 === 0 ? 'near' : 'far'];
    const sand = this.under(gait, k);
    if (since > 380 || !this.dry(sand.x)) return;
    for (let i = 0; i < 14; i++) {
      const r = Math.abs(Math.sin((k + 3) * 12.9898 + i * 78.233) * 43758.5453) % 1;
      const ahead = i % 3 > 0;
      const u = since / (220 + 140 * r);
      if (u >= 1) continue;
      const from = ahead ? leg.tip.x - leg.ball.x : 0.6 * (leg.ankle.x - leg.ball.x);
      const x = sand.x + from + (ahead ? 1 : -1) * (6 + 64 * r) * (1 - (1 - u) ** 2);
      g.fillStyle(r > 0.4 ? 0xc79a57 : 0xf0d49c, 0.9 - 0.5 * u).fillCircle(x, sand.y + 3 - (6 + 22 * r) * 4 * u * (1 - u), 1.4 + 1.8 * r);
    }
  }
}
