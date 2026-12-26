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

export type ArtImage = CanvasImageSource & { width: number; height: number };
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

/** Room around a point on the wall: how far it is from the nearest path and from the block's edge (cells). */
export function wallRoom(maze: Maze, p: Point): number {
  let d = Math.hypot(p.x - maze.goal.center.x, p.y - maze.goal.center.y) - CLEARING_RADIUS;
  for (const c of maze.corridors) d = Math.min(d, distToSegment(p, nodePos(maze, c.from), nodePos(maze, c.to)) - CORRIDOR_RADIUS);
  return Math.min(d, p.x + FRAME_MARGIN, p.y + FRAME_MARGIN, maze.width + FRAME_MARGIN - p.x, maze.height + FRAME_MARGIN - p.y);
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
  if (look.accents.fit) fitAccents(maze, look, rng, (rule, p, s, turn) => {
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
    // The block's own lines stop at its edge (a shore reaches a little further out).
    const out = look.relief.kind === 'sunken' ? u(SHORE) : 0;
    roundRectPath(hg, frame.x - out, frame.y - out, frame.w + 2 * out, frame.h + 2 * out, u(0.42) + out);
    hg.clip();
  }
  if (look.relief.kind === 'sunken') paintShore(hg, look, frame, u, rng);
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
  look.edge.forEach((e, i) => {
    if (look.dabs && i === look.edge.length - 1) paintDabs(hg, maze, look.dabs, toPx, u, rng);
    line(e.grow, e.color);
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

  // Ground drop shadow under the whole hedge block, or the wet sand around a pool.
  g.save();
  g.shadowColor = look.relief.kind === 'raised' ? look.relief.block : look.relief.shore;
  g.shadowBlur = u(look.relief.kind === 'raised' ? 0.3 : 0.16);
  if (look.relief.kind === 'raised') {
    g.shadowOffsetX = u(0.06);
    g.shadowOffsetY = u(0.12);
  }
  roundRectPath(g, frame.x, frame.y, frame.w, frame.h, u(0.42));
  g.fillStyle = look.path;
  g.fill();
  g.restore();

  // Sand: ground plate scaled over the frame, plus the entrance stub outside it.
  const ground = images.ground;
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

  return { canvas: out, origin, scale, size, live };
}

/** How far a pool's shore reaches out of the block (cells). */
const SHORE = 0.07;

/** The rule whose share of the roll `v` falls in. */
function pickRule(rules: readonly StampRule[], v: number): StampRule | undefined {
  return rules.find((r) => v < r.upTo);
}

/** Whole stamps on the wall: each as large as its spot allows, never over a path. */
function fitAccents(maze: Maze, look: BoardLook, rng: Rng, put: (rule: StampRule, p: Point, size: number, turn: number) => void): void {
  for (const spot of wallSpots(maze)) {
    const rule = pickRule(look.accents.rules, rng.next());
    const want = rng.range(0, 1);
    const turn = rng.range(0, 1);
    if (!rule) continue;
    const size = Math.min(rule.size[0] + want * (rule.size[1] - rule.size[0]), 2 * wallRoom(maze, spot));
    if (size < rule.size[0] * 0.8) continue;
    put(rule, spot, size, rule.turn[0] + turn * (rule.turn[1] - rule.turn[0]));
  }
}

/** A stamp whose picture is not here yet: a plain disc in the palette. */
function flatStamp(g: CanvasRenderingContext2D, look: BoardLook, rule: StampRule, side: number): void {
  g.fillStyle = rule.art === 'stampA' ? look.edge[0]?.color ?? look.base[0] : look.base[0];
  g.beginPath();
  g.ellipse(0, 0, side * 0.42, side * 0.36, 0, 0, Math.PI * 2);
  g.fill();
}

/** A pool's outer edge: a paler shelf inside, uneven foam where it meets the sand. */
function paintShore(g: CanvasRenderingContext2D, look: BoardLook, frame: { x: number; y: number; w: number; h: number }, u: (v: number) => number, rng: Rng): void {
  const [shelf, foam] = look.edge;
  g.save();
  roundRectPath(g, frame.x, frame.y, frame.w, frame.h, u(0.42));
  if (shelf) {
    g.strokeStyle = shelf.color;
    g.lineWidth = u(0.13);
    g.stroke();
  }
  if (foam) {
    g.strokeStyle = foam.color;
    g.lineWidth = u(0.05);
    g.stroke();
  }
  if (look.dabs) {
    g.fillStyle = look.dabs.color;
    const r = u(0.42);
    const straight = 2 * (frame.w + frame.h - 4 * r);
    const total = straight + 2 * Math.PI * r;
    for (let d = 0; d < total; d += u(look.dabs.step)) {
      const p = roundRectPoint(frame, r, d);
      g.beginPath();
      g.arc(p.x, p.y, u(rng.range(...look.dabs.size)), 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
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

/** Uneven dabs along both sides of every path (what falls on a path is cut away after). */
function paintDabs(g: CanvasRenderingContext2D, maze: Maze, dabs: NonNullable<BoardLook['dabs']>, toPx: (p: Point) => Point, u: (v: number) => number, rng: Rng): void {
  g.fillStyle = dabs.color;
  const dab = (p: Point): void => {
    const c = toPx({ x: p.x + rng.range(-0.012, 0.012), y: p.y + rng.range(-0.012, 0.012) });
    g.beginPath();
    g.arc(c.x, c.y, u(rng.range(...dabs.size)), 0, Math.PI * 2);
    g.fill();
  };
  const r = CORRIDOR_RADIUS + dabs.grow;
  for (const c of maze.corridors) {
    const a = nodePos(maze, c.from);
    const b = nodePos(maze, c.to);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const e = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    for (let d = 0; d <= len; d += dabs.step) for (const side of [-1, 1]) dab({ x: a.x + e.x * d - e.y * side * r, y: a.y + e.y * d + e.x * side * r });
  }
  // Round the ends of the paths and the clearing.
  const ring = (c: Point, radius: number): void => {
    const n = Math.round((2 * Math.PI * radius) / dabs.step);
    for (let i = 0; i < n; i++) dab({ x: c.x + Math.cos((i / n) * 2 * Math.PI) * radius, y: c.y + Math.sin((i / n) * 2 * Math.PI) * radius });
  };
  for (const cell of maze.cells) if (cell.neighbors.length === 1) ring({ x: cell.x + 0.5, y: cell.y + 0.5 }, r);
  ring(maze.goal.center, CLEARING_RADIUS + dabs.grow);
}
