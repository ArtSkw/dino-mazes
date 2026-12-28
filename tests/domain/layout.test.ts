import { describe, expect, it } from 'vitest';
import { FRIEND_CORNER, FRIEND_KEEP, FRIEND_SIZE, MIN_CONTROL_PX, MIN_CORRIDOR_PX, MIN_PHONE_CORRIDOR_PX, PHONE_CORRIDOR_SHARE, bannerRect, castSlots, clusterSpec, collectionFrame, computeLayout, fitGrid, introCharacterRect, introLayout, isPhone, plantClearOfFace, portraitTopBar, tapStrips, toLogical, toScreen, type Layout, type Rect } from '../../src/platform/layout';
import type { Difficulty } from '../../src/domain/types';
import { CORRIDOR_RADIUS, ENTRANCE_REACH, FRAME_MARGIN, LEVELS, entranceAxes } from '../../src/domain/maze';
import { FACING, baseHidden, faceRect, friendFrame } from '../../src/game/assets';
import { PHONE_LEVEL, capDifficulty } from '../../src/domain/progress';
import type { GridSpec, Side } from '../../src/domain/types';

const VIEWPORTS: Array<[number, number]> = [
  [1024, 768],
  [1180, 820],
  [1366, 768],
  [1440, 900],
  [768, 1024],
  [1024, 600],
  // Landscape iPads: 10.2", mini, 11" Pro, 13".
  [1080, 810],
  [1133, 744],
  [1194, 834],
  [1366, 1024],
];
const IPADS: Array<[number, number]> = [[1024, 768], [1080, 810], [1133, 744], [1180, 820], [1194, 834], [1366, 1024]];
const FRIENDS = ['bill', 'tiny', 'mazu', 'rocky', 'giganto'] as const;

const overlaps = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, vw: number, vh: number): boolean => a.x >= -0.5 && a.y >= -0.5 && a.x + a.w <= vw + 0.5 && a.y + a.h <= vh + 0.5;

/**
 * Screen boxes of every entrance the generator may open on this grid: the stub
 * from the hedge frame to the start pad, widened by the corridor and the pad.
 */
function entranceBoxes(L: Layout, grid: GridSpec, side: Side): Rect[] {
  const { pitch, ox, oy } = L.transform;
  const r = (CORRIDOR_RADIUS + 0.15) * pitch;
  const reach = FRAME_MARGIN + ENTRANCE_REACH;
  const boxes: Rect[] = [];
  if (side === 'bottom') {
    for (let x = Math.floor(grid.cols / 2); x < grid.cols; x++) {
      const cx = ox + (x + 0.5) * pitch;
      boxes.push({ x: cx - r, y: oy + (grid.rows + FRAME_MARGIN) * pitch, w: 2 * r, h: (reach - FRAME_MARGIN) * pitch + r });
    }
  } else {
    const lowerRows = Math.ceil(grid.rows / 2);
    for (let y = grid.rows - lowerRows; y < grid.rows; y++) {
      const cy = oy + (y + 0.5) * pitch;
      boxes.push({ x: ox + (grid.cols + FRAME_MARGIN) * pitch, y: cy - r, w: (reach - FRAME_MARGIN) * pitch + r, h: 2 * r });
    }
  }
  return boxes;
}

describe('grid fitting', () => {
  for (const [vw, vh] of VIEWPORTS) {
    for (const d of ['easy', 'medium', 'harder', ...LEVELS] as Difficulty[]) {
      it(`${d} at ${vw}x${vh} keeps corridors ≥ ${MIN_CORRIDOR_PX}px`, () => {
        const fit = fitGrid(d, vw, vh);
        expect(fit.meetsMinimum).toBe(true);
        expect(fit.corridorPx).toBeGreaterThanOrEqual(MIN_CORRIDOR_PX);
      });
    }
  }

  it('bigger grids where they fit without shrinking the friend', () => {
    // A 1180×820 tablet gets the 9×9 of a big screen (owner request, 24 Oct 2026); 11×9 needs more width.
    for (const d of LEVELS) expect(fitGrid(d, 1180, 820, friendFrame('tiny')).grid).toEqual({ cols: 9, rows: 9 });
    expect(fitGrid('hard', 1366, 768).grid).toEqual({ cols: 9, rows: 9 });
    expect(fitGrid('hard', 1440, 900).grid).toEqual({ cols: 9, rows: 9 });
    expect(fitGrid('master', 1440, 900).grid).toEqual({ cols: 11, rows: 9 });
    expect(fitGrid('master', 1920, 1080).grid).toEqual({ cols: 11, rows: 9 });
    expect(fitGrid('master', 1366, 1024).grid).toEqual({ cols: 11, rows: 9 });
  });

  it('landscape iPads keep the mazes of a big screen: 9×9, or a tall 7×9 on the 4:3 iPads', () => {
    for (const [vw, vh] of IPADS) {
      for (const id of FRIENDS) {
        for (const d of LEVELS) {
          const { grid } = fitGrid(d, vw, vh, friendFrame(id));
          expect(grid.cols * grid.rows, `${vw}x${vh} ${d} ${id}: ${grid.cols}x${grid.rows}`).toBeGreaterThanOrEqual(63);
          expect(grid.rows, `${vw}x${vh} ${d} ${id}`).toBe(9);
        }
      }
    }
  });

  it('a board shrinks before the friend does: at least FRIEND_KEEP of its full height in landscape', () => {
    for (const [vw, vh] of [...IPADS, [1440, 900], [1920, 1080]] as Array<[number, number]>) {
      for (const id of FRIENDS) {
        const f = friendFrame(id);
        const { grid } = fitGrid('master', vw, vh, f);
        const L = computeLayout({ vw, vh, grid, entranceSide: entranceAxes(grid).horizontal ? 'right' : 'bottom', friend: f });
        const full = Math.min(vh * 0.36 * f.size, 300 * f.size);
        expect(L.character.h, `${vw}x${vh} ${id}`).toBeGreaterThanOrEqual(FRIEND_KEEP * full - 0.5);
      }
    }
  });

  it('the friend keeps at least 85 % of its size at the old starting level, at every level', () => {
    for (const [vw, vh] of [...VIEWPORTS, [1920, 1080] as [number, number], [1280, 800] as [number, number]].filter(([w, h]) => w / h >= 1.12)) {
      for (const id of ['rocky', 'giganto'] as const) {
        const at = (grid: { cols: number; rows: number }): number =>
          computeLayout({ vw, vh, grid, entranceSide: 'bottom', friend: friendFrame(id) }).friendVisible.h;
        // Baseline: the old starting level's grid on this screen (7×7, or smaller where 7×7 does not fit).
        const base = at(fitGrid('medium', vw, vh).grid);
        for (const d of LEVELS) expect(at(fitGrid(d, vw, vh).grid), `${vw}x${vh} ${d} ${id}`).toBeGreaterThanOrEqual(base * 0.85);
      }
    }
  });

  it('uses the nominal 9x9 grid only when space permits', () => {
    expect(fitGrid('harder', 1440, 900).grid).toEqual({ cols: 9, rows: 9 });
    expect(fitGrid('harder', 1024, 768).grid.cols * fitGrid('harder', 1024, 768).grid.rows).toBeLessThan(81);
  });
});

describe('layout', () => {
  for (const [vw, vh] of VIEWPORTS) {
    for (const [side, id] of [['bottom', 'bill'], ['right', 'tiny'], ['right', 'mazu'], ['bottom', 'rocky'], ['bottom', 'giganto'], ['right', 'giganto']] as const) {
      it(`${vw}x${vh} entrance ${side}, ${id}: board, friend and controls do not collide`, () => {
        const fit = fitGrid(id === 'giganto' ? 'expert' : 'hard', vw, vh, friendFrame(id));
        // Only the sides the generator can open for this grid (entranceAxes; never left).
        const axes = entranceAxes(fit.grid);
        const usable: Side = side === 'bottom' && !axes.vertical ? 'right' : side === 'right' && !axes.horizontal ? 'bottom' : side;
        const L = computeLayout({ vw, vh, grid: fit.grid, entranceSide: usable, friend: friendFrame(id) });
        // The friend always at the lower left, "Wróć" always at the lower right.
        expect(L.corner).toBe('left');
        expect(L.reset.x + L.reset.w / 2).toBeGreaterThan(vw / 2);
        expect(L.friendVisible.x + L.friendVisible.w / 2).toBeLessThan(vw / 2);
        // No entrance the generator can open runs into the friend or "Wróć".
        for (const e of entranceBoxes(L, fit.grid, usable)) {
          expect(overlaps(e, L.friendVisible), `entrance vs friend ${JSON.stringify(e)}`).toBe(false);
          expect(overlaps(e, L.reset), `entrance vs reset ${JSON.stringify(e)}`).toBe(false);
        }
        expect(inside(L.board, vw, vh)).toBe(true);
        for (const r of [L.character, L.reset, L.hint, L.clusterRect, L.home]) {
          expect(overlaps(r, L.board)).toBe(false);
        }
        for (const r of [L.reset, L.hint, L.clusterRect, L.home]) expect(inside(r, vw, vh)).toBe(true);
        // The friend may bleed off the left edge (Giganto) but never off the bottom or right.
        expect(L.character.y + L.character.h).toBeLessThanOrEqual(vh + 0.5);
        expect(L.character.x + L.character.w).toBeLessThanOrEqual(vw + 0.5);
        expect(overlaps(L.reset, L.friendVisible)).toBe(false);
        expect(overlaps(L.hint, L.friendVisible)).toBe(false);
        const controls = [L.reset, L.hint, L.clusterRect, L.home];
        for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) expect(overlaps(controls[i]!, controls[j]!)).toBe(false);
        expect(L.reset.h).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
        expect(L.hint.w).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
        expect(L.cluster.size).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
        expect(L.corridorPx).toBeGreaterThanOrEqual(MIN_CORRIDOR_PX);
        // The friend's speech bubble area stays clear of the board and every control.
        if (L.speech.w > 0 && L.speech.h > 0) {
          for (const r of [L.board, L.reset, L.clusterRect, L.home]) expect(overlaps(L.speech, r)).toBe(false);
        }
        if (L.speech.w > 0 && L.speech.h > 0) expect(overlaps(L.speech, L.hint)).toBe(false);
        // The butterfly mirrors the cluster in the top-left corner: same size and margins.
        expect(L.hint.x).toBe(L.clusterRect.y);
        expect(L.hint.y).toBe(L.clusterRect.y);
        expect(L.hint.w).toBe(L.cluster.size);
        expect(vw - (L.clusterRect.x + L.clusterRect.w)).toBe(L.hint.x);
        // "Kolejna przygoda" holds the lower-right slot (reward journey, 5 Dec 2026), off the board.
        expect(L.next.x + L.next.w).toBeCloseTo(vw - 12, 5);
        expect(L.next.y + L.next.h).toBeCloseTo(vh - 12, 5);
        expect(overlaps(L.next, L.extent)).toBe(false);
        expect(L.reset.h).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
        expect(L.hint.w).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
        expect(L.cluster.size).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
        expect(L.corridorPx).toBeGreaterThanOrEqual(MIN_CORRIDOR_PX);
      });
    }
  }

  it('welcome cast: Giganto taller than each friend, flush left, nobody off the right edge', () => {
    for (const [vw, vh] of VIEWPORTS) {
      const items = [
        { aspect: 293 / 255, scale: 1.04, flushLeft: true },
        { aspect: 257 / 305, scale: 0.86 },
        { aspect: 296 / 304, scale: 0.86 },
        { aspect: 305 / 274, scale: 0.86 },
        { aspect: 241 / 283, scale: 0.86 },
      ];
      const slots = castSlots(vw, vh, items);
      expect(slots[0]!.x).toBeLessThanOrEqual(0);
      for (const r of slots.slice(1)) expect(slots[0]!.h).toBeGreaterThan(r.h);
      for (const r of slots) expect(r.x + r.w).toBeLessThanOrEqual(vw + 0.5);
      for (let i = 1; i < slots.length; i++) expect(slots[i]!.x).toBeGreaterThan(slots[i - 1]!.x);
    }
  });

  it('maps pointer coordinates to logical board units and back', () => {
    const L = computeLayout({ vw: 1024, vh: 768, grid: { cols: 5, rows: 5 }, entranceSide: 'bottom' });
    const p = toScreen(L.transform, { x: 2.5, y: 2.5 });
    const q = toLogical(L.transform, p.x, p.y);
    expect(q.x).toBeCloseTo(2.5);
    expect(q.y).toBeCloseTo(2.5);
  });

  it('centres the quest intro as one group: friend left, card right, no overlap', () => {
    for (const [vw, vh] of VIEWPORTS.filter(([w, h]) => w / h >= 1.12)) {
      const { character, card } = introLayout(vw, vh);
      const visibleRight = character.x + character.w / 2 + (character.w * 0.78) / 2;
      expect(card.x).toBeGreaterThan(visibleRight);
      const groupLeft = character.x + character.w / 2 - (character.w * 0.78) / 2;
      // Equal margins on both sides (within rounding).
      expect(Math.abs(groupLeft - (vw - (card.x + card.w)))).toBeLessThan(2);
      expect(card.x + card.w).toBeLessThanOrEqual(vw - 12);
    }
  });

  it('draws Giganto larger than a regular friend in the same spot', () => {
    for (const [vw, vh] of VIEWPORTS) {
      const fit = fitGrid('medium', vw, vh);
      const base = { vw, vh, grid: fit.grid, entranceSide: 'bottom' as const };
      const friend = computeLayout({ ...base, friend: { aspect: 0.9, size: 1, content: { x: 0, y: 0, w: 1, h: 1 } } });
      const giganto = computeLayout({ ...base, friend: { aspect: 293 / 255, size: FRIEND_SIZE['giganto'] as number, content: { x: 0, y: 0, w: 1, h: 1 }, flushLeft: true, bleed: 0.12 } });
      expect(giganto.character.h * giganto.character.w).toBeGreaterThan(friend.character.h * friend.character.w);
      expect(giganto.character.x).toBeLessThanOrEqual(0);
    }
  });

  it('keeps the collection + settings cluster identical on every screen', () => {
    for (const [vw, vh] of VIEWPORTS) {
      const spec = clusterSpec(vw, vh);
      const fit = fitGrid('medium', vw, vh);
      const L = computeLayout({ vw, vh, grid: fit.grid, entranceSide: 'bottom' });
      // Play uses exactly the rect the welcome/intro screens use.
      expect(L.clusterRect).toEqual(spec.rect);
      expect(spec.direction).toBe('row');
      expect(spec.rect.w).toBe(2 * spec.size + spec.gap);
      expect(spec.size).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
      // Top-right corner, 10px margins.
      expect(spec.rect.x + spec.rect.w).toBe(vw - 10);
      expect(spec.rect.y).toBe(10);
    }
  });

  it('quest intro: the painted friend (wave included) never reaches under the card', () => {
    for (const [vw, vh] of VIEWPORTS.filter(([w, h]) => w / h >= 1.12)) {
      for (const id of ['bill', 'tiny', 'mazu', 'rocky', 'giganto'] as const) {
        const f = friendFrame(id);
        const { character, card } = introLayout(vw, vh, f);
        const paintedRight = character.x + character.w * (f.content.x + f.content.w);
        expect(paintedRight, id).toBeLessThan(card.x);
        expect(card.x + card.w).toBeLessThanOrEqual(vw - 12);
      }
    }
  });

  it('every friend stands at the lower left and faces the maze; "Wróć" is always at the lower right', () => {
    expect(FRIEND_CORNER).toBe('left');
    for (const id of ['bill', 'tiny', 'mazu', 'rocky', 'giganto'] as const) {
      // Facing left would turn the friend's back on the board.
      expect(FACING[id], id).not.toBe('left');
      for (const side of ['bottom', 'right'] as const) {
        const L = computeLayout({ vw: 1180, vh: 820, grid: { cols: 7, rows: 7 }, entranceSide: side, friend: friendFrame(id) });
        expect(L.character.x).toBeLessThan(L.board.x);
        expect(L.reset.x).toBeGreaterThan(L.board.x + L.board.w);
      }
    }
  });
});

describe('phones (owner request, 15 October 2026)', () => {
  const PHONES: Array<[number, number]> = [[390, 844], [360, 780], [375, 667], [844, 390], [780, 360]];

  it('round buttons grow to 62 px on phones; tablets keep their sizes', () => {
    for (const [w, h] of PHONES) {
      expect(isPhone(w, h)).toBe(true);
      expect(clusterSpec(w, h).size).toBe(62);
    }
    expect(isPhone(1180, 820)).toBe(false);
    expect(clusterSpec(1180, 820).size).toBeLessThanOrEqual(68);
  });

  it('the maze follows the screen: long along a portrait or a landscape phone (owner request, 16 Oct 2026)', () => {
    expect(fitGrid('medium', 393, 852).grid).toEqual({ cols: 5, rows: 9 });
    expect(fitGrid('medium', 852, 393).grid).toEqual({ cols: 9, rows: 5 });
    expect(fitGrid('medium', 360, 780).grid).toEqual({ cols: 5, rows: 9 });
    expect(fitGrid('medium', 780, 360).grid).toEqual({ cols: 9, rows: 5 });
    // A small iPhone gets a slightly shorter maze instead of narrow corridors.
    expect(fitGrid('medium', 375, 667).grid).toEqual({ cols: 5, rows: 7 });
    expect(fitGrid('medium', 667, 375).grid).toEqual({ cols: 7, rows: 5 });
    // The first (tutorial) maze stays the fixed 5×5.
    expect(fitGrid('easy', 393, 852).grid).toEqual({ cols: 5, rows: 5 });
  });

  it('long phone mazes keep corridors nearly as wide as a 5×5 on the same screen', () => {
    for (const [w, h] of [...PHONES, [393, 852] as [number, number], [852, 393] as [number, number], [320, 568] as [number, number], [568, 320] as [number, number]]) {
      const fit = fitGrid('medium', w, h);
      const square = fitGrid('easy', w, h).corridorPx;
      expect(fit.corridorPx, `${w}x${h}`).toBeGreaterThanOrEqual(Math.min(MIN_PHONE_CORRIDOR_PX, square * PHONE_CORRIDOR_SHARE) - 1e-9);
    }
  });

  it('the maze sits in the middle of a portrait phone, clear of the top bar and the corner friend', () => {
    for (const [w, h] of PHONES.filter(([w, h]) => h > w)) {
      const fit = fitGrid('medium', w, h);
      const side: Side = entranceAxes(fit.grid).horizontal ? 'right' : 'bottom';
      const L = computeLayout({ vw: w, vh: h, grid: fit.grid, entranceSide: side });
      for (const box of entranceBoxes(L, fit.grid, side)) {
        expect(inside(box, w, h)).toBe(true);
        expect(overlaps(box, L.reset)).toBe(false);
        expect(overlaps(box, L.friendVisible)).toBe(false);
      }
      const mid = L.board.y + L.board.h / 2;
      // On the shortest phones the strip for the friend and "Wróć" keeps it a little above the middle.
      expect(Math.abs(mid - h / 2)).toBeLessThan(h * 0.08);
      expect(L.board.y).toBeGreaterThan(L.clusterRect.y + L.clusterRect.h);
      expect(L.board.x).toBeGreaterThanOrEqual(0);
      expect(L.board.x + L.board.w).toBeLessThanOrEqual(w);
    }
  });

  it('the quest card is near the middle and the smaller friend never reaches under it', () => {
    for (const [w, h] of PHONES.filter(([w, h]) => h > w)) {
      const { card, character } = introLayout(w, h);
      expect(character.h).toBeLessThanOrEqual(h * 0.32 + 0.5);
      expect(card.y).toBeGreaterThanOrEqual(portraitTopBar(w, h) - 0.5);
      expect(card.y + card.h).toBeLessThanOrEqual(character.y + character.h * 0.07);
      expect(Math.abs(card.y + card.h / 2 - h / 2)).toBeLessThan(h * 0.15);
    }
  });

  it('mazes stay simple on phones: the level is capped, easier levels stay as they are', () => {
    expect(capDifficulty('grand', PHONE_LEVEL)).toBe('medium');
    expect(capDifficulty('easy', PHONE_LEVEL)).toBe('easy');
    expect(capDifficulty('medium', PHONE_LEVEL)).toBe('medium');
  });
});

describe('the reward journey (TRAILER_POLISH addendum §4)', () => {
  const PHONES: Array<[number, number]> = [[390, 844], [393, 852], [360, 780], [375, 667], [844, 390], [780, 360]];
  const ALL: Array<[number, number]> = [...VIEWPORTS, ...PHONES];
  /** Every grid the game can show on this screen, with each side its entrance may open on. */
  const cases = (vw: number, vh: number): Array<{ grid: GridSpec; side: Side; difficulty: Difficulty }> => {
    const out: Array<{ grid: GridSpec; side: Side; difficulty: Difficulty }> = [];
    for (const d of ['easy', 'medium', ...LEVELS] as Difficulty[]) {
      const level = isPhone(vw, vh) ? capDifficulty(d, PHONE_LEVEL) : d;
      const { grid } = fitGrid(level, vw, vh);
      const axes = entranceAxes(grid);
      if (axes.vertical) out.push({ grid, side: 'bottom', difficulty: d });
      if (axes.horizontal) out.push({ grid, side: 'right', difficulty: d });
    }
    return out;
  };

  it('"Kolejna przygoda" never covers the board, its entrance or the friend, and stays a big target', () => {
    for (const [vw, vh] of ALL) {
      for (const id of FRIENDS) {
        for (const { grid, side, difficulty } of cases(vw, vh)) {
          const L = computeLayout({ vw, vh, grid, entranceSide: side, friend: friendFrame(id) });
          const tag = `${vw}x${vh} ${id} ${difficulty} ${grid.cols}x${grid.rows} ${side}`;
          expect(overlaps(L.next, L.board), tag).toBe(false);
          expect(overlaps(L.next, L.extent), tag).toBe(false);
          for (const e of entranceBoxes(L, grid, side)) expect(overlaps(L.next, e), tag).toBe(false);
          expect(overlaps(L.next, L.friendVisible), tag).toBe(false);
          for (const r of [L.clusterRect, L.home, L.hint]) expect(overlaps(L.next, r), tag).toBe(false);
          expect(inside(L.next, vw, vh), tag).toBe(true);
          // Lower right, where "Wróć" lives while drawing.
          expect(L.next.x + L.next.w / 2, tag).toBeGreaterThan(vw / 2);
          expect(L.next.y + L.next.h, tag).toBeCloseTo(vh - 12, 5);
          expect(L.next.w, tag).toBeGreaterThanOrEqual(100);
          expect(L.next.h, tag).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
        }
      }
    }
  });

  it('the banner sits at the top in the middle of the screen, clear of the round buttons and of every corridor', () => {
    for (const [vw, vh] of ALL) {
      for (const id of FRIENDS) {
        for (const { grid, side } of cases(vw, vh)) {
          const L = computeLayout({ vw, vh, grid, entranceSide: side, friend: friendFrame(id) });
          const b = bannerRect(L);
          const tag = `${vw}x${vh} ${id} ${grid.cols}x${grid.rows} ${side}`;
          expect(inside(b, vw, vh), tag).toBe(true);
          expect(b.x, tag).toBeGreaterThanOrEqual(12);
          expect(b.h, tag).toBeGreaterThanOrEqual(40);
          // Centred on the screen, wherever the board stands, and wide enough for its words.
          expect(b.x + b.w / 2, tag).toBeCloseTo(vw / 2, 5);
          expect(b.w, tag).toBeGreaterThanOrEqual(160);
          expect(overlaps(b, L.clusterRect), tag).toBe(false);
          expect(overlaps(b, L.home), tag).toBe(false);
          // Never down to the first row's corridors.
          const corridorTop = L.transform.oy + (0.5 - CORRIDOR_RADIUS) * L.transform.pitch;
          expect(b.y + b.h, tag).toBeLessThanOrEqual(corridorTop);
        }
      }
    }
  });

  it('on the smallest phone the banner keeps its words and the middle, under the round buttons', () => {
    const f = friendFrame('bill');
    const { grid } = fitGrid('medium', 320, 568, f);
    const L = computeLayout({ vw: 320, vh: 568, grid, entranceSide: 'bottom', friend: f });
    const b = bannerRect(L);
    expect(b.x + b.w / 2).toBeCloseTo(160, 5);
    expect(b.w).toBeGreaterThanOrEqual(160);
    for (const r of [L.clusterRect, L.home]) expect(overlaps(b, r)).toBe(false);
  });

  it('the open collection leaves the friend and "Kolejna przygoda" their corners', () => {
    for (const [vw, vh] of ALL) {
      for (const id of FRIENDS) {
        const f = friendFrame(id);
        const { grid } = fitGrid('medium', vw, vh, f);
        const L = computeLayout({ vw, vh, grid, entranceSide: entranceAxes(grid).vertical ? 'bottom' : 'right', friend: f });
        const c = collectionFrame(vw, vh, f, L.next);
        const tag = `${vw}x${vh} ${id}`;
        const content: Rect = { x: c.pad.left, y: c.pad.top, w: vw - c.pad.left - c.pad.right, h: vh - c.pad.top - c.pad.bottom };
        expect(content.w, tag).toBeGreaterThan(vw * 0.5);
        expect(content.h, tag).toBeGreaterThan(vh * 0.5);
        expect(overlaps(content, c.friendVisible!), tag).toBe(false);
        expect(overlaps(content, L.next), tag).toBe(false);
        expect(overlaps(c.friendVisible!, L.next), tag).toBe(false);
        // The friend stands on the bottom edge at the lower left.
        expect(c.friend!.y + c.friend!.h, tag).toBeCloseTo(vh, 5);
        expect(c.friendVisible!.x + c.friendVisible!.w / 2, tag).toBeLessThan(vw / 2);
        // "Kolejna przygoda" grown to its label (up to 300 px wide, to the left) is still clear.
        const wide: Rect = { x: L.next.x + L.next.w - 300, y: L.next.y, w: 300, h: L.next.h };
        const cw = collectionFrame(vw, vh, f, wide);
        const board: Rect = { x: cw.pad.left, y: cw.pad.top, w: vw - cw.pad.left - cw.pad.right, h: vh - cw.pad.top - cw.pad.bottom };
        expect(overlaps(board, wide), `${tag} wide`).toBe(false);
        expect(board.w, `${tag} wide`).toBeGreaterThan(vw * 0.5);
        expect(board.h, `${tag} wide`).toBeGreaterThan(vh * 0.5);
      }
    }
  });
});

describe('tap areas of friends standing side by side', () => {
  const box = (x: number, w: number): Rect => ({ x, y: 700, w, h: 90 });
  const clear = (strips: Rect[]): boolean => strips.every((a, i) => strips.every((b, j) => i === j || a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6));
  // The five on a 390 px phone, as wide as they are painted there: the thin ones are 38 and 44 px.
  const phone = [box(8, 98), box(135, 38), box(180, 74), box(256, 68), box(333, 44)];

  it('gives every friend on a phone a finger-wide area, none over another and none off the screen', () => {
    const strips = tapStrips(phone, 390);
    for (const s of strips) {
      expect(s.w).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
      expect(s.h).toBeGreaterThanOrEqual(MIN_CONTROL_PX);
      expect(inside(s, 390, 844)).toBe(true);
    }
    expect(clear(strips)).toBe(true);
    // Each area still holds the middle of its own friend, in the order given.
    strips.forEach((s, i) => {
      const b = phone[i] as Rect;
      expect(b.x + b.w / 2).toBeGreaterThan(s.x);
      expect(b.x + b.w / 2).toBeLessThan(s.x + s.w);
    });
  });

  it('leaves wide friends that stand clear of each other as they are', () => {
    const wide = [box(40, 200), box(300, 120), box(500, 180)];
    expect(tapStrips(wide, 1180)).toEqual(wide);
  });

  it('keeps five crowded friends apart inside a narrow screen, whatever their order', () => {
    const crowded = [box(270, 40), box(0, 40), box(262, 40), box(20, 40), box(10, 40)];
    const strips = tapStrips(crowded, 300);
    expect(clear(strips)).toBe(true);
    for (const s of strips) {
      expect(s.w).toBeGreaterThanOrEqual(MIN_CONTROL_PX - 1e-6);
      expect(inside(s, 300, 844)).toBe(true);
    }
  });
});

describe('a bush never covers a face (owner, 7 December 2026)', () => {
  const face = { x: 100, y: 100, w: 200, h: 200 };
  it('leaves a plant that is clear of the face alone', () => {
    expect(plantClearOfFace({ x: 50, bottom: 600, w: 80, h: 200 }, face, 40)).toEqual({ dx: 0, dy: 0 });
    expect(plantClearOfFace({ x: 200, bottom: 600, w: 300, h: 290 }, face, 40)).toEqual({ dx: 0, dy: 0 });
  });
  it('moves a plant aside when that is enough, away from the middle of the face', () => {
    const p = plantClearOfFace({ x: 90, bottom: 400, w: 100, h: 300 }, face, 40);
    expect(p).toEqual({ dx: -30, dy: 0 });
    const q = plantClearOfFace({ x: 310, bottom: 400, w: 100, h: 300 }, face, 40);
    expect(q).toEqual({ dx: 30, dy: 0 });
  });
  it('otherwise moves it aside as far as allowed and then down until its top clears the face', () => {
    const plant = { x: 180, bottom: 400, w: 100, h: 300 };
    const { dx, dy } = plantClearOfFace(plant, face, 20, 4);
    expect(dx).toBe(-20);
    expect(plant.bottom + dy - plant.h * 0.9).toBeCloseTo(face.y + face.h + 4);
  });
  it("keeps every friend's quest-stage bush off her face", () => {
    for (const id of ['tiny', 'bill', 'mazu', 'rocky', 'giganto'] as const) {
      const box = introCharacterRect(1180, 820, friendFrame(id));
      const top = 820 + baseHidden(id, box.h) + Math.round(box.h * 0.05) - box.h;
      const f = faceRect(id, { x: box.x, y: top, w: box.w, h: box.h });
      const fw = Math.max(70, box.w * 0.5);
      const fern = { x: box.x + box.w * 0.12 + fw * 0.32, bottom: 820 + fw * 0.12, w: fw, h: fw * (384 / 362) };
      const { dx, dy } = plantClearOfFace(fern, f, box.w * 0.12);
      const x = fern.x + dx;
      const clearSide = x + fern.w * 0.4 <= f.x || x - fern.w * 0.4 >= f.x + f.w;
      expect(clearSide || fern.bottom + dy - fern.h * 0.9 >= f.y + f.h).toBe(true);
    }
  });
});
