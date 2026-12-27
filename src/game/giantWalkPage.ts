/**
 * `?walk=1`: Giganto walking over a strip of sand, for judging the step alone. Dev server only
 * (main.ts); nothing of it reaches the build.
 *
 *   &tempo=0.8     slower than he walks (1), &stride=1.1 longer
 *   &cam=side      keeps pace with him (default) · fixed: he crosses the picture · feet: close on the feet
 *   &bones=1       the skeleton over the paint
 *
 * Everything on it is a function of one time, so a frame can be asked for exactly: `__walk.show(ms)`
 * draws it now and returns the canvas; the first call stops the clock.
 */
import Phaser from 'phaser';
import { GiantFigure, type Figure } from './giantFigure';
import { gaitFor, standAt, walkedAt, type Gait, type GiantPose } from './giantWalk';

type Cam = 'side' | 'fixed' | 'feet';

/** One tile of sand, painting px. */
const TILE = 1024;
const SAND_H = 620;
/** The camera's small dip as a foot lands: down in 70 ms, back by 190, no swing. */
const DIP = { px: 1.5, down: 70, back: 190 } as const;

const ease = (u: number): number => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};

function canvas(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d') as CanvasRenderingContext2D);
  return c;
}

/** Sand that shows the slightest slide: grains, ripples and pebbles, the same at both ends. */
function drawSand(g: CanvasRenderingContext2D): void {
  const light = g.createLinearGradient(0, 0, 0, SAND_H);
  light.addColorStop(0, '#e3c07c');
  light.addColorStop(0.2, '#eccb8b');
  light.addColorStop(1, '#d9b06a');
  g.fillStyle = light;
  g.fillRect(0, 0, TILE, SAND_H);
  let seed = 5;
  const rand = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const y = SAND_H * rand() ** 1.3;
    const r = (0.6 + 1.6 * rand()) * (0.7 + y / SAND_H);
    g.fillStyle = rand() < 0.5 ? 'rgba(130,84,30,.32)' : 'rgba(255,240,205,.5)';
    const x = TILE * rand();
    for (const dx of [-TILE, 0, TILE]) g.fillRect(x + dx, y, r * 1.6, r);
  }
  for (let i = 0; i < 16; i++) {
    const [x, y, r] = [TILE * rand(), 26 + (SAND_H - 60) * rand(), 4 + 7 * rand()];
    for (const dx of [-TILE, 0, TILE]) {
      g.fillStyle = 'rgba(110,70,25,.35)';
      g.beginPath();
      g.ellipse(x + dx + 2, y + r * 0.45, r * 1.3, r * 0.5, 0, 0, 7);
      g.fill();
      g.fillStyle = '#b98f58';
      g.beginPath();
      g.ellipse(x + dx, y, r, r * 0.65, 0, 0, 7);
      g.fill();
    }
  }
}

/** Soft dark ellipse: a shadow, and the hollow a foot leaves. */
const soft = (rgb: string) => (g: CanvasRenderingContext2D): void => {
  const s = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  s.addColorStop(0, `rgba(${rgb},1)`);
  s.addColorStop(0.55, `rgba(${rgb},.62)`);
  s.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = s;
  g.fillRect(0, 0, 128, 128);
};

class WalkScene extends Phaser.Scene {
  private figure!: GiantFigure;
  private giant!: Figure;
  gait!: Gait;
  private readonly params: URLSearchParams;
  private readonly view: Cam;
  private readonly bones: boolean;
  private sand!: Phaser.GameObjects.TileSprite;
  private hills!: Phaser.GameObjects.TileSprite;
  private shade!: Phaser.GameObjects.Image[];
  private prints!: Phaser.GameObjects.Image[];
  private ink!: Phaser.GameObjects.Graphics;
  private dust!: Phaser.GameObjects.Graphics;
  /** ms; null: the clock runs. */
  held: number | null = null;
  private t = 0;
  pose!: GiantPose;

  constructor(params: URLSearchParams) {
    super({ key: 'walk' });
    this.params = params;
    const cam = params.get('cam');
    this.view = cam === 'fixed' || cam === 'feet' ? cam : 'side';
    this.bones = params.has('bones');
  }

  preload(): void {
    this.load.json('walk-figure', 'assets/passage/giganto.json');
    this.load.image('walk-figure', 'assets/passage/giganto.webp');
  }

  create(): void {
    this.giant = this.cache.json.get('walk-figure') as Figure;
    const number = (name: string): number => {
      const v = Number(this.params.get(name) ?? 1);
      return Number.isFinite(v) ? Math.min(3, Math.max(0.2, v)) : 1;
    };
    this.gait = gaitFor(this.giant.rig, number('tempo'), number('stride'));
    this.textures.addCanvas('walk-sand', canvas(TILE, SAND_H, drawSand));
    this.textures.addCanvas('walk-shade', canvas(128, 128, soft('70,42,12')));
    this.textures.addCanvas('walk-hills', canvas(1024, 360, (g) => {
      for (const [y, a, c] of [[120, 70, '#bcd9b4'], [210, 48, '#a3c994']] as const) {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(0, 360);
        for (let x = 0; x <= 1024; x += 8) g.lineTo(x, y + a * Math.sin((x / 1024) * 4 * Math.PI + y) + (a / 3) * Math.sin((x / 1024) * 10 * Math.PI));
        g.lineTo(1024, 360);
        g.fill();
      }
    }));
    this.cameras.main.setBackgroundColor('#dff0e4');
    this.hills = this.add.tileSprite(0, -30, 8192, 350, 'walk-hills').setOrigin(0.5, 1);
    // Not from its very first row: that one mixes with the last where the tile repeats.
    this.hills.tilePositionY = 4;
    this.sand = this.add.tileSprite(0, -50, 8192, SAND_H, 'walk-sand').setOrigin(0.5, 0);
    // The same sand goes on below the strip, for tall windows.
    this.add.rectangle(0, SAND_H - 51, 1e6, 4000, 0xd9b06a).setOrigin(0.5, 0);
    this.prints = Array.from({ length: 24 }, () => this.add.image(0, 0, 'walk-shade'));
    this.shade = Array.from({ length: 3 }, () => this.add.image(0, 0, 'walk-shade'));
    this.dust = this.add.graphics();
    this.figure = new GiantFigure(this, 'walk-figure', this.giant);
    this.ink = this.add.graphics();
    this.place();
  }

  override update(_now: number, delta: number): void {
    this.t = this.held ?? this.t + Math.min(delta, 50);
    this.place();
  }

  /** The step he is in, and how long ago its foot landed, ms. */
  private get landed(): { k: number; since: number } {
    const k = Math.floor(this.t / this.gait.stepMs);
    return { k, since: this.t - k * this.gait.stepMs };
  }

  /** The sand under the pad of the k-th step. */
  private sandAt(k: number): { x: number; y: number } {
    return { x: standAt(this.giant.rig, this.gait, k).x, y: k % 2 === 0 ? 0 : -this.giant.rig.farther };
  }

  private place(): void {
    const { gait, t } = this;
    const { rig } = this.giant;
    const pose = (this.pose = this.figure.draw(gait, t));
    const cam = this.cameras.main;
    const { width: W, height: H } = this.scale.gameSize;
    const long = rig.near.tip.x - rig.tail[rig.tail.length - 1]!.x + rig.head * 1.9;
    // The whole figure within 90 % of the picture, on any shape of screen; the feet on the lower third.
    const zoom = this.view === 'feet' ? H / (0.86 * gait.hips) : Math.min((0.9 * W) / long, H / (1.5 * (rig.ground - 60))) * (this.view === 'fixed' ? 0.62 : 1);
    const walked = this.view === 'fixed' ? 0 : walkedAt(gait, t);
    const { k: now, since } = this.landed;
    const dip = DIP.px * (since < DIP.down ? ease(since / DIP.down) : 1 - ease((since - DIP.down) / (DIP.back - DIP.down)));
    cam.setZoom(zoom);
    if (this.view === 'feet') cam.centerOn(walked + 0.12 * gait.hips, -0.3 * gait.hips);
    else if (this.view === 'fixed') cam.centerOn(walkedAt(gait, 4000), -0.55 * gait.hips);
    else {
      // Tail tip to snout in the middle; in a tall window the sand starts on the lower third.
      const middle = (rig.tail[rig.tail.length - 1]!.x + rig.neck[1].x + 0.97 * rig.head) / 2 - rig.near.hip.x;
      const above = Math.max(1.12 * (rig.ground - 60), (0.62 * H) / zoom);
      cam.centerOn(walked + middle, H / zoom / 2 - above - dip / zoom);
    }

    // The strip is wide enough for one picture: it follows in whole tiles, so its grains stay put.
    const x = cam.midPoint.x;
    this.sand.x = Math.round(x / TILE) * TILE;
    this.hills.x = Math.round((x * 0.4) / 1024) * 1024 + x * 0.6;

    for (const [i, q] of this.prints.entries()) {
      const k = now - (i >> 1);
      const leg = rig[k % 2 === 0 ? 'near' : 'far'];
      const pad = this.sandAt(k);
      const depth = Math.min(1, (t - k * gait.stepMs) / 160);
      const toe = leg.tip.x - leg.ball.x;
      // A round hollow for the pad, a longer one for the toes.
      q.setPosition(i % 2 ? pad.x + toe * 0.62 : pad.x - toe * 0.05, pad.y + 5)
        .setDisplaySize(i % 2 ? toe * 1.15 : toe * 0.95, i % 2 ? 17 : 22)
        .setAlpha(0.5 * depth);
    }
    for (const [i, side] of (['far', 'near'] as const).entries()) {
      const w = pose[side];
      const up = Math.min(1, w.lift / (0.16 * gait.hips));
      const toe = rig[side].tip.x - rig[side].ball.x;
      const sand = side === 'near' ? 0 : -rig.farther;
      this.shade[i]!.setPosition((w.ball.x + w.tip.x) / 2 - 6, sand + 4).setDisplaySize(toe * (2.1 + 0.7 * up), 34 - 8 * up).setAlpha(0.62 - 0.42 * up);
    }
    this.shade[2]!.setPosition(pose.body.x + 60, -rig.farther / 2).setDisplaySize(3.1 * gait.hips, 86).setAlpha(0.26);

    this.grains();
    if (this.bones) this.skeleton(pose);
  }

  /** A little sand is pushed out from under a landing foot and is down again by 360 ms. */
  private grains(): void {
    const g = this.dust.clear();
    const { k, since } = this.landed;
    if (since > 380) return;
    const { rig } = this.giant;
    const leg = rig[k % 2 === 0 ? 'near' : 'far'];
    const sand = this.sandAt(k);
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

  private skeleton(pose: GiantPose): void {
    const g = this.ink.clear();
    for (const side of ['far', 'near'] as const) {
      const w = pose[side];
      const color = w.planted ? 0xd81b60 : 0x1565c0;
      g.lineStyle(6, color, 0.9).beginPath().moveTo(w.hip.x, w.hip.y);
      for (const q of [w.knee, w.ankle, w.ball, w.tip]) g.lineTo(q.x, q.y);
      g.strokePath().fillStyle(color, 1);
      for (const q of [w.hip, w.knee, w.ankle, w.ball]) g.fillCircle(q.x, q.y, 10);
    }
  }
}

export function openWalk(game: Phaser.Game, params: URLSearchParams): void {
  const scene = new WalkScene(params);
  document.getElementById('ui')!.style.display = 'none';
  document.getElementById('game')!.style.zIndex = '10';
  const start = (): void => {
    // The game itself has to be up before it can be put to sleep.
    if (!game.scene.isActive('game')) return;
    game.events.off(Phaser.Core.Events.POST_STEP, start);
    game.scene.sleep('game');
    game.scene.add('walk', scene, true);
  };
  game.events.on(Phaser.Core.Events.POST_STEP, start);
  (window as unknown as { __walk: unknown }).__walk = {
    get ready(): boolean {
      return !!scene.pose;
    },
    get gait(): Gait {
      return scene.gait;
    },
    get pose(): GiantPose {
      return scene.pose;
    },
    get camera(): { x: number; y: number; zoom: number } {
      const c = scene.cameras.main;
      return { x: c.worldView.x, y: c.worldView.y, zoom: c.zoom };
    },
    show(ms: number): HTMLCanvasElement {
      if (scene.held === null) game.loop.sleep();
      scene.held = ms;
      game.step(performance.now(), 16);
      return game.canvas;
    },
  };
}
