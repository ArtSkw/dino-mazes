/**
 * What lives in a world (worlds.ts) and what answers the child's line.
 *
 *   on the board   live stamps (lily pads, buds, loose stones), sprigs over the path, fish shadows
 *                  that keep to the water, rings that run into it, lizards on
 *                  the rim. They belong to one painted board: they grow, dim and
 *                  leave with it.
 *   around it      dragonflies, fireflies, drifting seeds.
 *
 * Small sprites only (a full-screen light layer was measured too slow), quiet
 * enough never to outshine the maze. With reduced motion the stamps stand
 * still and everything else is off.
 */
import Phaser from 'phaser';
import { CORRIDOR_RADIUS, FRAME_MARGIN, nodePos } from '../domain/maze';
import { distToSegment } from '../domain/geometry';
import type { Maze, Point } from '../domain/types';
import type { Layout, Rect } from '../platform/layout';
import { CLEARING_RADIUS, LIZARD, sprigSpots, wallRoom, type LiveStamp, type PaintedBoard, type RimRun, type SprigSpot } from './boardPainter';
import { RIG_ATLAS_KEY } from './rigData';
import { BUD_SIZE, SPRITES, type SpriteKey } from './worldSprites';
import type { ArtRole, Interaction, World } from './worlds';
import { addPicture } from './worldKit';

export interface LifeHost {
  scene: Phaser.Scene;
  vw(): number;
  vh(): number;
  reduced(): boolean;
  /** The maze being played (or just solved); null on the quest intro. */
  layout(): Layout | null;
  /** Texture key of a live stamp shown about `px` device pixels wide. */
  texture(role: ArtRole, px: number): string;
  /** `wall`: on the board, under the line; `glow`: over the line; `air`: with the butterflies. */
  depth: { wall: number; glow: number; air: number };
}

const TAU = Math.PI * 2;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
/** Share of the way covered in `dt` seconds by something that closes in with time constant `tau`. */
const ease = (dt: number, tau: number): number => 1 - Math.exp(-dt / tau);
const turnTo = (from: number, to: number, k: number): number => from + Phaser.Math.Angle.Wrap(to - from) * k;

/** The drawing tip: where it is, and when it last moved. */
interface Tip {
  /** In cells. */
  at: Point;
  movedAt: number;
}
/** The line counts as moving this long after its last step. */
const DRAWING_MS = 450;

interface Live {
  stamp: LiveStamp;
  img: Phaser.GameObjects.Image;
  flower: Phaser.GameObjects.Image | null;
  /** The closed bud that shows where a flower will open. */
  bud: Phaser.GameObjects.Image | null;
  glow: Phaser.GameObjects.Image | null;
  scale: number;
  phase: number;
  near: boolean;
  /** When the line last came close (a nudge, a rock), and which way it leans first: away from it. */
  hitAt: number;
  lean: number;
  /** Lantern: open until then; `open` and `speed` are the bloom's spring. */
  until: number;
  open: number;
  speed: number;
}

interface Fish {
  box: Phaser.GameObjects.Container;
  tail: Phaser.GameObjects.Image;
  /** Wall lattice points still ahead (cells). */
  way: number[];
  at: Point;
  /** Where its tail begins: dragged behind like the end of a rope, so it follows the water round a corner. */
  tailAt: Point;
  from: number;
  heading: number;
  speed: number;
  phase: number;
  restUntil: number;
  /** 1 near the surface, 0 too deep to see: it turns round down there. */
  up: number;
  turning: boolean;
}

/** For tests: what is alive, and what each lizard is doing. */
interface Counts {
  stamps: number;
  fish: number;
  lizards: LizardState[];
  rings: number;
  open: number;
}

/** Everything that rides on one painted board. */
class WallLayer {
  readonly box: Phaser.GameObjects.Container;
  private readonly host: LifeHost;
  private readonly touch: Interaction;
  private readonly board: Phaser.GameObjects.Image;
  private readonly painted: PaintedBoard;
  private readonly stamps: Live[] = [];
  private readonly fish: Fish[] = [];
  private readonly lizards: Lizard[] = [];
  private readonly sprigs: Sprig[] = [];
  /** Pale grains a rocking stone sheds. */
  private readonly dust: Phaser.GameObjects.Particles.ParticleEmitter | null;
  private readonly rings: Array<{ at: Point; t0: number }> = [];
  private hadRings = false;
  private readonly water: Phaser.GameObjects.Graphics | null = null;
  private readonly lattice: WallLattice | null = null;
  private readonly isWater: ((x: number, y: number) => boolean) | null = null;
  private lastRing = -Infinity;
  private lastRingAt: Point | null = null;
  private dim = 1;
  /** Screen pixels a cell takes. */
  private pitch = 1;

  constructor(host: LifeHost, world: World, board: Phaser.GameObjects.Image, painted: PaintedBoard, maze: Maze) {
    const s = host.scene;
    this.host = host;
    this.touch = world.touch;
    this.board = board;
    this.painted = painted;
    this.box = s.add.container(0, 0).setDepth(host.depth.wall);
    if (world.life.fish) {
      this.lattice = new WallLattice(maze);
      for (let i = 0; i < world.life.fish; i++) this.addFish(i / world.life.fish);
    }
    if (world.touch.kind === 'ripples') {
      this.isWater = waterMask(maze);
      this.water = s.add.graphics();
      this.box.add(this.water);
    }
    this.dust =
      world.touch.kind === 'wobble'
        ? s.add
            .particles(0, 0, 'grain', { angle: 0, speed: { min: 40, max: 74 }, lifespan: { min: 440, max: 620 }, scale: { start: 0.62, end: 0.4 }, alpha: { start: 1, end: 0, ease: 'Cubic.easeIn' }, gravityY: 210, tint: [0xffe8c2, 0xffd9a0], emitting: false })
            .setDepth(host.depth.glow)
        : null;
    for (const stamp of painted.live) this.addStamp(stamp);
    // One kind after another, and of a kind one picture after another: each change of picture is a draw call.
    const parts = [this.stamps.map((l) => l.img).sort((a, b) => (a.texture.key < b.texture.key ? -1 : 1)), ...(['glow', 'bud', 'flower'] as const).map((k) => this.stamps.map((l) => l[k]))];
    this.box.add(parts.flat().filter((o): o is Phaser.GameObjects.Image => !!o));
    if (world.life.sprigs && world.touch.kind === 'brush') for (const at of sprigSpots(maze, world.life.sprigs)) this.sprigs.push(new Sprig(s, this.box, at, world.touch, host.layout()?.transform.pitch ?? Infinity));
    for (const run of painted.runs) this.lizards.push(new Lizard(s, this.box, run));
    this.sync();
  }

  /** The whole layer follows the board (it grows in, dims for the gift, sinks away). False once the board is gone. */
  sync(): boolean {
    const b = this.board;
    if (!b.active) return false;
    const k = b.displayWidth / this.painted.size.w;
    this.pitch = k;
    this.box.setPosition(b.x - this.painted.origin.x * k, b.y - this.painted.origin.y * k).setScale(k).setAlpha(b.alpha).setVisible(b.visible && b.alpha > 0.001);
    const dim = (b.getData('dim') as number | undefined) ?? 1;
    if (dim !== this.dim) {
      this.dim = dim;
      const c = Math.round(255 * dim);
      const tint = Phaser.Display.Color.GetColor(c, c, c);
      for (const l of this.stamps) {
        l.img.setTint(tint);
        l.flower?.setTint(tint);
        l.bud?.setTint(tint);
      }
      for (const l of this.lizards) l.tint(tint);
      for (const l of this.sprigs) l.tint(tint);
    }
    return true;
  }

  update(now: number, dt: number, tip: Tip | null): void {
    if (!this.box.visible) return;
    const still = this.host.reduced();
    for (const f of this.fish) f.box.setVisible(!still);
    this.water?.setVisible(!still);
    if (still) {
      for (const l of this.stamps) this.poseStamp(l, 0);
      for (const l of this.lizards) l.rest();
      for (const l of this.sprigs) l.rest();
      return;
    }
    const drawing = !!tip && now - tip.movedAt < DRAWING_MS;
    for (const l of this.stamps) this.updateStamp(l, now, dt, drawing ? tip.at : null);
    for (const f of this.fish) this.swim(f, now, dt, drawing ? tip.at : null);
    for (const l of this.lizards) l.update(now, dt, drawing ? tip.at : null);
    for (const l of this.sprigs) l.update(dt, drawing ? tip.at : null);
    if (this.water) this.updateRings(now, drawing ? tip.at : null);
  }

  // --- live stamps

  private addStamp(stamp: LiveStamp): void {
    const s = this.host.scene;
    // A loose stone rocks on its base, a floating leaf turns about its middle.
    const originY = this.touch.kind === 'wobble' ? 0.88 : 0.5;
    const make = (role: ArtRole): Phaser.GameObjects.Image => {
      const img = s.add.image(stamp.x, stamp.y, this.host.texture(role, stamp.size * this.painted.scale));
      const scale = stamp.size / img.width;
      return img.setOrigin(0.5, originY).setY(stamp.y + (originY - 0.5) * img.height * scale).setScale(scale).setRotation(stamp.turn);
    };
    const img = make(stamp.art);
    let flower: Phaser.GameObjects.Image | null = null;
    let glow: Phaser.GameObjects.Image | null = null;
    let bud: Phaser.GameObjects.Image | null = null;
    if (stamp.opens) {
      // Deep amber, and no wider than the grass: the path stays the brightest thing here.
      glow = s.add.image(stamp.x, stamp.y, 'spark').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff9438).setAlpha(0).setDisplaySize(stamp.size * 1.7, stamp.size * 1.7);
      flower = make(stamp.opens).setAlpha(0);
      bud = s.add.image(stamp.x, stamp.y, creature(s, 'life-bud'));
      bud.setScale((stamp.size * BUD_SIZE) / bud.width).setRotation(stamp.turn * 2);
    }
    this.stamps.push({ stamp, img, flower, bud, glow, scale: img.scaleX, phase: rand(0, TAU), near: false, hitAt: -Infinity, lean: 1, until: 0, open: 0, speed: 0 });
  }

  private poseStamp(l: Live, degrees: number, scale = 1): void {
    l.img.setRotation(l.stamp.turn + Phaser.Math.DegToRad(degrees)).setScale(l.scale * scale);
  }

  private updateStamp(l: Live, now: number, dt: number, tip: Point | null): void {
    const t = now / 1000;
    const d = tip ? Math.hypot(tip.x - l.stamp.x, tip.y - l.stamp.y) : Infinity;
    const touch = this.touch;
    if (touch.kind === 'lantern') {
      if (d < touch.reach && (now < l.until || this.stamps.filter((o) => o.open > 0.3 || now < o.until).length < AT_ONCE)) l.until = now + touch.holdMs;
      // Opens softly (ζ 0.85, 1.4 Hz), closes slowly with no bounce.
      const want = now < l.until ? 1 : 0;
      const [k, c] = want ? [77, 15] : [22, 9.4];
      l.speed += (k * (want - l.open) - c * l.speed) * dt;
      l.open = Math.max(0, l.open + l.speed * dt);
      const shown = Math.min(1, l.open * 3);
      l.flower?.setAlpha(shown).setScale(l.scale * (0.35 + 0.5 * l.open));
      l.img.setAlpha(1 - Math.max(0, shown - 0.5) * 2);
      // The bud swells, then the flower is out of it.
      l.bud?.setAlpha(1 - Math.min(1, l.open * 4)).setScale(((l.stamp.size * BUD_SIZE) / l.bud.width) * (1 + 0.5 * l.open));
      l.glow?.setAlpha(Math.min(1, l.open) * (0.24 + 0.03 * Math.sin(t * 2.4 + l.phase)));
      return;
    }
    const reach = touch.kind === 'wobble' ? touch.reach : 0.9;
    const near = d < reach;
    if (near && tip && !l.near && now - l.hitAt > 900) {
      l.hitAt = now;
      l.lean = tip.x < l.stamp.x ? 1 : -1;
      // Grains hop outwards from its feet, two on the side it leans to.
      if (touch.kind === 'wobble') for (const [k, angle] of [[-1, 205], [1, 335], [l.lean, 270 + l.lean * 38]] as const) {
        this.dust?.setEmitterAngle(angle + rand(-12, 12));
        this.dust?.explode(1, this.box.x + (l.stamp.x + l.stamp.size * 0.46 * k) * this.pitch, this.box.y + (l.stamp.y + l.stamp.size * 0.3) * this.pitch);
      }
    }
    l.near = near;
    const since = (now - l.hitAt) / 1000;
    if (touch.kind === 'wobble') {
      // Two swings, the second half as wide, and it stands still again.
      const k = since / ROCK_S;
      this.poseStamp(l, k < 1 ? l.lean * touch.degrees * 1.2 * Math.pow(1 - k, 1.3) * Math.sin(TAU * 2 * k) : 0);
      return;
    }
    // Afloat: a slow turn, and a dip when the line's ring reaches it.
    const dip = since < 1.6 ? Math.exp(-since / 0.4) * Math.sin(TAU * 1.9 * since) : 0;
    this.poseStamp(l, 1.6 * Math.sin(t / 1.7 + l.phase) + 2.6 * dip, 1 - 0.045 * dip);
  }

  // --- fish

  private addFish(share: number): void {
    const s = this.host.scene;
    const L = this.lattice;
    if (!L || L.nodes.length < 2) return;
    const from = Math.floor(((share + rand(0, 0.2)) % 1) * L.nodes.length);
    const body = s.add.image(0, 0, creature(s, 'life-fish')).setOrigin(0.5);
    const tail = s.add.image(-0.143, 0, creature(s, 'life-fish-tail')).setOrigin(0.9, 0.5);
    const k = 0.46 / body.width;
    body.setScale(k);
    tail.setScale(k);
    const at = L.nodes[from] as Point;
    const box = s.add.container(at.x, at.y, [tail, body]);
    // It starts along the water, not across it.
    const behind = L.nodes[L.wander(from, rand(0, TAU))] ?? at;
    const run = Math.hypot(behind.x - at.x, behind.y - at.y) || 1;
    const tailAt = { x: at.x + ((behind.x - at.x) / run) * FISH_LENGTH, y: at.y + ((behind.y - at.y) / run) * FISH_LENGTH };
    // As it lies: any other way it would think its goal is behind it, and turn round onto the sand.
    const heading = Math.atan2(at.y - tailAt.y, at.x - tailAt.x);
    this.box.add(box);
    this.fish.push({ box, tail, way: [], at: { ...at }, tailAt, from, heading, speed: 0, phase: rand(0, TAU), restUntil: 0, up: 0, turning: false });
  }

  private swim(f: Fish, now: number, dt: number, tip: Point | null): void {
    const L = this.lattice;
    if (!L) return;
    // The line draws them along: each takes the water beside it that is the shortest swim, and stays while the line does.
    const beside = tip && Math.hypot(tip.x - f.at.x, tip.y - f.at.y) < 3 ? L.around(tip) : [];
    if (beside.length && !beside.includes(f.way[f.way.length - 1] ?? f.from)) {
      // Half way along a channel it first swims to its end: straight to the new point would be across the sand.
      const ahead = f.way[0];
      const start = ahead ?? f.from;
      const ways = beside.map((n) => ({ n, way: L.route(start, n) })).filter(({ n, way }) => way.length || n === start);
      const best = ways.sort((a, b) => a.way.length - b.way.length)[0];
      if (best) f.way = ahead === undefined ? best.way : [ahead, ...best.way];
    }
    const drawn = beside.includes(f.way[f.way.length - 1] ?? f.from);
    if (!f.way.length && !drawn && now > f.restUntil) {
      const next = L.wander(f.from, f.heading);
      if (next >= 0) f.way = [next];
      if (Math.random() < 0.3) f.restUntil = now + rand(600, 2200);
    }
    const want = f.way.length ? (drawn ? 1.2 : now < f.restUntil ? 0.1 : 0.42) : 0;
    f.speed += (want - f.speed) * ease(dt, want > f.speed ? 0.18 : 0.6);
    const goal = L.nodes[f.way[0] ?? f.from] as Point;
    const dx = goal.x - f.at.x;
    const dy = goal.y - f.at.y;
    const d = Math.hypot(dx, dy);
    // The way back lies behind it: it sinks, and comes up in the same place facing the other way.
    if (d > 0.03 && (dx * Math.cos(f.heading) + dy * Math.sin(f.heading)) / d < -0.3) f.turning = true;
    f.up = Math.min(1, Math.max(0, f.up + (f.turning ? -dt / 0.16 : dt / 0.26)));
    if (f.turning) f.speed = 0;
    if (f.turning && f.up === 0) {
      [f.at, f.tailAt] = [f.tailAt, f.at];
      f.turning = false;
    }
    const step = f.speed * dt;
    if (f.turning) {
      // Waits where it is.
    } else if (d <= Math.max(step, 0.03)) {
      // Right onto the point: a slow frame's long step would leave it short, and the next stretch would cut the corner.
      if (d <= step) f.at = { ...goal };
      const reached = f.way.shift();
      if (reached !== undefined) f.from = reached;
    } else {
      f.at.x += (dx / d) * step;
      f.at.y += (dy / d) * step;
    }
    const bx = f.tailAt.x - f.at.x;
    const by = f.tailAt.y - f.at.y;
    const rope = Math.hypot(bx, by);
    if (rope > FISH_LENGTH) f.tailAt = { x: f.at.x + (bx / rope) * FISH_LENGTH, y: f.at.y + (by / rope) * FISH_LENGTH };
    f.heading = Math.atan2(f.at.y - f.tailAt.y, f.at.x - f.tailAt.x);
    f.phase += dt * (3 + f.speed * 9);
    const wag = Math.sin(f.phase);
    f.box.setPosition((f.at.x + f.tailAt.x) / 2, (f.at.y + f.tailAt.y) / 2).setRotation(f.heading + wag * 0.05).setAlpha(0.78 * f.up);
    f.tail.setRotation(-wag * (0.25 + 0.2 * Math.min(1, f.speed)));
  }

  // --- rings on the water

  private updateRings(now: number, tip: Point | null): void {
    const g = this.water;
    const touch = this.touch;
    if (!g || touch.kind !== 'ripples' || !this.isWater) return;
    if (tip && now - this.lastRing >= touch.everyMs && (!this.lastRingAt || Math.hypot(tip.x - this.lastRingAt.x, tip.y - this.lastRingAt.y) > 0.12)) {
      this.lastRing = now;
      this.lastRingAt = { ...tip };
      this.rings.push({ at: { ...tip }, t0: now });
    }
    while (this.rings[0] && now - this.rings[0].t0 > RING_MS) this.rings.shift();
    if (this.rings.length === 0) {
      if (this.hadRings) {
        g.clear();
        this.hadRings = false;
      }
      return;
    }
    this.hadRings = true;
    g.clear();
    for (const [j, r] of this.rings.entries()) {
      const k = (now - r.t0) / RING_MS;
      const radius = ringRadius(now - r.t0);
      g.lineStyle(2.2 / this.pitch, 0xe4fff8, 0.36 * (1 - k * k));
      // Only where there is water, and behind every younger ring: crossed arcs in a narrow channel read as scratches.
      const n = Math.round(24 + radius * 28);
      let open = false;
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU;
        const x = r.at.x + Math.cos(a) * radius;
        const y = r.at.y + Math.sin(a) * radius;
        if (!this.isWater(x, y) || this.rings.some((q, m) => m > j && Math.hypot(x - q.at.x, y - q.at.y) < ringRadius(now - q.t0))) open = false;
        else if (open) g.lineTo(x, y);
        else {
          g.moveTo(x, y);
          open = true;
        }
      }
      g.strokePath();
    }
  }

  /** For tests: what is alive on this board. */
  get counts(): Counts {
    return { stamps: this.stamps.length, fish: this.fish.length, lizards: this.lizards.map((l) => l.state), rings: this.rings.length, open: this.stamps.filter((l) => l.open > 0.5).length };
  }

  destroy(): void {
    this.box.destroy();
    this.dust?.destroy();
  }
}

/** One rock of a loose stone, from the first lean to stillness (seconds). */
/** Never more flowers open than this: the line leads the eye, not they. */
const AT_ONCE = 3;
const ROCK_S = 0.65;
const FISH_LENGTH = 0.31;
const RING_MS = 900;
/** How far a ring runs past the path (cells): into the water beside the line, not across the next path. */
const RING_REACH = 0.5;
/** Radius of a ring this old (cells): quick at first, then it settles. */
const ringRadius = (age: number): number => CORRIDOR_RADIUS + RING_REACH * (1 - (1 - Math.min(1, age / RING_MS)) ** 2);

/** True on the water (a grid of 1/16 cell, a little clear of the shore's foam). */
function waterMask(maze: Maze): (x: number, y: number) => boolean {
  const N = 16;
  const w = Math.ceil((maze.width + 2 * FRAME_MARGIN) * N);
  const h = Math.ceil((maze.height + 2 * FRAME_MARGIN) * N);
  const mask = new Uint8Array(w * h).fill(1);
  const clear = CORRIDOR_RADIUS + 0.07;
  const cut = (a: Point, b: Point, r: number): void => {
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - r + FRAME_MARGIN) * N));
    const x1 = Math.min(w - 1, Math.ceil((Math.max(a.x, b.x) + r + FRAME_MARGIN) * N));
    const y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - r + FRAME_MARGIN) * N));
    const y1 = Math.min(h - 1, Math.ceil((Math.max(a.y, b.y) + r + FRAME_MARGIN) * N));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (distToSegment({ x: (x + 0.5) / N - FRAME_MARGIN, y: (y + 0.5) / N - FRAME_MARGIN }, a, b) < r) mask[y * w + x] = 0;
  };
  for (const c of maze.corridors) cut(nodePos(maze, c.from), nodePos(maze, c.to), clear);
  cut(maze.goal.center, maze.goal.center, CLEARING_RADIUS + 0.07);
  const edge = 0.08 * N;
  return (px, py) => {
    const x = (px + FRAME_MARGIN) * N;
    const y = (py + FRAME_MARGIN) * N;
    return x > edge && y > edge && x < w - edge && y < h - edge && mask[Math.floor(y) * w + Math.floor(x)] === 1;
  };
}

/** The walls as a graph: lattice points joined where a wall runs between them, so a fish never crosses a path. */
class WallLattice {
  readonly nodes: Point[] = [];
  private readonly next: number[][] = [];

  constructor(maze: Maze) {
    const W = maze.width + 1;
    const H = maze.height + 1;
    // Points on the rim move into the middle of its band.
    const rim = (v: number, max: number): number => (v === 0 ? -0.09 : v === max ? max + 0.09 : v);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.nodes.push({ x: rim(x, maze.width), y: rim(y, maze.height) });
    this.next = this.nodes.map(() => []);
    const join = (a: number, b: number): void => {
      const p = this.nodes[a] as Point;
      const q = this.nodes[b] as Point;
      // Wide enough all the way (the clearing and the entrance narrow some walls).
      if (![0.25, 0.5, 0.75].every((k) => wallRoom(maze, { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k }) > 0.14)) return;
      this.next[a]?.push(b);
      this.next[b]?.push(a);
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (x + 1 < W) join(y * W + x, y * W + x + 1);
        if (y + 1 < H) join(y * W + x, (y + 1) * W + x);
      }
    }
  }

  /** The corners of the cell this point is in: the water on every side of it. */
  around(p: Point): number[] {
    const near: number[] = [];
    this.nodes.forEach((n, i) => {
      if (Math.hypot(n.x - p.x, n.y - p.y) < 0.95 && this.next[i]?.length) near.push(i);
    });
    return near;
  }

  /** The way from one point to another (breadth first), or as far as the water goes. */
  route(from: number, to: number): number[] {
    const back = new Map<number, number>([[from, -1]]);
    const queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i] as number;
      if (at === to) break;
      for (const n of this.next[at] ?? []) {
        if (back.has(n)) continue;
        back.set(n, at);
        queue.push(n);
      }
    }
    const way: number[] = [];
    for (let at = to; at !== from && back.has(at); at = back.get(at) as number) way.unshift(at);
    return way;
  }

  /** Any neighbour, preferring to swim on rather than turn back. */
  wander(from: number, heading: number): number {
    const p = this.nodes[from] as Point;
    let best = -1;
    let score = -Infinity;
    for (const n of this.next[from] ?? []) {
      const q = this.nodes[n] as Point;
      const s = Math.cos(Math.atan2(q.y - p.y, q.x - p.x) - heading) + Math.random() * 1.6;
      if (s > score) {
        score = s;
        best = n;
      }
    }
    return best;
  }
}

/** A creature's texture, drawn the first time it is needed. */
function creature(scene: Phaser.Scene, key: SpriteKey): string {
  if (!scene.textures.exists(key)) addPicture(scene.textures, key, SPRITES[key]());
  return key;
}

/** A leaf's length (cells): on a small screen longer, up to `most`, so that it is still seen (`px`). The middle of the path stays free. */
const LEAF = { cells: 0.27, most: 0.34, px: 14 } as const;
/** The leaves of the hedge are not all of one green. */
const GREENS = [0xffffff, 0xd3e6b4] as const;
/** The longest step of the spring (s): in longer ones it would swing itself up, a slow tablet draws 20 frames a second. */
const SPRING_STEP = 1 / 90;

/** Two tints, one over the other. */
const times = (a: number, b: number): number => [16, 8, 0].reduce((out, s) => out | (Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255) << s), 0);

/** One to three leaves on one foot. The passing line pushes them aside; let go, they swing back past their place and settle. */
class Sprig {
  private readonly spot: SprigSpot;
  private readonly touch: { reach: number; degrees: number };
  private readonly leaves: Array<{ img: Phaser.GameObjects.Image; green: number; angle: number; off: number; speed: number; hz: number }> = [];
  private readonly length: number;
  private readonly midX: number;
  private readonly midY: number;
  private side = 1;
  private near = false;

  constructor(scene: Phaser.Scene, box: Phaser.GameObjects.Container, spot: SprigSpot, touch: { reach: number; degrees: number }, pitch: number) {
    this.spot = spot;
    this.length = Math.min(LEAF.most, Math.max(LEAF.cells, LEAF.px / pitch));
    this.midX = spot.x + Math.cos(spot.angle) * this.length * 0.6;
    this.midY = spot.y + Math.sin(spot.angle) * this.length * 0.6;
    this.touch = touch;
    const fan = spot.leaves === 1 ? [0] : spot.leaves === 2 ? [0.42, -0.36] : [0.72, -0.7, 0];
    fan.forEach((turn, i) => {
      const img = scene.add.image(spot.x, spot.y, creature(scene, 'life-leaf')).setOrigin(0.04, 0.5);
      const size = this.length * (i === fan.length - 1 ? 1 : 0.8);
      img.setScale(size / img.width);
      box.add(img);
      this.leaves.push({ img, green: GREENS[Math.floor((spot.x + spot.y) * 7 + i) % GREENS.length] as number, angle: spot.angle + turn, off: 0, speed: 0, hz: 2.1 + 0.35 * i });
    });
    this.tint(0xffffff);
    this.rest();
  }

  tint(color: number): void {
    for (const l of this.leaves) l.img.setTint(times(color, l.green));
  }

  rest(): void {
    for (const l of this.leaves) l.img.setRotation(l.angle);
  }

  update(dt: number, tip: Point | null): void {
    const { spot, touch } = this;
    // The middle of the leaf is what the line meets.
    const d = tip ? Math.hypot(tip.x - this.midX, tip.y - this.midY) : Infinity;
    const near = d < touch.reach;
    // It gives way to the side the line does not come from, and stays there while the line passes.
    if (near && !this.near && tip) this.side = Math.cos(spot.angle) * (tip.y - spot.y) - Math.sin(spot.angle) * (tip.x - spot.x) > 0 ? -1 : 1;
    this.near = near;
    const push = near ? this.side * Phaser.Math.DegToRad(touch.degrees) * Math.min(1, 1.5 * (1 - d / touch.reach)) : 0;
    const steps = Math.ceil(dt / SPRING_STEP);
    const stepDt = dt / steps;
    for (const l of this.leaves) {
      if (!near && Math.abs(l.off) < 1e-4 && Math.abs(l.speed) < 1e-4) {
        if (l.off !== 0 || l.speed !== 0) {
          l.off = 0;
          l.speed = 0;
          l.img.setRotation(l.angle);
        }
        continue;
      }
      const w = TAU * (near ? 3.4 : l.hz);
      const damp = 2 * (near ? 0.8 : 0.32) * w;
      const w2 = w * w;
      for (let i = 0; i < steps; i++) {
        l.speed += (w2 * (push - l.off) - damp * l.speed) * stepDt;
        l.off += l.speed * stepDt;
      }
      l.img.setRotation(l.angle + l.off);
    }
  }
}

/** The line this close (cells) sends it home. */
const LIZARD_SHY = 1.6;
type LizardState = 'bask' | 'dash' | 'hidden' | 'peek' | 'back';

/**
 * Basks whole on top of the rock. When the line comes close it dashes along the
 * rim into its burrow; two seconds later its head looks out, left and right,
 * and if the line has gone it trots back to its place.
 */
class Lizard {
  state: LizardState = 'bask';
  private readonly img: Phaser.GameObjects.Image;
  private readonly hole: Phaser.GameObjects.Image;
  private readonly run: RimRun;
  private readonly length: number;
  private readonly angle: number;
  /** Its middle's distance from the burrow's mouth (cells): `length` at home, below 0 inside. */
  private out: number;
  /** 1 faces away from the burrow, −1 towards it; in between it is turning. */
  private facing = 1;
  private since = 0;
  private until = 0;
  private stride = 0;
  private readonly phase = rand(0, TAU);

  constructor(scene: Phaser.Scene, box: Phaser.GameObjects.Container, run: RimRun) {
    this.run = run;
    this.length = Math.hypot(run.home.x - run.hole.x, run.home.y - run.hole.y);
    this.angle = Math.atan2(run.home.y - run.hole.y, run.home.x - run.hole.x);
    this.out = this.length;
    this.hole = scene.add.image(run.hole.x, run.hole.y, creature(scene, 'life-burrow')).setRotation(this.angle);
    this.hole.setScale(0.5 / this.hole.height);
    this.img = scene.add.image(0, 0, creature(scene, 'life-lizard'));
    box.add([this.hole, this.img]);
    this.rest();
  }

  tint(color: number): void {
    this.img.setTint(color);
    this.hole.setTint(color);
  }

  /** At home, still. */
  rest(): void {
    this.state = 'bask';
    this.out = this.length;
    this.facing = 1;
    this.pose(0);
  }

  update(now: number, dt: number, tip: Point | null): void {
    const x = this.run.hole.x + Math.cos(this.angle) * Math.max(0, this.out);
    const y = this.run.hole.y + Math.sin(this.angle) * Math.max(0, this.out);
    const near = !!tip && Math.hypot(tip.x - x, tip.y - y) < LIZARD_SHY;
    const age = now - this.since;
    let look = 0.05 * Math.sin(now / 1300 + this.phase);
    if (this.state !== 'dash' && this.state !== 'hidden' && near) this.go('dash', now);
    else if (this.state === 'dash') {
      // Round on the spot in a tenth of a second, then off.
      this.facing = Math.max(-1, this.facing - dt * 20);
      if (this.facing < -0.2) this.step(-dt * 6);
      look = 0;
      if (this.out < -LIZARD * 0.55) this.go('hidden', now);
    } else if (this.state === 'hidden') {
      this.facing = 1;
      if (near) this.until = now + 2000;
      if (now > this.until) this.go('peek', now);
    } else if (this.state === 'peek') {
      // Head and shoulders out, a look to each side.
      this.out += (0.02 - this.out) * ease(dt, 0.09);
      look = 0.2 * Math.sin(Math.max(0, age - 300) / 210) * Math.min(1, Math.max(0, age - 300) / 200);
      if (age > 1700) this.go('back', now);
    } else if (this.state === 'back') {
      // Two short runs with a stop between them.
      const rest = this.length - this.out;
      if (Math.abs(rest - this.length * 0.45) > 0.06 || age > 1500) this.step(Math.min(rest, dt * 2.6));
      look *= 0.4;
      if (rest < 0.01) this.go('bask', now);
    }
    this.pose(look);
  }

  private go(state: LizardState, now: number): void {
    this.state = state;
    this.since = now;
    this.until = now + 2000;
  }

  private step(d: number): void {
    this.out += d;
    this.stride += Math.abs(d) * 9;
  }

  private pose(look: number): void {
    const { img, run } = this;
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    // Its body swings from side to side with every stride.
    const sway = Math.sin(this.stride) * (this.state === 'dash' || this.state === 'back' ? 1 : 0);
    const side = sway * 0.022;
    const turned = Math.acos(Phaser.Math.Clamp(this.facing, -1, 1));
    const k = LIZARD / img.width;
    img
      .setPosition(run.hole.x + cos * this.out - sin * side, run.hole.y + sin * this.out + cos * side)
      .setRotation(this.angle + turned + look + sway * 0.1)
      .setScale(k, k)
      .setVisible(this.out > -LIZARD * 0.5);
    // What has gone into the burrow is not seen: the picture ends at its mouth.
    const inside = Phaser.Math.Clamp((LIZARD / 2 - this.out) / LIZARD, 0, 1) * img.width;
    if (inside <= 0) img.setCrop();
    else if (this.facing > 0) img.setCrop(inside, 0, img.width - inside, img.height);
    else img.setCrop(0, 0, img.width - inside, img.height);
  }
}

// -----------------------------------------------------------------------------
// Around the board

/** One creature: moved every frame, told when the screen changed. */
interface Roamer {
  update(now: number, dt: number, tip: Tip | null, tipOnScreen: Point | null): void;
  /** The board or the screen changed: find a new place. */
  settle(): void;
  /** The curtains part on this world: show that it lives. */
  greet(now: number): void;
  destroy(): void;
}

export class WorldLife {
  private readonly host: LifeHost;
  private readonly world: World;
  private layers: WallLayer[] = [];
  private roamers: Roamer[] = [];
  private tip: Tip | null = null;
  private last = 0;
  private layoutRef: Layout | null = null;

  constructor(host: LifeHost, world: World) {
    this.host = host;
    this.world = world;
    const L = world.life;
    const add = (n: number | undefined, make: (i: number) => Roamer): void => {
      for (let i = 0; i < (n ?? 0); i++) this.roamers.push(make(i));
    };
    add(L.dragonflies, (i) => new Dragonfly(host, i));
    add(L.fireflies, (i) => new Firefly(host, i));
    add(L.fluff, (i) => new Fluff(host, i, L.fluff ?? 1));
  }

  addBoard(board: Phaser.GameObjects.Image, painted: PaintedBoard, maze: Maze): void {
    this.layers.push(new WallLayer(this.host, this.world, board, painted, maze));
  }

  /** The line's end (cells); null when it is cleared. `moved`: the child is drawing it now. */
  line(at: Point | null, moved: boolean): void {
    this.tip = at ? { at, movedAt: moved ? this.host.scene.time.now : (this.tip?.movedAt ?? -Infinity) } : null;
  }

  /** The view opens: everything around the board is on the move while the child looks. */
  greet(): void {
    for (const r of this.roamers) r.greet(this.host.scene.time.now);
  }

  update(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.layers = this.layers.filter((l) => {
      if (l.sync()) return true;
      l.destroy();
      return false;
    });
    for (const l of this.layers) l.update(now, dt, this.tip);
    const layout = this.host.layout();
    if (layout !== this.layoutRef) {
      this.layoutRef = layout;
      for (const r of this.roamers) r.settle();
    }
    const at = this.tip && layout ? { x: layout.transform.ox + this.tip.at.x * layout.transform.pitch, y: layout.transform.oy + this.tip.at.y * layout.transform.pitch } : null;
    for (const r of this.roamers) r.update(now, dt, this.tip, at);
  }

  /** For tests. */
  get counts(): Counts & { layers: number; roamers: number } {
    const c = this.layers.map((l) => l.counts);
    const sum = (k: 'stamps' | 'fish' | 'rings' | 'open'): number => c.reduce((a, v) => a + v[k], 0);
    return { layers: this.layers.length, roamers: this.roamers.length, stamps: sum('stamps'), fish: sum('fish'), lizards: c.flatMap((v) => v.lizards), rings: sum('rings'), open: sum('open') };
  }

  destroy(): void {
    for (const l of this.layers) l.destroy();
    for (const r of this.roamers) r.destroy();
    this.layers = [];
    this.roamers = [];
  }
}

/** Places nobody should sit on: the board, the friend, the buttons. */
function keepOut(L: Layout | null): Rect[] {
  return L ? [L.extent, L.friendVisible, L.reset, L.hint, L.home, L.clusterRect] : [];
}

const hits = (p: Point, r: Rect, pad: number): boolean => p.x > r.x - pad && p.x < r.x + r.w + pad && p.y > r.y - pad && p.y < r.y + r.h + pad;

/** A free place on screen, `pad` px clear of everything that matters; null when the screen is full. */
function freeSpot(host: LifeHost, pad: number, within?: (p: Point) => boolean): Point | null {
  const taken = keepOut(host.layout());
  for (let i = 0; i < 40; i++) {
    const p = { x: rand(pad, host.vw() - pad), y: rand(pad, host.vh() - pad) };
    if (taken.every((r) => !hits(p, r, pad)) && (!within || within(p))) return p;
  }
  return null;
}

/** Hangs in the air, then darts to another spot in a blink. */
class Dragonfly implements Roamer {
  private readonly host: LifeHost;
  private readonly box: Phaser.GameObjects.Container;
  private readonly wings: Phaser.GameObjects.Image;
  private from: Point = { x: 0, y: 0 };
  private to: Point = { x: 0, y: 0 };
  private t0 = 0;
  private ms = 1;
  private leaveAt = 0;
  private heading = 0;
  private shown = false;
  private across = false;
  private readonly i: number;
  private readonly phase = rand(0, TAU);

  constructor(host: LifeHost, i: number) {
    this.host = host;
    this.i = i;
    const s = host.scene;
    this.wings = s.add.image(18, 0, creature(s, 'life-dragonfly-wings'));
    this.box = s.add.container(-200, -200, [this.wings, s.add.image(0, 0, creature(s, 'life-dragonfly'))]).setDepth(host.depth.air).setVisible(false);
    this.leaveAt = s.time.now + 700 + i * 1500;
  }

  settle(): void {
    this.leaveAt = Math.min(this.leaveAt, this.host.scene.time.now + rand(100, 900));
  }

  /** Right across the view, one after another, and on again soon. */
  greet(now: number): void {
    this.across = true;
    this.leaveAt = now + 420 + this.i * 330;
  }

  update(now: number, dt: number): void {
    if (this.host.reduced()) {
      this.box.setVisible(false);
      this.shown = false;
      return;
    }
    const size = Phaser.Math.Clamp(Math.min(this.host.vw(), this.host.vh()) * 0.066, 34, 56);
    if (now >= this.leaveAt) this.dart(now, size);
    if (!this.shown) return;
    const k = Phaser.Math.Clamp((now - this.t0) / this.ms, 0, 1);
    const e = 1 - Math.pow(1 - k, 3);
    const t = now / 1000 + this.phase;
    const hover = Math.min(1, k * k);
    const x = this.from.x + (this.to.x - this.from.x) * e + Math.sin(t * 2.1) * 3 * hover;
    const y = this.from.y + (this.to.y - this.from.y) * e + Math.sin(t * 3.3) * 2.5 * hover;
    const want = Math.atan2(this.to.y - this.from.y, this.to.x - this.from.x);
    this.heading = turnTo(this.heading, want + (k >= 1 ? Math.sin(t * 0.7) * 0.18 : 0), ease(dt, 0.07));
    this.box.setPosition(x, y).setRotation(this.heading).setScale(size / 136);
    // Too fast to follow: the wings shimmer between two widths.
    this.wings.setScale(1, 0.84 + 0.16 * Math.sin(t * 74)).setAlpha(0.86 + 0.14 * Math.sin(t * 51));
  }

  private dart(now: number, size: number): void {
    const across = this.across;
    this.across = false;
    this.leaveAt = now + (across ? rand(900, 1300) : rand(1800, 4600));
    const near = this.shown ? { x: this.box.x, y: this.box.y } : null;
    const vw = this.host.vw();
    const right = near ? near.x < vw / 2 : this.i % 2 === 0;
    const p = freeSpot(this.host, size * 0.6, (q) => (across ? (right ? q.x > vw * 0.62 : q.x < vw * 0.38) && q.y < this.host.vh() * 0.7 : !near || Math.hypot(q.x - near.x, q.y - near.y) > 70));
    if (!p) {
      // No room beside this board (a phone): it is somewhere else for now.
      this.box.setVisible(false);
      this.shown = false;
      return;
    }
    // The first time it comes in from the nearer side of the screen.
    this.from = near ?? { x: p.x < vw / 2 !== across ? -60 : vw + 60, y: p.y + (across ? 120 : -40) };
    this.to = p;
    this.t0 = now;
    this.ms = Phaser.Math.Clamp(Math.hypot(p.x - this.from.x, p.y - this.from.y) * 1.7, 260, 820);
    this.shown = true;
    this.box.setVisible(true);
  }

  destroy(): void {
    this.box.destroy();
  }
}

/** Drifts and pulses; a few follow the child's line in a loose string. */
const FOLLOWERS = 3;
class Firefly implements Roamer {
  /** Where the tip has been (screen px), newest last, shared by all of them. */
  private static wake: Point[] = [];
  private readonly host: LifeHost;
  private readonly img: Phaser.GameObjects.Image;
  private readonly i: number;
  private home: Point | null = null;
  private readonly phase = rand(0, TAU);
  private readonly rate = rand(0.55, 0.95);
  /** 1 as the curtains part, fading: how brightly it answers. */
  private flare = 0;

  constructor(host: LifeHost, i: number) {
    this.host = host;
    this.i = i;
    const s = host.scene;
    this.img = s.add.image(-100, -100, creature(s, 'life-firefly')).setDepth(host.depth.glow).setAlpha(0);
    if (i === 0) Firefly.wake = [];
  }

  settle(): void {
    this.home = null;
    if (this.i === 0) Firefly.wake = [];
  }

  /** They light up together and spread out from the middle. */
  greet(): void {
    this.flare = 1;
    this.img.setPosition(this.host.vw() * rand(0.38, 0.62), this.host.vh() * rand(0.4, 0.66));
  }

  update(now: number, dt: number, tip: Tip | null, at: Point | null): void {
    const L = this.host.layout();
    this.img.setVisible(!this.host.reduced());
    if (this.host.reduced()) return;
    if (!this.home) {
      // Most keep to the meadow around the maze, a few hang over its grass.
      const b = L?.board;
      const p = b && this.i % 3 === 2 ? { x: rand(b.x, b.x + b.w), y: rand(b.y, b.y + b.h) } : freeSpot(this.host, 14);
      this.home = p ?? { x: rand(0, this.host.vw()), y: rand(0, this.host.vh()) };
      if (this.img.x < -50) this.img.setPosition(this.home.x, this.home.y);
    }
    const wake = Firefly.wake;
    if (this.i === 0 && at) {
      const end = wake[wake.length - 1];
      if (!end || Math.hypot(end.x - at.x, end.y - at.y) > 9) wake.push({ ...at });
      if (wake.length > 60) wake.shift();
    }
    const t = now / 1000;
    const following = this.i < FOLLOWERS && !!tip && now - tip.movedAt < 2600 && wake.length > 2;
    const spot = following ? (wake[Math.max(0, wake.length - 1 - (this.i + 1) * 4)] as Point) : this.home;
    const sway = following ? 11 : 26;
    const x = spot.x + Math.sin(t * this.rate + this.phase) * sway + Math.sin(t * this.rate * 2.3 + this.phase * 2) * sway * 0.35;
    const y = spot.y + Math.cos(t * this.rate * 1.2 + this.phase) * sway * 0.8;
    const k = ease(dt, following ? 0.2 + this.i * 0.05 : 1.1);
    this.img.setPosition(this.img.x + (x - this.img.x) * k, this.img.y + (y - this.img.y) * k);
    // A slow glow of its own, never quite dark while it follows.
    const pulse = 0.5 + 0.5 * Math.sin(t * this.rate * 2.6 + this.phase * 3);
    this.flare *= Math.exp(-dt / 1.6);
    const want = Math.max(this.flare, following ? 0.4 + 0.25 * pulse : 0.18 + 0.82 * pulse * pulse);
    this.img.setAlpha(this.img.alpha + (want - this.img.alpha) * ease(dt, 0.2));
    const size = Phaser.Math.Clamp(Math.min(this.host.vw(), this.host.vh()) * 0.05, 26, 44) * (0.8 + (this.i % 4) * 0.1) * (1 + 1.1 * this.flare);
    this.img.setDisplaySize(size, size);
  }

  destroy(): void {
    this.img.destroy();
  }
}

/** A dandelion's seed on the warm air, crossing behind the board from left to right. */
class Fluff implements Roamer {
  private readonly host: LifeHost;
  private readonly img: Phaser.GameObjects.Image | null;
  private x: number;
  private y: number;
  private readonly speed = rand(9, 17);
  private readonly phase = rand(0, TAU);
  private readonly size = rand(0.8, 1.2);
  private gust = 0;

  constructor(host: LifeHost, i: number, of: number) {
    this.host = host;
    const s = host.scene;
    this.img = s.textures.exists(RIG_ATLAS_KEY) ? s.add.image(0, 0, RIG_ATLAS_KEY, 'dandelion/seed').setDepth(host.depth.air) : null;
    // The frame keeps its place on the dandelion's canvas: turn it about the seed itself.
    this.img?.setOrigin(0.76, 0.2);
    this.x = ((i + rand(0.2, 0.8)) / of) * host.vw();
    this.y = rand(0.08, 0.8) * host.vh();
  }

  settle(): void {}

  /** The air the curtains push sends it on its way. */
  greet(): void {
    this.gust = 1;
  }

  update(now: number, dt: number): void {
    const img = this.img;
    if (!img) return;
    img.setVisible(!this.host.reduced());
    const t = now / 1000 + this.phase;
    this.gust *= Math.exp(-dt / 0.9);
    this.x += this.speed * (1 + 0.6 * Math.sin(t * 0.31) + 14 * this.gust) * dt;
    this.y -= 46 * this.gust * dt;
    if (this.x > this.host.vw() + 40) {
      this.x = -40;
      this.y = rand(0.08, 0.8) * this.host.vh();
    }
    const px = Phaser.Math.Clamp(Math.min(this.host.vw(), this.host.vh()) * 0.2, 84, 150) * this.size;
    img.setPosition(this.x, this.y + Math.sin(t * 0.6) * 22).setAngle(16 * Math.sin(t * 0.8)).setScale(px / 257).setAlpha(0.92);
  }

  destroy(): void {
    this.img?.destroy();
  }
}
