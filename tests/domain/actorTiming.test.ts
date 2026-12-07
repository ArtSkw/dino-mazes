import { describe, expect, it } from 'vitest';
import {
  anticipation,
  approach,
  armsDown,
  ARMS_UP,
  AWE,
  aweChart,
  BLINK,
  BLINK_OUT,
  celebrationChart,
  CELEBRATION_C2,
  joyOut,
  RECHEER_C2,
  recheerChart,
  STAGE_WAVE_C2,
  WAVE_C2,
  waveChart,
  type Has,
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
import { cornerGroupOf, hasPaintedFrame, stageGroupOf } from '../../src/game/characterTextures';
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

describe('painted breakdowns and awe (§2.1 C2, §4b A1/A6)', () => {
  const C2_FRAMES = ['wave-a', 'wave-b', 'wave-c', 'mouth-a', 'cel-a', 'cel-b', 'cel-c', 'cel-d', 'awe-1', 'awe-2'];
  /** A friend with every V3 frame and, optionally, some pilot frames. */
  const friend =
    (...extra: string[]): Has =>
    (f) =>
      !C2_FRAMES.includes(f) || extra.includes(f);
  const plain = friend();
  const pilot = friend(...C2_FRAMES);
  const frames = (steps: readonly { frame: string }[]): string[] => steps.map((s) => s.frame);

  it('plays the C1 charts for a friend without the frames, the C2 charts with them', () => {
    expect(waveChart(plain, 'corner', true)).toEqual([...WAVE]);
    expect(waveChart(plain, 'stage', true)).toEqual([...STAGE_WAVE]);
    expect(celebrationChart(plain)).toEqual([...CELEBRATION]);
    expect(recheerChart(plain)).toEqual([...RECHEER]);
    expect(waveChart(pilot, 'corner', false)).toEqual([...WAVE_C2]);
    expect(waveChart(pilot, 'stage', false)).toEqual([...STAGE_WAVE_C2]);
    expect(celebrationChart(pilot)).toEqual([...CELEBRATION_C2]);
    expect(recheerChart(pilot)).toEqual([...RECHEER_C2]);
  });

  it('follows the C2 table: wave and celebration with their breakdowns in place', () => {
    expect(frames(WAVE_C2).join(' ')).toBe(
      'encouragement-16 wave-a encouragement-17 encouragement-18 wave-b encouragement-19 encouragement-20 encouragement-21 encouragement-20 encouragement-21 encouragement-22 wave-c encouragement-23',
    );
    expect(WAVE_C2.find((s) => s.stretch)).toMatchObject({ frame: 'encouragement-19', stretch: 0.03, ms: 66 });
    const cel = frames(CELEBRATION_C2);
    expect(cel.slice(0, 7)).toEqual(['cel-a', 'celebration-24', 'celebration-25', 'celebration-26', 'cel-b', 'celebration-27', 'celebration-28']);
    expect(cel.slice(-4)).toEqual(['celebration-28', 'cel-c', 'cel-d', 'celebration-30']);
    expect(CELEBRATION_C2.find((s) => s.stretch)).toMatchObject({ frame: 'celebration-28', stretch: 0.06, ms: 130 });
    // Arms up lands ≈ 400 ms after a celebration starts from the plate (lead-in 116 + 282).
    expect(116 + stepStart(CELEBRATION_C2, 6)).toBe(398);
    expect(frames(RECHEER_C2).slice(0, 4)).toEqual(['celebration-26', 'cel-b', 'celebration-27', 'celebration-28']);
    // Every new frame is a quick in-between (≤ 100 ms), never a hold.
    for (const s of [...WAVE_C2, ...STAGE_WAVE_C2, ...CELEBRATION_C2, ...RECHEER_C2]) if (C2_FRAMES.includes(s.frame)) expect(s.ms).toBeLessThanOrEqual(100);
  });

  it("places each friend's wave breakdowns where her own arm travels", () => {
    const wave = (id: string, tier: 'corner' | 'stage'): string => frames(waveChart(pilot, tier, false, id)).join(' ').replaceAll('encouragement-', '');
    expect(wave('bill', 'corner')).toBe('16 wave-a 17 18 wave-b 19 20 21 20 21 wave-c 22 23');
    expect(wave('mazu', 'corner')).toBe('16 wave-a wave-b 17 18 19 20 21 20 21 wave-c 22 23');
    expect(wave('rocky', 'corner')).toBe('16 wave-a 17 18 wave-b 19 20 21 20 21 22 wave-c 23');
    expect(wave('giganto', 'corner')).toBe('16 17 18 19 wave-a wave-b 20 21 20 21 wave-c 22 23');
    // The stage has no 17 or 23: a raise out of 16 bridges to 18, a drop out of the last frame ends the chart.
    expect(wave('mazu', 'stage')).toBe('16 wave-a wave-b 18 19 20 21 20 21 wave-c 22');
    expect(wave('rocky', 'stage')).toBe('16 wave-a 18 wave-b 19 20 21 20 21 22 wave-c');
    // Miłka keeps her hand-timed pilot chart; a friend without the frames plays C1.
    expect(waveChart(pilot, 'corner', false, 'tiny')).toEqual([...WAVE_C2]);
    expect(waveChart(plain, 'corner', false, 'bill')).toEqual([...WAVE]);
    for (const id of ['bill', 'mazu', 'rocky', 'giganto']) {
      for (const tier of ['corner', 'stage'] as const) {
        const steps = waveChart(pilot, tier, false, id);
        // Every breakdown once, each a quick in-between; the chart stays within 15 % of the plain wave.
        for (const b of ['wave-a', 'wave-b', 'wave-c']) expect(steps.filter((s) => s.frame === b), `${id} ${tier} ${b}`).toHaveLength(1);
        for (const s of steps) if (s.frame.startsWith('wave-')) expect(s.ms).toBeLessThanOrEqual(66);
        const plainMs = chartDuration(tier === 'stage' ? STAGE_WAVE : WAVE);
        expect(Math.abs(chartDuration(steps) - plainMs) / plainMs).toBeLessThan(0.15);
      }
    }
  });

  it('falls back as a whole: a chart with one missing breakdown plays C1', () => {
    expect(waveChart(friend('wave-a', 'wave-b'), 'corner', false)).toEqual([...WAVE]);
    expect(celebrationChart(friend('cel-a', 'cel-b', 'cel-c'))).toEqual([...CELEBRATION]);
    // The stage needs only the wave breakdowns (they arrive in their own atlas).
    expect(waveChart(friend('wave-a', 'wave-b', 'wave-c'), 'stage', false)).toEqual([...STAGE_WAVE_C2]);
  });

  it('puts M-a between the plate and an open mouth, both ways', () => {
    expect(waveChart(pilot, 'corner', true)[0]).toEqual({ frame: 'mouth-a', ms: 33 });
    expect(waveChart(pilot, 'stage', true)[0]).toEqual({ frame: 'mouth-a', ms: 33 });
    expect(waveChart(pilot, 'corner', false)[0]?.frame).toBe('encouragement-16');
    // M-a alone (e.g. on the welcome screen, without `more`) still opens the mouth softly.
    expect(waveChart(friend('mouth-a'), 'corner', true)).toEqual([{ frame: 'mouth-a', ms: 33 }, ...WAVE]);
    expect(frames(joyOut(pilot))).toEqual(['mouth-a', 'idle-00', 'idle-00']);
    expect(joyOut(plain)).toEqual([...BLINK_OUT]);
  });

  it('awe: blink in, awe-1, a delighted inhale, held until holdMs, blink out', () => {
    const steps = aweChart(pilot, 4000, seq(0.5), true);
    expect(steps.slice(0, 2).map((s) => s.eyes)).toEqual(['idle-03', 'idle-04']);
    expect(frames(steps.slice(2, 4))).toEqual(['awe-1', 'awe-2']);
    expect(steps[3]?.stretch).toBe(AWE.lift);
    expect(steps.slice(-2)).toEqual([...BLINK_OUT]);
    // In + hold take exactly holdMs; the way out is the blink.
    expect(chartDuration(steps)).toBe(4000 + chartDuration(BLINK_OUT));
    // A long hold breathes in again now and then; never a still longer than the max gap.
    const long = aweChart(pilot, 12000, seq(0, 1, 0.5), false);
    expect(chartDuration(long) - chartDuration(BLINK_OUT)).toBe(12000);
    expect(long.filter((s) => s.frame === 'awe-2').length).toBeGreaterThanOrEqual(3);
    for (const s of long) if (s.frame === 'awe-1') expect(s.ms).toBeLessThanOrEqual(AWE.max + AWE.again + 600);
    // From a pose (not the plate): no lead-in blink, a soft dip on arrival.
    expect(long[0]).toMatchObject({ frame: 'awe-1', dip: true });
  });

  it('awe without the frames holds the content smile, then closes the way the cheer does', () => {
    const steps = aweChart(plain, 3000, seq(0.5), false);
    expect(steps[0]).toEqual({ frame: 'celebration-31', ms: 3000 });
    expect(steps.slice(1)).toEqual([...BLINK_OUT]);
    const fromPlate = aweChart(plain, 3000, seq(0.5), true);
    expect(chartDuration(fromPlate.slice(0, 3))).toBe(3000);
  });

  it('a short awe still shows the inhale', () => {
    const steps = aweChart(pilot, 200, seq(0.5), false);
    expect(frames(steps).slice(0, 2)).toEqual(['awe-1', 'awe-2']);
  });

  it('brings a cheer down through the breakdowns when it has them', () => {
    expect(frames(armsDown(pilot))).toEqual(['cel-c', 'cel-d', 'celebration-30']);
    expect(frames(armsDown(plain))).toEqual(['celebration-30']);
    expect(ARMS_UP.has('celebration-28') && ARMS_UP.has('cel-b')).toBe(true);
  });

  it('the manifest lists the pilot frames for the friends that have them, in the atlas they are looked up in', () => {
    for (const id of Object.keys(ASSETS.characters) as CharacterId[]) {
      const extra = ASSETS.characters[id].extraFrames;
      if (!extra) continue;
      for (const f of extra.wave ?? []) expect(cornerGroupOf(f), f).toBe('wave');
      for (const f of extra.more ?? []) expect(cornerGroupOf(f), f).toBe('more');
      for (const f of extra.stageExtra ?? []) expect(stageGroupOf(id, f), f).toBe('stageExtra');
      for (const f of [...(extra.wave ?? []), ...(extra.more ?? [])]) expect(hasPaintedFrame(id, f), f).toBe(true);
    }
    expect(hasPaintedFrame('tiny', 'awe-1')).toBe(!!ASSETS.characters.tiny.extraFrames?.more?.includes('awe-1'));
    expect(hasPaintedFrame('giganto', 'awe-1')).toBe(!!ASSETS.characters.giganto.extraFrames?.more?.includes('awe-1'));
    expect(hasPaintedFrame('giganto', 'awe-3')).toBe(false);
    expect(hasPaintedFrame('giganto', 'celebration-31')).toBe(true);
    expect(stageGroupOf('giganto', 'encouragement-16')).toBe('stage');
  });
});
