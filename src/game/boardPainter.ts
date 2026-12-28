/**
 * Paints the static maze board into an offscreen canvas (DEVELOPMENT_PLAN.md §5).
 *
 * Gameplay geometry is never taken from art: corridors are the exact capsule
 * union from the validated graph. Walls are a continuous code-rendered fill,
 * decorated with painted stamps clipped away from every corridor, so a stamp
 * can never imply a false opening. Decoration uses its own seeded stream, so
 * art changes never alter routes. How it looks (hedge, water, grass, stone) is
 * data: a world's `board` in worlds.ts.
 */
import { distToSegment } from '../domain/geometry';
import { CORRIDOR_RADIUS, FRAME_MARGIN, WALL_ROUNDING, innerCorners, nodePos } from '../domain/maze';
import { createRng, type Rng } from '../domain/rng';
import type { Maze, Point } from '../domain/types';
import type { ArtRole, BoardLook, StampRule } from './worlds';

export type ArtImage = HTMLImageElement | HTMLCanvasElement | ImageBitmap;
/** A world's pictures; one that is missing is painted as a flat fill. */
export type BoardImages = Partial<Record<ArtRole, ArtImage | null>>;

/** A stamp the scene draws as its own sprite (worldLife.ts), in cells. */
export interface LiveStamp {
  art: ArtRole;
  opens?: ArtRole;
  x: number;
  y: number;
  size: number;
  turn: number;
}

export interface PaintedBoard {
  canvas: HTMLCanvasElement;
  /** Logical coordinate of the canvas's top-left corner. */
  origin: Point;
  /** Device pixels per logical unit used for painting. */
  scale: number;
  /** Logical size of the canvas. */
  size: { w: number; h: number };
  live: LiveStamp[];
  /** Where the lizards bask and hide. */
  runs: RimRun[];
}

export const CLEARING_RADIUS = 0.4;
const MAX_TEXTURE = 2048;

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return g;
}

function roundRectPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Stroke every corridor centre-line (plus the clearing) with the current style. */
function corridorPath(g: CanvasRenderingContext2D, maze: Maze, toPx: (p: Point) => Point): void {
  g.beginPath();
  for (const c of maze.corridors) {
    const a = toPx(nodePos(maze, c.from));
    const b = toPx(nodePos(maze, c.to));
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
  }
}

/**
 * The rounding wedges at every inside corner of the walkable space: the square
 * between the corner and the fillet circle, minus that circle. Cutting these
 * out of the hedge rounds its sharp outside corners. `r` is the corridor
 * half-width used for this layer, `f` the rounding radius; the circle centre
 * node + (r + f)(a + b) stays the same for the darker rim (r + d, f − d).
 * `overlap` pushes the straight sides that much into the corridors (already
 * cut away), so two anti-aliased edges never meet and leave a faint seam.
 */
function filletPath(g: CanvasRenderingContext2D, maze: Maze, toPx: (p: Point) => Point, scale: number, r: number, f: number, overlap = 0): void {
  g.beginPath();
  const at = (node: Point, a: Point, b: Point, ka: number, kb: number): Point => toPx({ x: node.x + ka * a.x + kb * b.x, y: node.y + ka * a.y + kb * b.y });
  for (const { node, a, b } of innerCorners(maze)) {
    const e = r - overlap;
    const start = at(node, a, b, e, e);
    const q1 = at(node, a, b, r + f, e);
    const p1 = at(node, a, b, r + f, r);
    const q2 = at(node, a, b, e, r + f);
    const o = at(node, a, b, r + f, r + f);
    const t1 = Math.atan2(-b.y, -b.x);
    const t2 = Math.atan2(-a.y, -a.x);
    const turn = Math.atan2(Math.sin(t2 - t1), Math.cos(t2 - t1));
    g.moveTo(start.x, start.y);
    g.lineTo(q1.x, q1.y);
    g.lineTo(p1.x, p1.y);
    g.arc(o.x, o.y, f * scale, t1, t2, turn < 0);
    g.lineTo(q2.x, q2.y);
    g.closePath();
  }
}

/** Three-toed dino footprint, pointing along `angle`. */
export function footprint(g: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(angle + Math.PI / 2);
  g.beginPath();
  g.ellipse(0, size * 0.18, size * 0.28, size * 0.32, 0, 0, Math.PI * 2);
  g.fill();
  for (const [dx, rot] of [
    [-0.32, -0.45],
    [0, 0],
    [0.32, 0.45],
  ] as const) {
    g.save();
    g.translate(dx * size, -size * 0.22);
    g.rotate(rot);
    g.beginPath();
    g.ellipse(0, -size * 0.14, size * 0.1, size * 0.24, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  g.restore();
}

interface CorridorSeg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

interface SpatialCorridors {
  cols: number;
  rows: number;
  buckets: CorridorSeg[][];
  all: CorridorSeg[];
}

const spatialCache = new WeakMap<Maze, SpatialCorridors>();

function spatialOf(maze: Maze): SpatialCorridors {
  let sp = spatialCache.get(maze);
  if (sp) return sp;
  const cols = maze.width + 2;
  const rows = maze.height + 2;
  const buckets: CorridorSeg[][] = Array.from({ length: cols * rows }, () => []);
  const all: CorridorSeg[] = [];
  for (const c of maze.corridors) {
    const a = nodePos(maze, c.from);
    const b = nodePos(maze, c.to);
    const seg: CorridorSeg = { ax: a.x, ay: a.y, bx: b.x, by: b.y };
    all.push(seg);
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x)) + 1 - 1);
    const x1 = Math.min(cols - 1, Math.floor(Math.max(a.x, b.x)) + 1 + 1);
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y)) + 1 - 1);
    const y1 = Math.min(rows - 1, Math.floor(Math.max(a.y, b.y)) + 1 + 1);
    for (let y = y0; y <= y1; y++) {
      const row = y * cols;
      for (let x = x0; x <= x1; x++) buckets[row + x]!.push(seg);
    }
  }
  sp = { cols, rows, buckets, all };
  spatialCache.set(maze, sp);
  return sp;
}

function distSegScalar(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const len2 = vx * vx + vy * vy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * vx + (py - ay) * vy) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function wallRoomXY(maze: Maze, px: number, py: number): number {
  const sp = spatialOf(maze);
  let d = Math.hypot(px - maze.goal.center.x, py - maze.goal.center.y) - CLEARING_RADIUS;
  const ix = Math.max(0, Math.min(sp.cols - 1, Math.floor(px) + 1));
  const iy = Math.max(0, Math.min(sp.rows - 1, Math.floor(py) + 1));
  const list = sp.buckets[iy * sp.cols + ix]!;
  for (let i = 0; i < list.length; i++) {
    const s = list[i]!;
    const v = distSegScalar(px, py, s.ax, s.ay, s.bx, s.by) - CORRIDOR_RADIUS;
    if (v < d) d = v;
  }
  const edge = Math.min(px + FRAME_MARGIN, py + FRAME_MARGIN, maze.width + FRAME_MARGIN - px, maze.height + FRAME_MARGIN - py);
  if (d < edge && d > 1 - CORRIDOR_RADIUS) {
    // Fallback if a point lies far from any local corridor bucket (keeps result 100% exact).
    for (let i = 0; i < sp.all.length; i++) {
      const s = sp.all[i]!;
      const v = distSegScalar(px, py, s.ax, s.ay, s.bx, s.by) - CORRIDOR_RADIUS;
      if (v < d) d = v;
    }
  }
  return d < edge ? d : edge;
}

/** Room around a point on the wall: how far it is from the nearest path and from the block's edge (cells). */
export function wallRoom(maze: Maze, p: Point): number {
  return wallRoomXY(maze, p.x, p.y);
}

/** A sprig's foot, from the middle of the path. */
const ROOT = CORRIDOR_RADIUS + 0.045;

/** Where a sprig grows (cells) and which way it points: out of the hedge, over the path, toward the middle of its cell. */
export interface SprigSpot {
  x: number;
  y: number;
  angle: number;
  leaves: number;
}

/** A share of the path's straight sides, the same ones for the same maze; none by the treasure or at the way in. */
export function sprigSpots(maze: Maze, share: number): SprigSpot[] {
  const dice = createRng(`${maze.seed}|${maze.layoutHash}`, 'sprigs');
  const out: Array<SprigSpot & { roll: number }> = [];
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      for (let side = 0; side < 4; side++) {
        const [roll, along, turn, more] = [dice.next(), dice.range(-0.3, 0.3), dice.range(0.5, 0.95), dice.next()];
        const [dx, dy] = [Math.round(Math.cos((side * Math.PI) / 2)), Math.round(Math.sin((side * Math.PI) / 2))];
        const at = { x: x + 0.5 + dx * ROOT - dy * along, y: y + 0.5 + dy * ROOT + dx * along };
        // On the wall, just behind a straight edge of it (not in a rounded corner, not where the way goes on).
        if (Math.abs(wallRoom(maze, at) - (ROOT - CORRIDOR_RADIUS)) > 0.01) continue;
        if ([maze.goal.center, maze.entrance.outside].some((p) => Math.hypot(p.x - at.x, p.y - at.y) < 1.1)) continue;
        out.push({ roll, ...at, angle: Math.atan2(-dy, -dx) + (along > 0 ? turn : -turn), leaves: more < 0.45 ? 2 : more < 0.6 ? 3 : 1 });
      }
    }
  }
  // Every maze its share, a small one too: the lowest rolls.
  return out.sort((a, b) => a.roll - b.roll).slice(0, Math.round(share * out.length));
}

/** Middle of the thick band around the block: where stamps on its rim stand. */
const RIM = (FRAME_MARGIN - (0.5 - CORRIDOR_RADIUS)) / 2;

/** Spots for whole stamps: the lattice points and the walls between them, those on the rim in its middle. */
function wallSpots(maze: Maze): Point[] {
  const out: Point[] = [];
  const rim = (v: number, max: number): number => (v === 0 ? -RIM : v === max ? max + RIM : v);
  for (let y = 0; y <= maze.height; y += 0.5) {
    for (let x = 0; x <= maze.width; x += 0.5) {
      // A cell's middle is always path.
      if (x % 1 !== 0 && y % 1 !== 0) continue;
      out.push({ x: rim(x, maze.width), y: rim(y, maze.height) });
    }
  }
  return out;
}

export function paintBoard(maze: Maze, look: BoardLook, images: BoardImages, pitchCss: number, dpr: number): PaintedBoard {
  const margin = 1.3; // logical room for shadow, stub and start pad
  const origin = { x: -FRAME_MARGIN - margin, y: -FRAME_MARGIN - margin };
  const size = { w: maze.width + 2 * (FRAME_MARGIN + margin), h: maze.height + 2 * (FRAME_MARGIN + margin) };
  let scale = pitchCss * Math.min(2, Math.max(1, dpr));
  scale = Math.min(scale, MAX_TEXTURE / size.w, MAX_TEXTURE / size.h);
  const W = Math.round(size.w * scale);
  const H = Math.round(size.h * scale);
  const toPx = (p: Point): Point => ({ x: (p.x - origin.x) * scale, y: (p.y - origin.y) * scale });
  const u = (v: number): number => v * scale;
  const rng = createRng(`${maze.seed}|${maze.layoutHash}`, 'decor');

  const frame = { x: u(margin), y: u(margin), w: u(maze.width + 2 * FRAME_MARGIN), h: u(maze.height + 2 * FRAME_MARGIN) };
  const corridorWidth = u(2 * CORRIDOR_RADIUS);
  const center = toPx(maze.goal.center);

  // --- Hedge layer: continuous wall fill + foliage, corridors cut out exactly.
  const hedge = makeCanvas(W, H);
  const hg = ctx2d(hedge);
  roundRectPath(hg, frame.x, frame.y, frame.w, frame.h, u(0.42));
  const base = hg.createLinearGradient(frame.x, frame.y, frame.x + frame.w, frame.y + frame.h);
  base.addColorStop(0, look.base[0]);
  base.addColorStop(1, look.base[1]);
  hg.fillStyle = base;
  hg.fill();
  hg.save();
  roundRectPath(hg, frame.x, frame.y, frame.w, frame.h, u(0.42));
  hg.clip();
  const material = images.wall ? hg.createPattern(images.wall, 'repeat') : null;
  if (material && images.wall) {
    const k = u(look.tile) / images.wall.width;
    material.setTransform(new DOMMatrix([k, 0, 0, k, frame.x, frame.y]));
    hg.fillStyle = material;
    hg.fillRect(frame.x, frame.y, frame.w, frame.h);
  }
  if (look.tone) {
    hg.fillStyle = look.tone;
    hg.fillRect(frame.x, frame.y, frame.w, frame.h);
  }
  const live: LiveStamp[] = [];
  const runs = rimRuns(maze, look.lizards ?? 0, rng);
  const stamp = (rule: StampRule, p: Point, s: number, turn: number, alpha: number, square: boolean): void => {
    const at = toPx(p);
    const img = images[rule.art];
    const side = u(s);
    hg.save();
    hg.translate(at.x, at.y);
    hg.rotate(turn);
    hg.globalAlpha = alpha;
    if (img) hg.drawImage(img, -side / 2, -side / 2, side, square ? side : (side * img.height) / img.width);
    else flatStamp(hg, look, rule, side);
    hg.restore();
  };
  if (look.cover) {
    const { rules, step, jitter, alpha } = look.cover;
    for (let y = -FRAME_MARGIN - 0.2; y < maze.height + FRAME_MARGIN + 0.2; y += step) {
      for (let x = -FRAME_MARGIN - 0.2; x < maze.width + FRAME_MARGIN + 0.2; x += step) {
        const rule = pickRule(rules, rng.next());
        if (!rule) continue;
        const s = rng.range(...rule.size);
        const p = { x: x + rng.range(-jitter, jitter), y: y + rng.range(-jitter, jitter) };
        const turn = rng.range(...rule.turn);
        stamp(rule, p, s, turn, rng.range(...alpha), true);
      }
    }
  }
  if (look.stack) {
    const { rules, step, jitter, stretch } = look.stack;
    const sprites = new Map<string, HTMLCanvasElement>();
    let row = 0;
    for (let y = -FRAME_MARGIN - 0.1; y < maze.height + FRAME_MARGIN + 0.3; y += step * 0.8, row++) {
      for (let x = -FRAME_MARGIN - (row % 2 ? step / 2 : 0); x < maze.width + FRAME_MARGIN + 0.3; x += step) {
        const rule = pickRule(rules, rng.next());
        if (!rule) continue;
        const s = rng.range(...rule.size);
        const turn = rng.range(...rule.turn);
        const p = { x: x + rng.range(-jitter, jitter), y: y + rng.range(-jitter, jitter) };
        const tone = rule.tones?.[rng.int(rule.tones.length)];
        const [sx, sy] = [rng.range(...stretch), rng.range(...stretch)];
        const img = images[rule.art];
        if (!img || !tone) {
          stamp(rule, p, s, turn, 1, false);
          continue;
        }
        const key = `${rule.art} ${tone}`;
        let sprite = sprites.get(key);
        if (!sprite) sprites.set(key, (sprite = tonedStamp(img, tone, u(rule.size[1]))));
        // The sprite has a margin for its shadow (TONED_PAD on each side).
        const at = toPx(p);
        const w = u(s) * (1 + 2 * TONED_PAD);
        const h = (w * sprite.height) / sprite.width;
        hg.save();
        hg.translate(at.x, at.y);
        hg.rotate(turn);
        hg.drawImage(sprite, (-w * sx) / 2, (-h * sy) / 2, w * sx, h * sy);
        hg.restore();
      }
    }
  }
  if (look.accents.fit) fitAccents(maze, look, images, rng, runs, (rule, p, s, turn) => {
    if (rule.live) live.push({ art: rule.art, x: p.x, y: p.y, size: s, turn, ...(rule.opens ? { opens: rule.opens } : {}) });
    else stamp(rule, p, s, turn, 1, false);
  });
  else {
    // Accents on hedge lattice points (the thickest hedge spots).
    for (let gy = 0; gy <= maze.height; gy++) {
      for (let gx = 0; gx <= maze.width; gx++) {
        const rule = pickRule(look.accents.rules, rng.next());
        if (!rule) continue;
        const s = rng.range(...rule.size);
        const p = { x: gx + rng.range(-0.05, 0.05), y: gy + rng.range(-0.05, 0.05) };
        stamp(rule, p, s, rng.range(...rule.turn), 1, false);
      }
    }
  }
  // Soft top-left light across the hedge mass.
  const light = hg.createLinearGradient(frame.x, frame.y, frame.x + frame.w, frame.y + frame.h);
  for (const [at, color] of look.light) light.addColorStop(at, color);
  hg.fillStyle = light;
  hg.fillRect(frame.x, frame.y, frame.w, frame.h);
  hg.restore();
  // Lines along the paths (the jungle's one dark rim, a shore, a crevice), then cut corridors out exactly.
  hg.lineCap = 'round';
  hg.lineJoin = 'round';
  const line = (grow: number, color: string): void => {
    hg.strokeStyle = color;
    hg.lineWidth = corridorWidth + u(2 * grow);
    corridorPath(hg, maze, toPx);
    hg.stroke();
    // Rounded hedge corners (the line follows the same rounding, `grow` wider).
    hg.fillStyle = color;
    filletPath(hg, maze, toPx, scale, CORRIDOR_RADIUS + grow, WALL_ROUNDING - grow);
    hg.fill();
    hg.beginPath();
    hg.arc(center.x, center.y, u(CLEARING_RADIUS + grow), 0, Math.PI * 2);
    hg.fillStyle = color;
    hg.fill();
  };
  hg.save();
  if (look.stubRim) {
    line(0.03, look.stubRim);
    // The block's own lines stop at its edge.
    roundRectPath(hg, frame.x, frame.y, frame.w, frame.h, u(0.42));
    hg.clip();
  }
  if (look.frame) {
    hg.strokeStyle = look.frame.color;
    hg.lineWidth = u(2 * look.frame.width);
    roundRectPath(hg, frame.x, frame.y, frame.w, frame.h, u(0.42));
    hg.stroke();
  }
  if (look.relief.kind === 'sunken') {
    // The sand stands above the water: it throws its shadow down-right onto it.
    hg.save();
    roundRectPath(hg, frame.x, frame.y, frame.w, frame.h, u(0.42));
    hg.clip();
    hg.shadowColor = look.relief.shade;
    hg.shadowBlur = u(0.1);
    hg.shadowOffsetX = u(0.05);
    hg.shadowOffsetY = u(0.09);
    line(look.edge[0]?.grow ?? 0, look.edge[0]?.color ?? '#000');
    hg.restore();
  }
  const [shelf, foamLine] = look.edge;
  if (look.dabs && shelf) {
    // Shallow water, then foam, both along one uneven wave.
    const wave = unevenness(rng);
    hg.save();
    // A hair inside the block, so no dab shows through the shore's soft edge.
    const hair = u(0.012);
    roundRectPath(hg, frame.x + hair, frame.y + hair, frame.w - 2 * hair, frame.h - 2 * hair, u(0.42) - hair);
    hg.clip();
    for (const [color, more] of [[shelf.color, 0.024], [look.dabs.color, 0]] as const) {
      paintDabs(hg, maze, look.dabs, toPx, u, wave, color, more);
      dabFrame(hg, look.dabs, frame, u, wave, color, more);
    }
    hg.restore();
  }
  look.edge.forEach((e, i) => {
    if (look.dabs && i === 0) return;
    line(e.grow, e.color);
    // The pool's own shore, the same lines around its outside.
    if (look.relief.kind !== 'sunken') return;
    hg.strokeStyle = e.color;
    hg.lineWidth = u(2 * (e === foamLine ? e.grow : e.grow * 0.8));
    roundRectPath(hg, frame.x, frame.y, frame.w, frame.h, u(0.42));
    hg.stroke();
  });
  hg.restore();
  hg.globalCompositeOperation = 'destination-out';
  hg.strokeStyle = '#000';
  hg.lineWidth = corridorWidth;
  corridorPath(hg, maze, toPx);
  hg.stroke();
  hg.fillStyle = '#000';
  filletPath(hg, maze, toPx, scale, CORRIDOR_RADIUS, WALL_ROUNDING, 0.04);
  hg.fill();
  hg.beginPath();
  hg.arc(center.x, center.y, u(CLEARING_RADIUS), 0, Math.PI * 2);
  hg.fill();
  hg.globalCompositeOperation = 'source-over';

  // --- Main canvas
  const out = makeCanvas(W, H);
  const g = ctx2d(out);

  // Ground drop shadow under the whole hedge block.
  const ground = images.ground;
  if (look.relief.kind === 'raised') {
    g.save();
    g.shadowColor = look.relief.block;
    g.shadowBlur = u(0.3);
    g.shadowOffsetX = u(0.06);
    g.shadowOffsetY = u(0.12);
    roundRectPath(g, frame.x, frame.y, frame.w, frame.h, u(0.42));
    g.fillStyle = look.path;
    g.fill();
    g.restore();
  } else paintBank(g, look, look.relief, ground ?? null, frame, u, rng);

  // Sand: ground plate scaled over the frame, plus the entrance stub outside it.
  g.save();
  roundRectPath(g, frame.x, frame.y, frame.w, frame.h, u(0.42));
  g.clip();
  if (ground) {
    const groundScale = Math.max(frame.w / ground.width, frame.h / ground.height);
    g.drawImage(ground, frame.x, frame.y, ground.width * groundScale, ground.height * groundScale);
  }
  // Lighten paths slightly toward cream for calm, readable corridors.
  g.fillStyle = look.wash;
  g.fillRect(frame.x, frame.y, frame.w, frame.h);
  g.restore();
  const stubA = toPx(maze.entrance.outside);
  const stubB = toPx(nodePos(maze, maze.entrance.insideCell));
  const pattern = ground ? g.createPattern(ground, 'repeat') : null;
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = pattern ?? look.path;
  g.lineWidth = corridorWidth;
  g.beginPath();
  g.moveTo(stubA.x, stubA.y);
  g.lineTo(stubB.x, stubB.y);
  g.stroke();
  g.strokeStyle = look.wash;
  g.stroke();
  g.restore();

  // Hedges cast a soft shadow down-right onto the sand (light from upper left).
  if (look.relief.kind === 'raised') {
    g.save();
    g.shadowColor = look.relief.wall;
    g.shadowBlur = u(0.12);
    g.shadowOffsetX = W + u(0.05);
    g.shadowOffsetY = u(0.08);
    g.drawImage(hedge, -W, 0);
    g.restore();
  }

  // Clearing: warm glow and a ring of pebbles around the treasure spot.
  const glow = g.createRadialGradient(center.x, center.y, 0, center.x, center.y, u(CLEARING_RADIUS));
  glow.addColorStop(0, look.clearing.glow[0]);
  glow.addColorStop(0.7, look.clearing.glow[1]);
  glow.addColorStop(1, look.clearing.glow[2]);
  g.fillStyle = glow;
  g.beginPath();
  g.arc(center.x, center.y, u(CLEARING_RADIUS), 0, Math.PI * 2);
  g.fill();
  const pebbles = 16;
  for (let i = 0; i < pebbles; i++) {
    const a = (i / pebbles) * Math.PI * 2 + rng.range(-0.08, 0.08);
    const r = u(CLEARING_RADIUS - 0.05);
    const px = center.x + Math.cos(a) * r;
    const py = center.y + Math.sin(a) * r;
    // Leave the opening toward the single entry corridor clear of pebbles.
    const entry = maze.cells[maze.goal.cellId]?.neighbors[0];
    if (entry !== undefined) {
      const e = toPx(nodePos(maze, entry));
      const ea = Math.atan2(e.y - center.y, e.x - center.x);
      const diff = Math.atan2(Math.sin(a - ea), Math.cos(a - ea));
      if (Math.abs(diff) < 0.75) continue;
    }
    const [pr, pg, pb] = look.clearing.pebble;
    g.fillStyle = `rgba(${pr + rng.int(30)}, ${pg + rng.int(25)}, ${pb + rng.int(25)}, 0.95)`;
    g.beginPath();
    g.ellipse(px, py, u(0.035), u(0.026), a, 0, Math.PI * 2);
    g.fill();
  }

  // Hedges on top.
  g.drawImage(hedge, 0, 0);

  // Entrance: dino footprints walking in from the start pad.
  const dir = Math.atan2(stubB.y - stubA.y, stubB.x - stubA.x);
  g.fillStyle = look.prints;
  const nx = -Math.sin(dir);
  const ny = Math.cos(dir);
  for (let i = 0; i < 3; i++) {
    const t = 0.16 + i * 0.22;
    const side = i % 2 === 0 ? 1 : -1;
    const fx = stubA.x + (stubB.x - stubA.x) * t + nx * side * u(0.08);
    const fy = stubA.y + (stubB.y - stubA.y) * t + ny * side * u(0.08);
    footprint(g, fx, fy, u(0.17), dir);
  }

  return { canvas: out, origin, scale, size, live, runs };
}

/** Nose to tail (cells): a lizard fits across the rim with room to spare. */
export const LIZARD = 1.12;

/** A stretch of the block's rim kept for a lizard: it basks at `home`, its burrow is at `hole`; between `from` and `to` nothing stands. */
export interface RimRun {
  home: Point;
  hole: Point;
  from: Point;
  to: Point;
}

/**
 * Where the lizards live. The first beside the way to the treasure, so a
 * solved maze meets its lizard; the others on other sides. None so close to
 * the entrance that the first touch would send it away unseen.
 */
export function rimRuns(maze: Maze, count: number, rng: Rng): RimRun[] {
  if (!count) return [];
  const { width: W, height: H } = maze;
  const way = maze.metrics.solution.map((n) => nodePos(maze, n));
  const sides = [
    { at: (k: number): Point => ({ x: k, y: -RIM }), reach: W },
    { at: (k: number): Point => ({ x: k, y: H + RIM }), reach: W },
    { at: (k: number): Point => ({ x: -RIM, y: k }), reach: H },
    { at: (k: number): Point => ({ x: W + RIM, y: k }), reach: H },
  ];
  const all: Array<RimRun & { side: number; onWay: boolean }> = [];
  sides.forEach(({ at, reach: end }, side) => {
    for (let home = 0.6; home <= end - 0.6; home += 0.2) {
      for (const reach of [-2.6, 2.6, -2, 2]) {
        const hole = home + reach;
        if (hole < 0.5 || hole > end - 0.5) continue;
        const dir = Math.sign(reach);
        // From the tail of the basking lizard to the back of its burrow.
        const a = at(home - dir * LIZARD * 0.5);
        const b = at(hole + dir * 0.3);
        const h = at(home);
        const door = maze.entrance.outside;
        if (Math.hypot(door.x - h.x, door.y - h.y) < 2.6 || distToSegment(door, a, b) < 1.1) continue;
        all.push({ home: h, hole: at(hole), from: a, to: b, side, onWay: way.some((p) => Math.hypot(p.x - h.x, p.y - h.y) < 0.9) });
      }
    }
  });
  const out: typeof all = [];
  for (let i = 0; i < count; i++) {
    const free = all.filter((r) => out.every((o) => o.side !== r.side));
    const best = i === 0 ? free.filter((r) => r.onWay) : [];
    const pool = best.length ? best : free;
    if (pool.length) out.push(pool[rng.int(pool.length)]!);
  }
  return out;
}

/** The rule whose share of the roll `v` falls in. */
function pickRule(rules: readonly StampRule[], v: number): StampRule | undefined {
  return rules.find((r) => v < r.upTo);
}

/** Accents that stand whole on the wall: each as large as its rule and the room allow, or not at all. */
export function fitAccents(maze: Maze, look: BoardLook, images: BoardImages, rng: Rng, runs: readonly RimRun[], put: (rule: StampRule, p: Point, size: number, turn: number) => void): void {
  const fit = look.accents.fit;
  if (!fit) return;
  const taken: Point[] = [];
  for (const spot of wallSpots(maze)) {
    const rule = pickRule(look.accents.rules, rng.next());
    const want = rng.range(0, 1);
    const turn = rng.range(0, 1);
    if (!rule || runs.some((r) => distToSegment(spot, r.from, r.to) < 0.42) || taken.some((q) => Math.hypot(q.x - spot.x, q.y - spot.y) < fit.apart)) continue;
    const img = images[rule.art];
    const minW = rule.size[0] * 0.8;
    const size = roomFor(maze, spot, Math.min(rule.size[0] + want * (rule.size[1] - rule.size[0]), fit.share * 2 * wallRoomXY(maze, spot.x, spot.y) * (img ? Math.max(1, img.width / img.height) : 1)), img ? img.height / img.width : 1, fit.shore, minW);
    if (size < minW) continue;
    taken.push(spot);
    put(rule, spot, size, rule.turn[0] + turn * (rule.turn[1] - rule.turn[0]));
  }
}

const ELLIPSE_16: ReadonlyArray<readonly [number, number]> = Array.from({ length: 16 }, (_, i) => {
  const t = (i / 16) * Math.PI * 2;
  return [Math.cos(t) * 0.5, Math.sin(t) * 0.5] as const;
});

function ellipseClear(maze: Maze, ax: number, ay: number, w: number, aspect: number, shore: number): boolean {
  const h = w * aspect;
  for (let i = 0; i < 16; i++) {
    const [cx, cy] = ELLIPSE_16[i]!;
    if (wallRoomXY(maze, ax + cx * w, ay + cy * h) < shore) return false;
  }
  return true;
}

/** The widest a stamp can be here, up to `want` cells, with its whole outline (an ellipse, `aspect` = height / width) on the wall. */
function roomFor(maze: Maze, at: Point, want: number, aspect: number, shore: number, minW = 0.1): number {
  const floor = Math.max(0.1, minW);
  if (want < floor) return 0;
  if (ellipseClear(maze, at.x, at.y, want, aspect, shore)) return want;
  // Early-out: if even the smallest acceptable width does not fit, skip the linear descent.
  const steps = Math.floor((want - floor) / 0.02);
  if (steps <= 0 || !ellipseClear(maze, at.x, at.y, want - steps * 0.02, aspect, shore)) return 0;
  for (let k = 1; k <= steps; k++) {
    const w = want - k * 0.02;
    if (ellipseClear(maze, at.x, at.y, w, aspect, shore)) return w;
  }
  return 0;
}

/** A stamp whose picture is not here yet: a plain disc in the palette. */
function flatStamp(g: CanvasRenderingContext2D, look: BoardLook, rule: StampRule, side: number): void {
  g.fillStyle = rule.art === 'stampA' ? look.edge[0]?.color ?? look.base[0] : look.base[0];
  g.beginPath();
  g.ellipse(0, 0, side * 0.42, side * 0.36, 0, 0, Math.PI * 2);
  g.fill();
}

/** Room around a toned stamp for its shadow (share of its width, each side). */
const TONED_PAD = 0.1;

/** A stamp in one tone with a soft shadow under it, at the size it is used. */
function tonedStamp(img: ArtImage, tone: string, side: number): HTMLCanvasElement {
  const h = (side * img.height) / img.width;
  const pad = side * TONED_PAD;
  const plain = makeCanvas(side, h);
  const p = ctx2d(plain);
  p.imageSmoothingQuality = 'high';
  p.drawImage(img, 0, 0, side, h);
  p.globalCompositeOperation = 'source-atop';
  p.fillStyle = tone;
  p.fillRect(0, 0, side, h);
  const out = makeCanvas(side + 2 * pad, h + 2 * pad);
  const g = ctx2d(out);
  g.shadowColor = 'rgba(58, 16, 8, 0.7)';
  g.shadowBlur = pad * 0.8;
  g.shadowOffsetX = pad * 0.25;
  g.shadowOffsetY = pad * 0.45;
  g.drawImage(plain, pad, pad);
  return out;
}

type Box = { x: number; y: number; w: number; h: number };

/** A slow, uneven wave along a line, −1..1 (three sines that never line up). */
function unevenness(rng: Rng): (d: number) => number {
  const [a, b, c] = [rng.range(0, 6.3), rng.range(0, 6.3), rng.range(0, 6.3)];
  return (d) => (Math.sin(d * 4.3 + a) + 0.9 * Math.sin(d * 9.1 + b) + 0.7 * Math.sin(d * 16.7 + c)) / 2.6;
}

/** The sand a pool lies in: an uneven bank with a wet line where it ends, soft on the ground around it. */
function paintBank(g: CanvasRenderingContext2D, look: BoardLook, relief: { bank: number; shore: string }, ground: ArtImage | null, frame: Box, u: (v: number) => number, rng: Rng): void {
  const wave = unevenness(rng);
  const outline = (grow: number): void => {
    const box = { x: frame.x - u(grow), y: frame.y - u(grow), w: frame.w + 2 * u(grow), h: frame.h + 2 * u(grow) };
    const r = u(0.42 + grow);
    const total = 2 * (box.w + box.h - 4 * r) + 2 * Math.PI * r;
    const n = Math.round(total / u(0.08));
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const p = roundRectPoint(box, r, (i / n) * total);
      // Fades out near the seam so the outline closes.
      const v = wave((i / n) * (total / u(1))) * Math.min(1, i / 12, (n - i) / 12);
      const c = { x: p.x - (frame.x + frame.w / 2), y: p.y - (frame.y + frame.h / 2) };
      const l = Math.hypot(c.x, c.y) || 1;
      g.lineTo(p.x + (c.x / l) * v * u(0.028), p.y + (c.y / l) * v * u(0.028));
    }
    g.closePath();
  };
  g.save();
  g.shadowColor = 'rgba(70, 50, 20, 0.4)';
  g.shadowBlur = u(0.16);
  g.shadowOffsetX = u(0.03);
  g.shadowOffsetY = u(0.06);
  outline(relief.bank);
  g.fillStyle = relief.shore;
  g.fill();
  g.restore();
  g.save();
  outline(relief.bank - 0.022);
  g.fillStyle = look.path;
  g.fill();
  g.clip();
  if (ground) g.drawImage(ground, frame.x - u(relief.bank), frame.y - u(relief.bank), frame.w + 2 * u(relief.bank), frame.h + 2 * u(relief.bank));
  g.fillStyle = look.wash;
  g.fillRect(frame.x - u(0.5), frame.y - u(0.5), frame.w + u(1), frame.h + u(1));
  g.restore();
}

/** Foam around the inside of a pool's outer edge. */
function dabFrame(g: CanvasRenderingContext2D, dabs: NonNullable<BoardLook['dabs']>, frame: Box, u: (v: number) => number, wave: (d: number) => number, color = dabs.color, more = 0): void {
  const inset = u(dabs.grow);
  const box = { x: frame.x + inset, y: frame.y + inset, w: frame.w - 2 * inset, h: frame.h - 2 * inset };
  const r = u(0.42) - inset;
  const total = 2 * (box.w + box.h - 4 * r) + 2 * Math.PI * r;
  const step = u(dabStep(dabs, more));
  const invU = 1 / u(1);
  g.fillStyle = color;
  g.beginPath();
  for (let d = 0; d < total; d += step) {
    const p = roundRectPoint(box, r, d);
    dabXY(g, p.x, p.y, u(foam(dabs, wave(d * invU)) + more));
  }
  g.fill();
}

/** Wider bands (`more` > 0) overlap heavily: a slightly wider step draws half as many arcs with the same silhouette. */
function dabStep(dabs: NonNullable<BoardLook['dabs']>, more: number): number {
  return more > 0 ? Math.max(dabs.step, Math.min(0.045, (dabs.size[0] + more) * 1.4)) : Math.max(dabs.step, 0.032);
}

/** One dab of a line that is filled as a whole (thousands of single fills took 200 ms). */
function dabXY(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.moveTo(x + r, y);
  g.arc(x, y, r, 0, Math.PI * 2);
}

/** Foam's width where the wave stands at `v` (−1..1). */
function foam(dabs: NonNullable<BoardLook['dabs']>, v: number): number {
  return dabs.size[0] + (dabs.size[1] - dabs.size[0]) * (0.5 + 0.5 * v);
}

/** The point `d` px along a rounded rectangle, clockwise from its top left straight. */
function roundRectPoint(f: { x: number; y: number; w: number; h: number }, r: number, d: number): Point {
  const sides: Array<[number, number, number, number, number]> = [
    // x, y of the straight's start, its direction, its length.
    [f.x + r, f.y, 1, 0, f.w - 2 * r],
    [f.x + f.w, f.y + r, 0, 1, f.h - 2 * r],
    [f.x + f.w - r, f.y + f.h, -1, 0, f.w - 2 * r],
    [f.x, f.y + f.h - r, 0, -1, f.h - 2 * r],
  ];
  const arc = (Math.PI / 2) * r;
  let left = d;
  for (const [x, y, dx, dy, len] of sides) {
    if (left <= len) return { x: x + dx * left, y: y + dy * left };
    left -= len;
    if (left <= arc) {
      // The corner after this straight turns clockwise around its centre.
      const ex = x + dx * len;
      const ey = y + dy * len;
      const cx = ex - dy * r;
      const cy = ey + dx * r;
      const a = Math.atan2(ey - cy, ex - cx) + left / r;
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
    }
    left -= arc;
  }
  return { x: f.x + r, y: f.y };
}

/** An uneven line of dabs along both sides of every path (what falls on a path is cut away after). */
function paintDabs(g: CanvasRenderingContext2D, maze: Maze, dabs: NonNullable<BoardLook['dabs']>, toPx: (p: Point) => Point, u: (v: number) => number, wave: (d: number) => number, color = dabs.color, more = 0): void {
  g.fillStyle = color;
  const ox = toPx({ x: 0, y: 0 });
  const scale = u(1);
  const step = dabStep(dabs, more);
  // The wave is read from the place, so two paths that meet share one line of foam.
  const put = (px: number, py: number): void => dabXY(g, ox.x + px * scale, ox.y + py * scale, (foam(dabs, wave(px * 1.3 + py * 1.7)) + more) * scale);
  g.beginPath();
  const r = CORRIDOR_RADIUS + dabs.grow;
  for (const c of maze.corridors) {
    const a = nodePos(maze, c.from);
    const b = nodePos(maze, c.to);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ex = (b.x - a.x) / len;
    const ey = (b.y - a.y) / len;
    const nx = -ey * r;
    const ny = ex * r;
    for (let d = 0; d <= len; d += step) {
      const mx = a.x + ex * d;
      const my = a.y + ey * d;
      put(mx + nx, my + ny);
      put(mx - nx, my - ny);
    }
  }
  // Round the ends of the paths and the clearing.
  const ring = (cx: number, cy: number, radius: number): void => {
    const n = Math.round((2 * Math.PI * radius) / step);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI;
      put(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    }
  };
  // Rounded corners of the wall: the same line, WALL_ROUNDING around their own centre.
  for (const { node, a, b } of innerCorners(maze)) {
    const o = CORRIDOR_RADIUS + WALL_ROUNDING;
    const cx = node.x + o * (a.x + b.x);
    const cy = node.y + o * (a.y + b.y);
    const n = Math.ceil(((Math.PI / 2) * WALL_ROUNDING) / step);
    const k = WALL_ROUNDING - dabs.grow;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * (Math.PI / 2);
      const cos = Math.cos(t);
      const sin = Math.sin(t);
      put(cx - k * (cos * a.x + sin * b.x), cy - k * (cos * a.y + sin * b.y));
    }
  }
  for (const cell of maze.cells) if (cell.neighbors.length === 1) ring(cell.x + 0.5, cell.y + 0.5, r);
  ring(maze.goal.center.x, maze.goal.center.y, CLEARING_RADIUS + dabs.grow);
  g.fill();
}
