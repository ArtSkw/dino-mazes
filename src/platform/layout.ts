/**
 * Responsive layout (PRD §8). Pure functions of the viewport so they can be unit
 * tested: grid fitting with a minimum corridor width, board placement, the
 * reserved companion corner and control positions.
 *
 * Priorities: treasure and maze first, friend second, controls third. Corridors
 * never shrink below MIN_CORRIDOR_PX to keep a nominal grid; a smaller grid is
 * chosen instead (and recorded as the effective profile). In landscape the
 * board gives up width before the friend shrinks (FRIEND_KEEP).
 */
import { CORRIDOR_RADIUS, ENTRANCE_REACH, FRAME_MARGIN, entranceAxes, gridCandidates, phoneGridCandidates } from '../domain/maze';
import type { Difficulty, GridSpec, Side } from '../domain/types';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Corner = 'left' | 'right';
export type Orientation = 'landscape' | 'portrait';

/**
 * Tablets keep the mazes of a big screen (owner request, 24 Oct 2026): a 9×9
 * maze on a 10–11" iPad has corridors of about 40–45 px (7.5–8.5 mm), so the
 * floor is 40 px instead of the earlier 48, which held iPads at 7×7 or 5×5.
 * The trail's corridor tolerance keeps a finger drawing inside the corridor.
 */
export const MIN_CORRIDOR_PX = 40;
/**
 * Phones never reach the tablet floor, not even on a 5×5 grid. A longer maze is used
 * where its corridors stay at least this wide, about as wide as the old 5×5
 * on a landscape phone (owner request, 16 Oct 2026), or, on the smallest
 * phones, nearly as wide as a 5×5 on the same screen (PHONE_CORRIDOR_SHARE).
 */
export const MIN_PHONE_CORRIDOR_PX = 30;
export const PHONE_CORRIDOR_SHARE = 0.88;
export const MIN_CONTROL_PX = 56;
const MAX_PITCH = 136;
/** Hedge frame plus a soft rim around the grid, per side (units). */
const SIDE_UNITS = FRAME_MARGIN + 0.16;
/** Entrance stub, start pad and marker room beyond the frame (units). */
const ENTRANCE_UNITS = ENTRANCE_REACH + 0.34;

export interface BoardTransform {
  /** CSS px per logical unit. */
  pitch: number;
  /** CSS px position of logical (0, 0). */
  ox: number;
  oy: number;
}

export interface Layout {
  vw: number;
  vh: number;
  orientation: Orientation;
  boardArea: Rect;
  transform: BoardTransform;
  /** Bounding box of the board including the hedge frame. */
  board: Rect;
  /** The board with the room for its entrance stub and start pad (everything the maze can draw). */
  extent: Rect;
  corridorPx: number;
  corner: Corner;
  character: Rect;
  /** Top-right anchored cluster of small controls (collection + settings). */
  cluster: { x: number; y: number; direction: 'column' | 'row'; size: number };
  /** Screen area the cluster occupies (for collision checks). */
  clusterRect: Rect;
  /** "Ekran startowy" button, shown with the cluster on maze screens only. */
  home: Rect;
  /** Painted (visible) part of the friend on screen. */
  friendVisible: Rect;
  /**
   * Free area next to the friend where its speech bubble may appear without
   * covering the board or any control.
   */
  speech: Rect & { side: 'above' | 'beside' };
  reset: Rect;
  /** The butterfly hint: top-left, mirroring the cluster's size and margins. */
  hint: Rect;
  /**
   * "Kolejna przygoda" on the reward screen (and inside the collection during
   * the reward journey): the lower-right slot "Wróć" holds while drawing.
   */
  next: Rect;
}

/**
 * Phones (owner request, 15 Oct 2026): the game is made for tablets, but on a
 * phone the round buttons grow, the board and the quest card sit in the
 * middle, the friend is a little smaller, and mazes stay simple (PHONE_LEVEL).
 */
export function isPhone(vw: number, vh: number): boolean {
  return Math.min(vw, vh) < 500;
}

export function orientationOf(vw: number, vh: number): Orientation {
  return vw / Math.max(1, vh) >= 1.12 ? 'landscape' : 'portrait';
}

function railWidth(vw: number): number {
  return Math.round(Math.min(230, Math.max(128, vw * 0.15)));
}

/** Height reserved at the top in portrait for the control row (collection + settings). */
export function portraitTopBar(vw: number, vh: number): number {
  const c = clusterSpec(vw, vh).rect;
  return c.y + c.h + 12;
}

export interface ClusterSpec {
  size: number;
  gap: number;
  direction: 'row' | 'column';
  /** Screen area of the whole cluster. */
  rect: Rect;
}

/**
 * The collection + settings buttons: identical size and the same top-right
 * place on every screen (welcome, intro, play, reward), so nothing jumps when
 * screens change. A row of two equal round buttons; a column only when the
 * landscape side rail is too narrow for the row (very small screens).
 */
export function clusterSpec(vw: number, vh: number): ClusterSpec {
  const size = controlSize(vw, vh);
  const gap = 10;
  const margin = 10;
  const rowW = 2 * size + gap;
  const landscape = orientationOf(vw, vh) === 'landscape';
  const direction = landscape && rowW + 2 * margin > railWidth(vw) ? 'column' : 'row';
  const w = direction === 'row' ? rowW : size;
  const h = direction === 'row' ? size : rowW;
  return { size, gap, direction, rect: { x: vw - margin - w, y: margin, w, h } };
}

/** Round control size: 56–68 CSS px depending on the viewport; 62 on phones, easier for small fingers. */
export function controlSize(vw: number, vh: number): number {
  if (isPhone(vw, vh)) return 62;
  return Math.max(MIN_CONTROL_PX, Math.min(68, Math.round(Math.min(vw, vh) * 0.075)));
}

export function boardAreaFor(vw: number, vh: number): Rect {
  const pad = 10;
  if (orientationOf(vw, vh) === 'landscape') {
    const rw = railWidth(vw);
    return { x: rw, y: pad, w: Math.max(100, vw - 2 * rw), h: Math.max(100, vh - 2 * pad) };
  }
  const top = Math.max(84, portraitTopBar(vw, vh));
  const bottom = Math.round(Math.min(220, Math.max(160, vh * 0.2)));
  return { x: pad, y: top, w: Math.max(100, vw - 2 * pad), h: Math.max(100, vh - top - bottom) };
}

/** Pitch that fits a grid; entrance room is reserved on the axes its entrance can use. */
export function pitchFor(grid: GridSpec, area: Rect): number {
  // Entrance room only on the axis the generator may open (entranceAxes).
  const axes = entranceAxes(grid);
  const uw = grid.cols + 2 * SIDE_UNITS + (axes.horizontal ? ENTRANCE_UNITS : 0);
  const uh = grid.rows + 2 * SIDE_UNITS + (axes.vertical ? ENTRANCE_UNITS : 0);
  return Math.min(area.w / uw, area.h / uh, MAX_PITCH);
}

/**
 * In landscape the friend keeps at least this share of its full height beside
 * a board (owner requests of 13 and 14 Oct 2026): a board that would squeeze it
 * more is drawn smaller instead, and a grid whose corridors then fall under
 * MIN_CORRIDOR_PX is not used.
 */
export const FRIEND_KEEP = 0.85;

/** Full height of the friend's frame in landscape, before the strip beside the board limits it. */
function friendFullHeight(vh: number, f: FriendFrame): number {
  return Math.min(vh * 0.36 * f.size, 300 * f.size);
}

/**
 * Pitch of a grid on this screen: the largest that fits its area and, in
 * landscape on a tablet or computer, leaves the friend's strip wide enough
 * for FRIEND_KEEP of its full size (phones keep their own proportions).
 */
export function boardPitch(grid: GridSpec, vw: number, vh: number, f: FriendFrame = DEFAULT_FRIEND): number {
  const area = boardAreaFor(vw, vh);
  const pitch = pitchFor(grid, area);
  if (orientationOf(vw, vh) !== 'landscape' || isPhone(vw, vh)) return pitch;
  const bleed = f.flushLeft ? (f.bleed ?? 0.12) : 0;
  const need = FRIEND_KEEP * friendFullHeight(vh, f) * f.aspect * (1 - bleed) + 4;
  // computeLayout: the strip ends 10 px before the board's frame, and the board
  // sits centred in its area, leaning away from the friend by LEAN of the slack.
  const units = grid.cols + 2 * SIDE_UNITS + (entranceAxes(grid).horizontal ? ENTRANCE_UNITS : 0);
  const k = 0.5 + LEAN;
  const cap = (area.x + k * area.w - 10 - need) / (k * units - (SIDE_UNITS - FRAME_MARGIN));
  return cap > 0 ? Math.min(pitch, cap) : pitch;
}

export interface GridFit {
  grid: GridSpec;
  corridorPx: number;
  /** False when even the smallest grid is below the minimum corridor width. */
  meetsMinimum: boolean;
  nominal: GridSpec;
}

/**
 * The first candidate grid whose corridors stay at least the minimum wide.
 * In landscape the friend's room is already taken out of the board (boardPitch),
 * so a bigger grid never shrinks the friend below FRIEND_KEEP.
 */
export function fitGrid(difficulty: Difficulty, vw: number, vh: number, friend?: FriendFrame): GridFit {
  const landscape = orientationOf(vw, vh) === 'landscape';
  const phone = isPhone(vw, vh) && difficulty !== 'easy';
  const candidates = phone ? phoneGridCandidates(landscape) : gridCandidates(difficulty, landscape);
  const nominal = candidates[0] as GridSpec;
  const smallest = candidates[candidates.length - 1] as GridSpec;
  const corridor = (grid: GridSpec): number => boardPitch(grid, vw, vh, friend) * 2 * CORRIDOR_RADIUS;
  const minCorridor = phone ? Math.min(MIN_PHONE_CORRIDOR_PX, PHONE_CORRIDOR_SHARE * corridor(smallest)) : MIN_CORRIDOR_PX;
  for (const grid of candidates) {
    const corridorPx = corridor(grid);
    if (corridorPx >= minCorridor) return { grid, corridorPx, meetsMinimum: true, nominal };
  }
  return { grid: smallest, corridorPx: corridor(smallest), meetsMinimum: false, nominal };
}

export interface LayoutInput {
  vw: number;
  vh: number;
  grid: GridSpec;
  entranceSide: Side;
  /** The hosting friend's sprite frame, so the layout knows its real size. */
  friend?: FriendFrame;
}

export interface FriendFrame {
  /** frameWidth / frameHeight. */
  aspect: number;
  /** Relative size: Giganto is drawn larger than the four friends. */
  size: number;
  /** Painted area as fractions of the frame (union of the non-celebration frames). */
  content: { x: number; y: number; w: number; h: number };
  /** Hug the left screen edge; up to `bleed` of the frame may sit off-screen. */
  flushLeft?: boolean;
  bleed?: number;
}

const DEFAULT_FRIEND: FriendFrame = { aspect: 0.9, size: 1, content: { x: 0.04, y: 0.03, w: 0.92, h: 0.96 } };

/** On-screen size of the friend relative to the four regular friends. */
export const FRIEND_SIZE: Record<string, number> = { giganto: 1.22 };

/**
 * The friend always stands in the lower-left corner and "Wróć" is always at the
 * lower right, on every maze (owner decision, 14 Oct 2026): a child learns where
 * the reset button is and it never moves between sessions. Every friend faces
 * right or straight ahead (FACING in game/assets.ts), so from the left it looks
 * at the maze. The generator never opens a maze on the left side, so the
 * entrance stays clear of the friend.
 */
export const FRIEND_CORNER: Corner = 'left';
/** How far the board leans away from the friend, as a share of the spare width. */
const LEAN = 0.3;

export function computeLayout(input: LayoutInput): Layout {
  const { vw, vh, grid } = input;
  const orientation = orientationOf(vw, vh);
  const area = boardAreaFor(vw, vh);
  const f = input.friend ?? DEFAULT_FRIEND;
  const pitch = boardPitch(grid, vw, vh, f);
  const corner = FRIEND_CORNER;

  // Actual logical extents of this board (entrance room only on its side).
  const side = input.entranceSide;
  const xMin = -SIDE_UNITS - (side === 'left' ? ENTRANCE_UNITS : 0);
  const xMax = grid.cols + SIDE_UNITS + (side === 'right' ? ENTRANCE_UNITS : 0);
  const yMin = -SIDE_UNITS - (side === 'top' ? ENTRANCE_UNITS : 0);
  const yMax = grid.rows + SIDE_UNITS + (side === 'bottom' ? ENTRANCE_UNITS : 0);
  const bw = (xMax - xMin) * pitch;
  const bh = (yMax - yMin) * pitch;
  // In landscape the board leans a little away from the friend's corner when
  // there is spare width, so the friend can be drawn larger.
  const slack = Math.max(0, area.w - bw);
  const lean = orientation === 'landscape' ? slack * LEAN * (corner === 'left' ? 1 : -1) : 0;
  const bx = area.x + (area.w - bw) / 2 + lean;
  // Portrait: in the middle of the screen when the strips above and below allow
  // it (phones leave a tall gap under the board otherwise), else in its area.
  const inArea = area.y + (area.h - bh) / 2;
  const by = orientation === 'portrait' ? Math.min(Math.max((vh - bh) / 2, area.y), Math.max(area.y, area.y + area.h - bh)) : inArea;
  const transform: BoardTransform = { pitch, ox: bx - xMin * pitch, oy: by - yMin * pitch };
  const board: Rect = {
    x: transform.ox - FRAME_MARGIN * pitch,
    y: transform.oy - FRAME_MARGIN * pitch,
    w: (grid.cols + 2 * FRAME_MARGIN) * pitch,
    h: (grid.rows + 2 * FRAME_MARGIN) * pitch,
  };

  const control = controlSize(vw, vh);
  const gap = 10;
  const spec = clusterSpec(vw, vh);
  const cluster: Layout['cluster'] = { x: spec.rect.x + spec.rect.w, y: spec.rect.y, direction: spec.direction, size: spec.size };
  const clusterRect: Rect = spec.rect;
  const boardRight = board.x + board.w;
  const boardBottom = board.y + board.h;

  // Home sits left of the cluster row; below it when that would touch the board.
  let home: Rect = spec.direction === 'row'
    ? { x: spec.rect.x - gap - spec.size, y: spec.rect.y, w: spec.size, h: spec.size }
    : { x: spec.rect.x, y: spec.rect.y + spec.rect.h + gap, w: spec.size, h: spec.size };
  if (overlapsRect(inflate(home, 8), board)) home = { x: spec.rect.x + spec.rect.w - spec.size, y: spec.rect.y + spec.rect.h + gap, w: spec.size, h: spec.size };
  const topControlsBottom = Math.max(clusterRect.y + clusterRect.h, home.y + home.h);

  // Butterfly: top-left corner, the mirror image of the cluster's first button.
  const hint: Rect = { x: spec.rect.y, y: spec.rect.y, w: spec.size, h: spec.size };
  const topLeftBottom = hint.y + hint.h;
  let character: Rect;
  let reset: Rect;
  let speech: Layout['speech'];

  if (orientation === 'landscape') {
    const rw = area.x;
    // The friend uses the spare width between the board and the screen edge.
    const stripX0 = corner === 'left' ? 0 : boardRight + 10;
    const stripX1 = corner === 'left' ? board.x - 10 : vw;
    const stripW = stripX1 - stripX0;
    const bleed = f.flushLeft && corner === 'left' ? (f.bleed ?? 0.12) : 0;
    let ch = friendFullHeight(vh, f);
    let cw = ch * f.aspect;
    if (cw * (1 - bleed) > stripW - 4) {
      cw = (stripW - 4) / (1 - bleed);
      ch = cw / f.aspect;
    }
    const cx = bleed > 0 ? -cw * bleed : stripX0 + (stripW - cw) / 2;
    character = { x: cx, y: vh - ch, w: cw, h: ch };
    const resetW = rw - 2 * gap;
    const resetH = Math.max(88, Math.round(control * 1.55));
    reset = { x: corner === 'left' ? vw - rw + gap : gap, y: vh - resetH - 16, w: resetW, h: resetH };
    const vis = visibleOf(character, f);
    // Speech bubble: above the friend, inside its strip, below the corner buttons.
    const sTop = (corner === 'right' ? topControlsBottom : topLeftBottom) + 12;
    speech = { x: stripX0 + 8, y: sTop, w: Math.max(0, stripW - 16), h: Math.max(0, vis.y - sTop), side: 'above' };
  } else {
    const resetW = Math.min(220, vw * 0.3);
    const resetH = Math.max(80, control * 1.4);
    reset = { x: corner === 'left' ? vw - resetW - 16 : 16, y: vh - resetH - 16, w: resetW, h: resetH };
    // As large as the space under the board allows.
    let ch = Math.min(vh - boardBottom - 6, 240 * f.size);
    let cw = ch * f.aspect;
    const maxW = vw * 0.36;
    if (cw > maxW) {
      cw = maxW;
      ch = cw / f.aspect;
    }
    const bleed = f.flushLeft && corner === 'left' ? (f.bleed ?? 0.12) : 0;
    const cx = bleed > 0 ? -cw * bleed : corner === 'left' ? 8 : vw - cw - 8;
    character = { x: cx, y: vh - ch, w: cw, h: ch };
    const vis = visibleOf(character, f);
    const barTop = boardBottom + 8;
    const sx0 = corner === 'left' ? vis.x + vis.w + 8 : reset.x + reset.w + 12;
    const sx1 = corner === 'left' ? reset.x - 12 : vis.x - 8;
    speech = { x: sx0, y: barTop, w: Math.max(0, sx1 - sx0), h: Math.max(0, vh - barTop - 8), side: 'beside' };
  }

  // "Kolejna przygoda" (TRAILER_POLISH addendum §4): never on the board. It
  // takes the lower-right slot "Wróć" holds while drawing, anchored 12 px from
  // the right and bottom edges; where the board would reach it, it narrows
  // (landscape) or gets shorter (portrait) instead of moving onto the board.
  const extent: Rect = { x: bx, y: by, w: bw, h: bh };
  const vis = visibleOf(character, f);
  let next: Rect;
  if (orientation === 'landscape') {
    let x = vw - 12 - Math.min(280, area.x - 20);
    x = Math.max(x, extent.x + extent.w + 8);
    next = { x, y: vh - 12 - 84, w: vw - 12 - x, h: 84 };
  } else {
    const x0 = vis.x + vis.w + 8;
    const w = Math.min(360, vw - 12 - x0);
    const y = Math.max(vh - 12 - 72, extent.y + extent.h + 8);
    next = { x: vw - 12 - w, y, w, h: Math.max(MIN_CONTROL_PX, vh - 12 - y) };
  }

  return {
    vw,
    vh,
    orientation,
    boardArea: area,
    transform,
    board,
    extent,
    corridorPx: pitch * 2 * CORRIDOR_RADIUS,
    corner,
    character,
    cluster,
    clusterRect,
    home,
    friendVisible: vis,
    speech,
    reset,
    hint,
    next,
  };
}

/**
 * The "Nowy skarb" banner: at the top, centred on the screen, not on the board
 * (author, 28 December 2026: beside a friend the board stands off the middle, and
 * the banner looked shifted with it). Fully above the board when there is room
 * clear of the round buttons; otherwise it straddles the board's top edge over
 * the outer hedge frame, never down to the first row's corridors (it gets
 * shorter, 40 px at least, rather than cover one).
 */
export function bannerRect(L: Pick<Layout, 'vw' | 'board' | 'transform' | 'clusterRect' | 'home'>): Rect {
  const mid = L.vw / 2;
  const w = Math.max(160, Math.min(340, L.board.w - 16, L.vw - 24));
  const x = mid - w / 2;
  const h = 64;
  const above: Rect = { x, y: L.board.y - h - 8, w, h };
  if (above.y >= 8 && !overlapsRect(above, L.clusterRect) && !overlapsRect(above, L.home)) return above;
  // The first row's corridors start this far below the frame's top edge.
  const floor = L.transform.oy + (0.5 - CORRIDOR_RADIUS) * L.transform.pitch - 2;
  const y = Math.max(6, Math.min(L.board.y - h / 2, floor - h));
  const straddle: Rect = { x, y, w, h: Math.max(40, Math.min(h, floor - y)) };
  const controls = [L.clusterRect, L.home].filter((r) => overlapsRect(straddle, r));
  if (!controls.length) return straddle;
  // A short phone: the board starts just under the round buttons. Slide down
  // clear of them (still over the frame) or, failing that, end before them on both sides.
  const below = Math.max(...controls.map((r) => r.y + r.h)) + 6;
  if (floor - below >= 40) return { x, y: below, w, h: Math.min(h, floor - below) };
  const half = Math.max(0, Math.min(...controls.map((r) => (r.x + r.w / 2 > mid ? r.x - mid : mid - r.x - r.w))) - 8);
  // The smallest phones have the buttons in the middle too: under them, over a little of the solved maze.
  if (2 * half < 160) return { x, y: below, w, h: 40 };
  return { ...straddle, x: mid - half, w: 2 * half };
}

/** Where the friend and the open collection sit when the collection fills the screen. */
export interface CollectionFrame {
  /** Room the collection's content leaves free around it (CSS px, from each screen edge). */
  pad: { top: number; right: number; bottom: number; left: number };
  /** The friend's whole frame (bottom-anchored, lower left), or null without a friend. */
  friend: Rect | null;
  /** Painted part of that frame. */
  friendVisible: Rect | null;
}

/**
 * The open collection (TRAILER_POLISH addendum §5): the friend pops up at the
 * lower left in her bush and "Kolejna przygoda" keeps its lower-right slot, so
 * the treasures and their nests stay clear of both. Landscape keeps the
 * board's side rails free for them; portrait keeps a band along the bottom.
 */
export function collectionFrame(vw: number, vh: number, friend: FriendFrame | null, next: Rect | null): CollectionFrame {
  const landscape = orientationOf(vw, vh) === 'landscape';
  const pad = { top: 0, right: 0, bottom: 0, left: 0 };
  let frame: Rect | null = null;
  let visible: Rect | null = null;
  if (friend) {
    const rail = railWidth(vw);
    let h = (landscape ? Math.min(vh * 0.3, 240) : Math.min(vh * 0.22, 200)) * friend.size;
    const maxVisible = landscape ? rail - 12 : vw * 0.36;
    if (h * friend.aspect * friend.content.w > maxVisible) h = maxVisible / (friend.aspect * friend.content.w);
    const w = h * friend.aspect;
    const x = friend.flushLeft ? -w * (friend.bleed ?? 0.12) : 8 - w * friend.content.x;
    frame = { x, y: vh - h, w, h };
    visible = visibleOf(frame, friend);
  }
  // Side rails keep the board's middle on the screen's middle. When equal rails would leave it
  // too narrow (a long "Kolejna przygoda"), each rail is only as wide as what it keeps clear (the
  // friend on the left, the button on the right); when even that is too narrow (a landscape
  // phone), a band along the bottom does instead (the collection then lays its treasures out
  // wide: ui.ts renderCollection).
  const side = Math.max(railWidth(vw), visible ? visible.x + visible.w + 12 : 0, next ? vw - next.x + 8 : 0);
  const left = Math.max(16, visible ? visible.x + visible.w + 12 : 0);
  const right = Math.max(16, next ? vw - next.x + 8 : 0);
  if (landscape && !frame && !next) {
    // Nothing to keep clear of.
  } else if (landscape && vw - 2 * side >= vw * 0.6) {
    pad.left = side;
    pad.right = side;
  } else if (landscape && vw - left - right >= vw * 0.55) {
    pad.left = left;
    pad.right = right;
  } else {
    pad.bottom = Math.max(visible ? vh - visible.y + 4 : 0, next ? vh - next.y + 8 : 0);
  }
  return { pad, friend: frame, friendVisible: visible };
}

function inflate(r: Rect, by: number): Rect {
  return { x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by };
}

export function overlapsRect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Painted part of a friend whose frame occupies `frame` on screen (clipped to the screen bottom). */
export function visibleOf(frame: Rect, f: FriendFrame): Rect {
  const x = frame.x + frame.w * f.content.x;
  const y = frame.y + frame.h * f.content.y;
  return { x: Math.max(0, x), y, w: frame.w * f.content.w - Math.max(0, -x), h: frame.h * f.content.h };
}

export function toLogical(t: BoardTransform, clientX: number, clientY: number): { x: number; y: number } {
  return { x: (clientX - t.ox) / t.pitch, y: (clientY - t.oy) / t.pitch };
}

export function toScreen(t: BoardTransform, p: { x: number; y: number }): { x: number; y: number } {
  return { x: t.ox + p.x * t.pitch, y: t.oy + p.y * t.pitch };
}

/**
 * Quest intro composition. In landscape the friend and the quest card form one
 * group centred on the screen (friend left, card right) so the card does not
 * hug the right edge; in portrait the card sits above the friend.
 */
export function introLayout(vw: number, vh: number, friend: Pick<FriendFrame, 'aspect' | 'content'> = INTRO_DEFAULT): { character: Rect; card: Rect } {
  const { aspect, content } = friend;
  if (orientationOf(vw, vh) === 'landscape') {
    const ch = Math.min(vh * 0.66, 500);
    const cw = ch * aspect;
    // Lay out by the painted part of the friend, so a long snout or a waving
    // hand never reaches under the card.
    const visible = cw * content.w;
    const cardW = Math.min(520, vw * 0.44);
    const cardH = Math.min(vh - 48, 460);
    const gap = Math.round(Math.min(64, Math.max(28, vw * 0.035)));
    const total = visible + gap + cardW;
    const start = Math.max(12, (vw - total) / 2);
    return {
      character: { x: start - cw * content.x, y: vh - ch, w: cw, h: ch },
      card: { x: start + visible + gap, y: (vh - cardH) / 2 - vh * 0.02, w: cardW, h: cardH },
    };
  }
  // A phone gets a smaller friend, so the card can sit in the middle of the screen.
  const ch = Math.min(vh * (isPhone(vw, vh) ? 0.32 : 0.42), 440);
  const cw = ch * aspect;
  const w = Math.min(560, vw - 40);
  // Below the top-right control row, above the friend's head; centred on the screen when there is room.
  const top = portraitTopBar(vw, vh);
  const floor = vh - ch * 0.93 - 16;
  // On a phone the card hugs its content (treasure, words, button) a little closer.
  const h = Math.min(vh * (isPhone(vw, vh) ? 0.46 : 0.5), 470, floor - top);
  // Even gaps above (to the top bar) and below (to the friend's head).
  const y = Math.min(floor - h, top + Math.max(0, floor + 16 - top - h) / 2);
  const visibleCenter = cw * (content.x + content.w / 2);
  return { character: { x: vw / 2 - visibleCenter, y: vh - ch, w: cw, h: ch }, card: { x: (vw - w) / 2, y, w, h } };
}

const INTRO_DEFAULT = { aspect: 0.9, content: { x: 0.11, y: 0, w: 0.78, h: 1 } };

/** Large character pose on the quest intro screen: the exact frame rect, bottom-anchored. */
/**
 * A plant in a friend's bush must never cover her face (owner, 7 December
 * 2026: Miłka's fern hid her beak). `plant` is the plant's box (x = its
 * centre, bottom = its base), `face` the face's box on screen. A plant that
 * reaches into the face moves outward first (up to `maxShift` px, away from
 * the face's centre), then down until its top clears the face by `gap`.
 * Plants are painted with soft margins, so 10 % of each side does not count.
 */
export function plantClearOfFace(
  plant: { x: number; bottom: number; w: number; h: number },
  face: Rect,
  maxShift: number,
  gap = 4,
): { dx: number; dy: number } {
  const half = plant.w * 0.4;
  const top = plant.bottom - plant.h * 0.9;
  const clearTop = face.y + face.h + gap;
  if (top >= clearTop || plant.x + half <= face.x || plant.x - half >= face.x + face.w) return { dx: 0, dy: 0 };
  const left = plant.x < face.x + face.w / 2;
  const need = left ? plant.x + half - face.x : face.x + face.w - (plant.x - half);
  if (need <= maxShift) return { dx: left ? -need : need, dy: 0 };
  return { dx: left ? -maxShift : maxShift, dy: clearTop - top };
}

/** The tail of a speech bubble hangs this far below it (px). */
const BUBBLE_TAIL = 12;

/**
 * Where a friend's speech bubble of `size` goes: over its head, as near as it can. It never covers the
 * eyes of the one who speaks and keeps off the buttons (`keep`); it rather steps aside than covers the
 * rest of the head or what is good to see (`spare`: the others' eyes, the sign).
 */
export function bubbleSpot(vw: number, vh: number, size: { w: number; h: number }, head: Rect, eyes: Rect, keep: readonly Rect[], spare: readonly Rect[] = []): { x: number; y: number } {
  const { w, h } = size;
  const over = { x: head.x + head.w / 2 - w / 2, y: head.y - h - 18 };
  const beside = (r: Rect, gap: number): number[] => [r.x - gap - w, r.x + r.w + gap];
  const inX = (x: number): number => Math.max(12, Math.min(vw - w - 12, x));
  const inY = (y: number): number => Math.max(8, Math.min(vh - h - 8, y));
  const xs = [over.x, ...[...keep, ...spare].flatMap((r) => beside(r, 8)), ...beside(eyes, 14)].map(inX);
  const ys = [over.y, eyes.y - BUBBLE_TAIL - h, ...keep.flatMap((r) => [r.y + r.h + 8, r.y - BUBBLE_TAIL - 4 - h])].map(inY);
  const cost = (x: number, y: number): number => {
    const box = { x, y, w, h: h + BUBBLE_TAIL - 1 };
    const count = (rects: readonly Rect[]): number => rects.filter((r) => overlapsRect(box, r)).length;
    const covered = overlapsRect(box, head) ? y + h - head.y : 0;
    return 1e6 * count([eyes]) + 1e5 * count(keep) + 200 * count(spare) + 1.5 * covered + Math.hypot(x - over.x, y - over.y);
  };
  let best = { x: 0, y: 0, cost: Infinity };
  for (const x of xs) for (const y of ys) if (cost(x, y) < best.cost) best = { x, y, cost: cost(x, y) };
  return { x: Math.round(best.x), y: Math.round(best.y) };
}

export function introCharacterRect(vw: number, vh: number, friend?: Pick<FriendFrame, 'aspect' | 'content'>): Rect {
  return introLayout(vw, vh, friend).character;
}

/**
 * Tap areas for friends standing side by side (the welcome cast): each at least `min` wide, those
 * that would meet split in the middle, none over another and none off the screen.
 */
export function tapStrips(boxes: readonly Rect[], vw: number, min = MIN_CONTROL_PX): Rect[] {
  const mid = (r: Rect): number => r.x + r.w / 2;
  const order = boxes.map((_, i) => i).sort((a, b) => mid(boxes[a] as Rect) - mid(boxes[b] as Rect));
  const strips = order.map((i) => {
    const b = boxes[i] as Rect;
    const w = Math.max(min, b.w);
    const x = Math.min(vw - w, Math.max(0, mid(b) - w / 2));
    return { i, x0: x, x1: x + w };
  });
  strips.forEach((s, k) => {
    const next = strips[k + 1];
    if (next && s.x1 > next.x0) s.x1 = next.x0 = (s.x1 + next.x0) / 2;
    // A split that left too little pushes the rest to the right, and the way back pushes them in again.
    s.x1 = Math.max(s.x1, s.x0 + min);
    if (next) next.x0 = Math.max(next.x0, s.x1);
  });
  let edge = vw;
  for (const s of [...strips].reverse()) {
    s.x1 = Math.min(s.x1, edge);
    edge = s.x0 = Math.min(s.x0, s.x1 - min);
  }
  const out: Rect[] = [];
  for (const s of strips) {
    const b = boxes[s.i] as Rect;
    out[s.i] = { x: s.x0, y: b.y, w: s.x1 - s.x0, h: Math.max(min, b.h) };
  }
  return out;
}

/** Quest card next to (landscape) or above (portrait) the intro character. */
export function introCardRect(vw: number, vh: number, friend?: Pick<FriendFrame, 'aspect' | 'content'>): Rect {
  return introLayout(vw, vh, friend).card;
}

/**
 * Welcome-screen cast along the bottom edge. Each friend gets a target height
 * (`scale` × a base height; Giganto a bit taller than the four friends, as in
 * the cartoon) and its frame's own aspect, so slots are exact sprite rects.
 * A `flushLeft` friend (Giganto: his sheet is cropped on the left) hugs the
 * left edge; the others follow with a small overlap and share any spare width.
 */
export function castSlots(vw: number, vh: number, items: Array<{ aspect: number; scale: number; flushLeft?: boolean }>): Rect[] {
  const portrait = orientationOf(vw, vh) === 'portrait';
  const base = Math.min(vh * (portrait ? 0.27 : 0.4), 340);
  let hs = items.map((it) => base * it.scale);
  let ws = hs.map((h, i) => h * (items[i] as { aspect: number }).aspect);
  // A phone held upright: they huddle, so that they can be bigger; what overlaps is backs and arms, never faces.
  const huddle = vw / vh < 0.62;
  const bleed = (i: number): number => (items[i]?.flushLeft ? (ws[i] as number) * (huddle ? 0.12 : 0.06) : 0);
  // Friends overlap by a quarter of the narrower frame (foliage hides the
  // seams); the flush-left giant keeps his snout clear of his neighbour.
  const overlap = (i: number): number => {
    if (i === 0) return 0;
    const k = items[i - 1]?.flushLeft ? (huddle ? 0.25 : 0.04) : huddle ? 0.455 : portrait ? 0.36 : 0.26;
    return Math.min(ws[i - 1] as number, ws[i] as number) * k;
  };
  // (The last one's back may leave the screen too.)
  const rim = (): number => (huddle ? (ws[ws.length - 1] ?? 0) * 0.14 : 0);
  const span = (): number => ws.reduce((a, w, i) => a + w - overlap(i), 0) - bleed(0) - rim();
  if (span() > vw) {
    const k = vw / span();
    hs = hs.map((h) => h * k);
    ws = ws.map((w) => w * k);
  }
  const spare = Math.max(0, vw - span());
  const flush = !!items[0]?.flushLeft;
  // Spare width becomes equal gaps between friends (and a margin at the open ends).
  const gaps = flush ? items.length : items.length + 1;
  const g = spare / gaps;
  const out: Rect[] = [];
  let x = flush ? -bleed(0) : g;
  items.forEach((_, i) => {
    if (i > 0) x += g - overlap(i);
    const w = ws[i] as number;
    const h = hs[i] as number;
    out.push({ x, y: vh - h, w, h });
    x += w;
  });
  return out;
}
