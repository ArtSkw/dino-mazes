/**
 * The leaf curtain "giant leaves": the placement rule at any size of screen. What a piece hides is read
 * from its painting (tests/domain/fixtures/curtainCover.ts).
 */
import { describe, expect, it } from 'vitest';
import { ASSETS, CURTAIN_LEAVES, type CurtainLeaf } from '../../src/game/assets';
import { hinge, leafBox, leafGone, leafPlace, leafSweep, sweepReach, type LeafPlace } from '../../src/platform/leafCurtain';
import { hides, on } from './fixtures/curtainCover';

const SIZES = [[360, 640], [390, 844], [360, 740], [430, 932], [320, 568], [768, 1024], [820, 1180], [1024, 1366], [900, 900], [1024, 768], [1180, 820], [1366, 1024], [1366, 768], [844, 390], [667, 375], [932, 430], [1600, 800], [1920, 1080], [2560, 1080]] as const;
const BANKS = ['pool', 'bank'] as const;

describe.each(SIZES)('on %i x %i', (vw, vh) => {
  it('shut, the two dark banks alone leave no gap, whichever way each of them sways', () => {
    const at = { pool: leafPlace('pool', 'shut', vw, vh), bank: leafPlace('bank', 'shut', vw, vh) };
    for (let i = 0; i <= 40; i++) {
      for (let j = 0; j <= 40; j++) {
        const [x, y] = [(i / 40) * vw, (j / 40) * vh];
        const always = BANKS.some((n) => [-3, -1.5, 0, 1.5, 3].every((turn) => hides(n, at[n], x, y, turn)));
        expect(always, `${Math.round(x)}, ${Math.round(y)}`).toBe(true);
      }
    }
  });

  it('waiting, a little apart, the straight edges of the banks stay outside the screen', () => {
    for (const n of BANKS) {
      const at = leafPlace(n, 'waiting', vw, vh);
      for (const turn of [-1, 0, 1]) {
        for (let i = 0; i <= 40; i++) {
          // Along the edges of the screen: over the bank's top, under its foot or beside it there is no screen.
          for (const [x, y] of [[(i / 40) * vw, 0], [(i / 40) * vw, vh]] as const) expect(on(n, at, x, y, turn)[1]).toSatisfy((v: number) => v > 0.005 && v < 0.995);
          const [u] = on(n, at, n === 'pool' ? 0 : vw, (i / 40) * vh, turn);
          expect(n === 'pool' ? u : 1 - u).toBeGreaterThan(0.005);
        }
      }
    }
  });

  it('gone, every leaf with its shadow is out of the screen, from both of its places', () => {
    for (const name of CURTAIN_LEAVES) {
      for (const state of ['shut', 'waiting'] as const) {
        const at = leafGone(name, leafPlace(name, state, vw, vh), vw, vh);
        const box = leafBox(name, at.w);
        const [c, s] = [Math.cos((at.r * Math.PI) / 180), Math.sin((at.r * Math.PI) / 180)];
        const corners = [[0, 0], [box.width, 0], [0, box.height], [box.width, box.height]].map(([x, y]) => [at.x + (x! - box.x) * c - (y! - box.y) * s, at.y + (x! - box.x) * s + (y! - box.y) * c] as const);
        const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
        expect(Math.max(...xs) < 0 || Math.min(...xs) > vw || Math.max(...ys) < 0 || Math.min(...ys) > vh, `${name} ${state}`).toBe(true);
      }
    }
  });

  it("the opening's sweep: neither the line between the two places nor the straight edges of the banks show", () => {
    const { from, to } = sweepReach(vw, vh);
    expect(Math.min(from, to)).toBeGreaterThan(0);
    const at = Object.fromEntries(CURTAIN_LEAVES.map((n) => [n, leafSweep(n, 0, vw, vh)])) as Record<CurtainLeaf, LeafPlace>;
    const front = CURTAIN_LEAVES.filter((n) => n !== 'pool' && n !== 'bank');
    // (The bank on the right lies over the pool: the pool's edge is under it, its own is under the big leaves.)
    const cut = at.bank.x + (1 - hinge('bank')[0]) * at.bank.w;
    for (let j = 0; j <= 80; j++) {
      const y = (j / 80) * vh;
      expect(CURTAIN_LEAVES.some((n) => hides(n, at[n], 0, y)), `the line at ${Math.round(y)}`).toBe(true);
      expect(front.some((n) => hides(n, at[n], cut, y)), `the bank's edge at ${Math.round(y)}`).toBe(true);
    }
  });
});

it('no leaf is there twice', () => {
  expect(new Set(CURTAIN_LEAVES.map((n) => ASSETS.curtain[n].image)).size).toBe(CURTAIN_LEAVES.length);
});
