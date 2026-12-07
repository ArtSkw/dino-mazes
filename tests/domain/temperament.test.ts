import { describe, expect, it } from 'vitest';
import {
  CELEBRATION,
  chartDuration,
  JOY_FRAME,
  joyHold,
  lookChart,
  LOOK,
  TEMPER_DEFAULT,
  temperCheer,
  temperOf,
  anticipation,
  stompChart,
  STOMP,
} from '../../src/game/actorTiming';

const all = (): boolean => true;

describe('temperament (motion only, no new frames)', () => {
  it('leaves friends without a temperament exactly as before', () => {
    expect(temperOf('tiny')).toBe(TEMPER_DEFAULT);
    expect(temperCheer(CELEBRATION, TEMPER_DEFAULT).map((s) => s.ms)).toEqual(CELEBRATION.map((s) => s.ms));
    expect(joyHold(2200, TEMPER_DEFAULT)).toEqual([{ frame: JOY_FRAME, ms: 2200 }]);
    expect(lookChart(all, 2000, TEMPER_DEFAULT, false)).toBeNull();
  });

  it('gives Mazu, Rocky and Bill their own tempo, landing and pump beats', () => {
    const mazu = temperCheer(CELEBRATION, temperOf('mazu'));
    const bill = temperCheer(CELEBRATION, temperOf('bill'));
    expect(chartDuration(mazu)).toBeLessThan(chartDuration(CELEBRATION));
    expect(chartDuration(bill)).toBeGreaterThan(chartDuration(CELEBRATION));
    const lands = mazu.filter((s) => s.frame === 'celebration-28').map((s) => s.stretch);
    expect(lands[0]).toBe(temperOf('mazu').land);
    expect(lands.slice(1).every((x) => x === temperOf('mazu').pump)).toBe(true);
    expect(mazu.every((s) => s.ms >= 33)).toBe(true);
    expect(temperOf('rocky').squash).toBeGreaterThan(temperOf('bill').squash);
  });

  it('opens the held smile with bounces and keeps the hold length', () => {
    const t = temperOf('mazu');
    const steps = joyHold(2200, t);
    expect(chartDuration(steps)).toBe(2200);
    expect(steps.filter((s) => s.stretch).length).toBe(t.bounces);
    expect(steps.every((s) => s.frame === JOY_FRAME)).toBe(true);
    // A short hold drops bounces rather than overrunning.
    expect(chartDuration(joyHold(400, t))).toBe(400);
  });

  it('looks at the gift, then smiles, in exactly the hold', () => {
    const steps = lookChart(all, 2100, temperOf('rocky'), false);
    expect(steps).not.toBeNull();
    const s = steps ?? [];
    const watch = s.filter((x) => x.frame === LOOK).reduce((a, x) => a + x.ms, 0);
    expect(watch / 2100).toBeGreaterThan(0.5);
    expect(s.some((x) => x.frame === JOY_FRAME)).toBe(true);
    expect(chartDuration(s.filter((x) => x.frame !== 'idle-00' && x.frame !== 'mouth-a'))).toBe(2100);
    expect(lookChart((f) => f !== LOOK, 2100, temperOf('rocky'), false)).toBeNull();
  });

  it('anticipation takes a depth', () => {
    expect(anticipation(100, 180, 0.075)).toBeCloseTo(-0.075, 6);
    expect(anticipation(80)).toBeCloseTo(-0.04, 6);
  });

  it('Giganto does not cheer: he looks over the board and stomps once, before the treasure performs', () => {
    const t = temperOf('giganto');
    expect(t.stomp).toBe(true);
    expect([t.sparkles, t.bounces, t.pump, t.squash]).toEqual([0, 0, 0, 0]);
    const chart = stompChart(all);
    expect(chart).not.toBeNull();
    const steps = chart ?? [];
    // Only V3 frames he has (no arms-up pose, no painted breakdowns).
    expect(steps.every((s) => /^(drawing-(09|10|11)|celebration-31)$/.test(s.frame))).toBe(true);
    const stomps = steps.filter((s) => s.accent === 'stomp');
    expect(stomps).toHaveLength(1);
    expect(stomps[0]?.stretch).toBe(STOMP.land);
    expect(stomps[0]?.stretch).toBeLessThan(0);
    // With the lead-in from the plate (116 ms) the stomp lands before the treasure performs at 1.2 s.
    const at = steps.slice(0, steps.indexOf(stomps[0]!)).reduce((a, s) => a + s.ms, 0);
    expect(116 + at).toBeLessThan(1000);
    expect(steps.filter((s) => s.lift).map((s) => s.lift)).toEqual([STOMP.rise]);
    expect(steps.at(-1)?.frame).toBe(JOY_FRAME);
    // Without the look frames there is no stomp (the plain cheer plays instead).
    expect(stompChart((f) => f !== LOOK)).toBeNull();
  });

  it('nobody else stomps', () => {
    for (const id of ['tiny', 'bill', 'mazu', 'rocky']) expect(temperOf(id).stomp).toBeFalsy();
  });
});

describe('passages and Giganto greeting (decisions 11 and 12, 7 December 2026)', () => {
  const all = (): boolean => true;

  it('every friend rises on a calm spring: no faster than 350 ms to arrive (300 ms at the quicker pace), Giganto slowest', async () => {
    const { pinnedPopUp } = await import('../../src/game/motion');
    const { passageOf, PASSAGE_PACE } = await import('../../src/game/actorTiming');
    const arrive = (id: string, tier: 'stageHz' | 'cornerHz'): number => {
      const p = passageOf(id);
      return pinnedPopUp(p.zeta, p[tier], p.amount).arrival;
    };
    for (const id of ['tiny', 'mazu', 'rocky', 'bill', 'giganto']) {
      expect(arrive(id, 'cornerHz')).toBeGreaterThanOrEqual(350);
      expect(arrive(id, 'stageHz')).toBeGreaterThanOrEqual(arrive(id, 'cornerHz'));
      expect(passageOf(id).zeta).toBeGreaterThanOrEqual(0.7);
    }
    for (const id of ['tiny', 'mazu', 'rocky', 'bill']) expect(arrive('giganto', 'stageHz')).toBeGreaterThan(arrive(id, 'stageHz'));
    // From the second maze on, passages run at PASSAGE_PACE: still never a snap.
    for (const id of ['tiny', 'mazu', 'rocky', 'bill', 'giganto']) {
      const p = passageOf(id);
      expect(pinnedPopUp(p.zeta, p.cornerHz / PASSAGE_PACE, p.amount).arrival).toBeGreaterThanOrEqual(300);
    }
    expect(passageOf('giganto').sinkMs).toBeGreaterThan(passageOf('bill').sinkMs);
    expect(passageOf('bill').sinkMs).toBeGreaterThan(passageOf('tiny').sinkMs);
  });

  it('Giganto greets with one slow raised hand: about 2 s, held up, never the quick double wave', async () => {
    const { greetChart, waveChart } = await import('../../src/game/actorTiming');
    const corner = greetChart(all, 'corner', true)!;
    expect(corner[0]?.frame).toBe('mouth-a');
    expect(chartDuration(corner)).toBeGreaterThan(1800);
    expect(chartDuration(corner)).toBeGreaterThan(2 * chartDuration(waveChart(all, 'corner', true, 'giganto')));
    // One beat: 20 → 21 once, and the hand-up pose holds longest.
    expect(corner.filter((s) => s.frame === 'encouragement-21')).toHaveLength(1);
    const longest = corner.reduce((a, b) => (b.ms > a.ms ? b : a));
    expect(longest.frame).toBe('encouragement-20');
    // No frame flickers by: every step holds at least 100 ms.
    expect(Math.min(...corner.map((s) => s.ms))).toBeGreaterThanOrEqual(100);
    // The stage tier has no 17 or 23; the greeting keeps its length without them.
    const stageFrames = new Set(['encouragement-16', 'encouragement-18', 'encouragement-19', 'encouragement-20', 'encouragement-21', 'encouragement-22', 'mouth-a', 'wave-a', 'wave-b', 'wave-c']);
    const stage = greetChart((f) => stageFrames.has(f), 'stage', false)!;
    expect(stage.every((s) => stageFrames.has(s.frame))).toBe(true);
    expect(Math.abs(chartDuration(stage) - (chartDuration(corner) - 100))).toBeLessThan(10);
    // Breakdowns not loaded yet: the same slow greeting, their time on the frame before.
    const early = greetChart((f) => !f.startsWith('wave-'), 'corner', false)!;
    expect(early.some((s) => s.frame.startsWith('wave-'))).toBe(false);
    expect(chartDuration(early)).toBe(chartDuration(greetChart(all, 'corner', false)!));
    // Without a V3 pose there is no greeting (the actor falls back to the wave).
    expect(greetChart((f) => f !== 'encouragement-20', 'corner', true)).toBeNull();
    expect(temperOf('giganto').greet).toBe(true);
    for (const id of ['tiny', 'mazu', 'rocky', 'bill']) expect(temperOf(id).greet).toBeFalsy();
  });
});
