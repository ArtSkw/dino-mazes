import { describe, expect, it } from 'vitest';
import {
  anticipation,
  approach,
  BLINK,
  blinkSteps,
  breath,
  CELEBRATION,
  chartDuration,
  dip,
  DRAWING,
  glanceSteps,
  LEAN_MAX,
  lean,
  leanLimits,
  nextBlinkDelay,
  nextGlanceDelay,
  RECHEER,
  settle,
  SETTLE_MS,
  STAGE_WAVE,
  stepAt,
  stepStart,
  talkSteps,
  WAVE,
} from '../../src/game/actorTiming';
import { ASSETS } from '../../src/game/assets';
import type { CharacterId } from '../../src/domain/types';

/** Deterministic random source cycling through `values`. */
const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length] as number;
};

describe('blink chart', () => {
  it('is half 33 → closed 83 → half 50 (166 ms), asymmetric', () => {
    const steps = blinkSteps(seq(0.9));
    expect(steps.map((s) => [s.eyes, s.ms])).toEqual([
      ['idle-03', 33],
      ['idle-04', 83],
      ['idle-05', 50],
    ]);
    expect(chartDuration(steps)).toBe(166);
    expect(steps.every((s) => s.frame === 'idle-00')).toBe(true);
  });

  it('doubles 15 % of the time with a 140 ms open gap', () => {
    const double = blinkSteps(seq(0.1));
    expect(chartDuration(double)).toBe(166 * 2 + BLINK.gap);
    expect(double[3]).toEqual({ frame: 'idle-00', ms: 140 });
    expect(blinkSteps(seq(0.15)).length).toBe(3);
  });

  it('comes every 2.6–5.5 s (4–6 s reduced), a plain 100 ms swap when reduced', () => {
    expect(nextBlinkDelay(seq(0))).toBe(2600);
    expect(nextBlinkDelay(seq(0.999))).toBeLessThan(5500);
    expect(nextBlinkDelay(seq(0), true)).toBe(4000);
    expect(blinkSteps(seq(0.1), true)).toEqual([{ frame: 'idle-00', eyes: 'idle-04', ms: 100 }]);
  });
});

describe('glance', () => {
  it('is rarer than the blink and starts with one', () => {
    expect(nextGlanceDelay(seq(0))).toBe(6000);
    expect(nextGlanceDelay(seq(0.999))).toBeLessThan(11000);
    const g = glanceSteps(seq(0.5), 'corner');
    expect(g.slice(0, 3).map((s) => s.eyes)).toEqual(['idle-03', 'idle-04', 'idle-05']);
    expect(g.slice(3).map((s) => [s.frame, s.ms])).toEqual([
      ['idle-01', 50],
      ['idle-02', 900],
      ['idle-01', 66],
    ]);
  });

  it('holds the far look 700–1100 ms; the stage tier dips in place of the missing near frame', () => {
    expect(glanceSteps(seq(0), 'corner')[4]?.ms).toBe(700);
    expect(glanceSteps(seq(1), 'corner')[4]?.ms).toBe(1100);
    const stage = glanceSteps(seq(0), 'stage');
    expect(stage.some((s) => s.frame === 'idle-01')).toBe(false);
    expect(stage.filter((s) => s.dip).length).toBe(2);
  });
});

describe('reaction charts', () => {
  const IDS = Object.keys(ASSETS.characters) as CharacterId[];

  it('use only frames the friends have, with holds (not one even rate)', () => {
    for (const id of IDS) {
      const c = ASSETS.characters[id];
      const corner = new Set(Object.values(c.sequences).flat());
      for (const chart of [WAVE, CELEBRATION, RECHEER, DRAWING]) {
        for (const s of chart) expect(corner.has(s.frame), `${id} ${s.frame}`).toBe(true);
        expect(new Set(chart.map((s) => s.ms)).size).toBeGreaterThan(1);
      }
      const stage = new Set(Object.values(c.stageSequences).flat());
      for (const s of STAGE_WAVE) expect(stage.has(s.frame), `${id} stage ${s.frame}`).toBe(true);
    }
  });

  it('land the extreme pose with a stretch: 3 % wave, 6 % celebration', () => {
    expect(WAVE.find((s) => s.stretch)).toMatchObject({ frame: 'encouragement-19', stretch: 0.03 });
    expect(CELEBRATION.find((s) => s.stretch)).toMatchObject({ frame: 'celebration-28', stretch: 0.06 });
  });

  it('keep reactions brisk: wave under 1 s, the cheer under 1.2 s before the held pose', () => {
    expect(chartDuration(WAVE)).toBeLessThan(1000);
    expect(chartDuration(CELEBRATION)).toBeLessThan(1200);
    expect(CELEBRATION[CELEBRATION.length - 1]?.frame).toBe('celebration-30');
  });
});

describe('talk', () => {
  it('fills the time and always ends closed', () => {
    const steps = talkSteps(2000, seq(0.3, 0.7, 0.1, 0.9));
    expect(Math.abs(chartDuration(steps) - 2000)).toBeLessThanOrEqual(66 * 2);
    expect(steps[steps.length - 1]?.frame).toBe('talk-32');
    // Equal neighbours are merged into one held step.
    for (let i = 1; i < steps.length; i++) expect(steps[i]?.frame).not.toBe(steps[i - 1]?.frame);
  });

  it('follows a loudness envelope in three levels', () => {
    const steps = talkSteps(66 * 4, seq(0.9), [0, 0.3, 0.9, 0.9]);
    expect(steps.map((s) => [s.frame, s.ms])).toEqual([
      ['talk-32', 66],
      ['talk-33', 66],
      ['talk-34', 132],
      ['talk-32', 66],
    ]);
  });
});

describe('chart playback', () => {
  const chart = [
    { frame: 'a', ms: 50 },
    { frame: 'b', ms: 100 },
  ];

  it('finds the step on screen and ends after the last', () => {
    expect(stepAt(chart, 0)).toBe(0);
    expect(stepAt(chart, 49.9)).toBe(0);
    expect(stepAt(chart, 50)).toBe(1);
    expect(stepAt(chart, 149)).toBe(1);
    expect(stepAt(chart, 150)).toBe(-1);
    expect(stepStart(chart, 1)).toBe(50);
  });
});

describe('breath and lean', () => {
  it('breathes about the base: scaleY up to +1.2 %, scaleX down to −0.5 %, period 3.4 s', () => {
    expect(breath(0)).toEqual({ x: -0, y: 0 });
    expect(breath(1700).y).toBeCloseTo(0.012, 6);
    expect(breath(1700).x).toBeCloseTo(-0.005, 6);
    expect(breath(3400).y).toBeCloseTo(0, 6);
  });

  it('leans at most 0.4°, inside the limits, smoothly', () => {
    let max = 0;
    for (let t = 0; t < 6000; t += 10) max = Math.max(max, Math.abs(lean(t)));
    expect(max).toBeCloseTo(LEAN_MAX, 3);
    for (let t = 0; t < 6000; t += 10) {
      const v = lean(t, -0.001, LEAN_MAX);
      expect(v).toBeGreaterThanOrEqual(-0.001 - 1e-9);
      expect(v).toBeLessThanOrEqual(LEAN_MAX + 1e-9);
      expect(Math.abs(lean(t + 10, -0.001, LEAN_MAX) - v)).toBeLessThan(0.0002);
    }
  });

  it('never lifts the base above its margin', () => {
    for (const [ox, w, margin] of [
      [0, 300, 2],
      [0.48, 500, 2],
      [1, 200, 0.5],
      [0.3, 900, 6],
    ] as const) {
      const { lo, hi } = leanLimits(ox, w, margin);
      for (let t = 0; t < 6000; t += 25) {
        const a = lean(t, lo, hi);
        const lift = a > 0 ? ox * w * Math.sin(a) : (1 - ox) * w * Math.sin(-a);
        expect(lift).toBeLessThanOrEqual(margin + 1e-9);
      }
    }
    // Origin at the left edge: leaning toward the board never lifts anything.
    expect(leanLimits(0, 300, 0).hi).toBe(LEAN_MAX);
    expect(leanLimits(0, 300, 0).lo).toBe(-0);
  });
});

describe('anticipation, settle, dip', () => {
  it('squashes 4 % in 80 ms, holds, releases to 0', () => {
    expect(anticipation(0)).toBe(0);
    expect(anticipation(80)).toBeCloseTo(-0.04, 6);
    expect(anticipation(110, 116)).toBeCloseTo(-0.04, 6);
    expect(anticipation(116 + 120, 116)).toBe(0);
    for (let t = 1; t < 80; t++) expect(anticipation(t)).toBeLessThan(anticipation(t - 1) + 1e-12);
  });

  it('settles with a stretch that peaks at the amount and ends at 0', () => {
    let peak = 0;
    for (let t = 0; t <= SETTLE_MS; t += 1) peak = Math.max(peak, settle(t, 0.06));
    expect(peak).toBeCloseTo(0.06, 3);
    expect(settle(0, 0.06)).toBe(0);
    expect(settle(SETTLE_MS, 0.06)).toBe(0);
    expect(Math.abs(settle(SETTLE_MS - 2, 0.06))).toBeLessThan(0.001);
  });

  it('dips −0.6 % over 50 ms', () => {
    expect(dip(25)).toBeCloseTo(-0.006, 6);
    expect(dip(0)).toBe(0);
    expect(dip(50)).toBe(0);
  });

  it('blends weights back over 400 ms and away over 150 ms', () => {
    let w = 0;
    for (let t = 0; t < 400; t += 16) w = approach(w, 1, 16);
    expect(w).toBeGreaterThan(0.95);
    expect(approach(1, 0, 75)).toBeCloseTo(0.5, 6);
  });
});
