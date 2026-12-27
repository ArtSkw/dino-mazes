import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { decideOpening, localDate } from '../../src/app/controller';
import { CAST_SCALE } from '../../src/game/assets';
import { OpeningDirector, openingBeats, type OpeningHost } from '../../src/game/opening';
import { BEATS, HillOpening, hillShot, track, type HillHost, type HillMode, type Shot, type Stage } from '../../src/game/openingHill';
import { GREETERS, greetingCuts, rumbleCut } from '../../src/game/openingVoices';
import { bendPoint, REST, type Rig } from '../../src/game/puppet';
import { castSlots } from '../../src/platform/layout';
import type { CharacterId } from '../../src/domain/types';

// The openings only need Phaser's constants; the scenes are faked below.
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, Scenes: { Events: { UPDATE: 'update', POST_UPDATE: 'postupdate' } } } }));

describe('which opening plays', () => {
  it('full on the first launch of the day, short later that day, a fade with reduced motion', () => {
    expect(decideOpening('auto', false, undefined, '2026-10-14')).toBe('full');
    expect(decideOpening('auto', false, '2026-10-13', '2026-10-14')).toBe('full');
    expect(decideOpening('auto', false, '2026-10-14', '2026-10-14')).toBe('short');
    expect(decideOpening('auto', true, undefined, '2026-10-14')).toBe('fade');
  });

  it('explicit policies win; off means no opening', () => {
    expect(decideOpening('off', false, undefined, '2026-10-14')).toBeNull();
    expect(decideOpening('short', true, undefined, '2026-10-14')).toBe('short');
  });

  it('the hill plays only when asked for, and never against reduced motion', () => {
    expect(decideOpening('hill', false, '2026-10-14', '2026-10-14')).toBe('hill');
    expect(decideOpening('hill-return', false, undefined, '2026-10-14')).toBe('hill-return');
    for (const policy of ['hill', 'hill-return'] as const) expect(decideOpening(policy, true, undefined, '2026-10-14')).toBe('fade');
  });

  it('dates are local YYYY-MM-DD', () => {
    expect(localDate(new Date(2026, 9, 4, 23, 30))).toBe('2026-10-04');
  });
});

interface Played {
  at: number;
  name: string;
  gain?: number;
  rate?: number;
}

const CAST = ['giganto', 'rocky', 'tiny', 'mazu', 'bill'] as const;

/** Runs the real director on a fake scene and clock; returns every sound it asks for and when it is done. */
function playOpening(mode: 'full' | 'short'): { played: Played[]; doneAt: number } {
  let now = 0;
  let doneAt = -1;
  const played: Played[] = [];
  const queue: Array<{ at: number; fn: () => void; off: boolean }> = [];
  const thing = (): Record<string, unknown> => {
    const o: Record<string, unknown> = { active: true, x: 0, y: 0, width: 100, height: 100, scaleX: 1, scaleY: 1, displayHeight: 100, frame: { x: 0, y: 0, width: 80, height: 90, realWidth: 100, realHeight: 100 } };
    for (const m of ['setOrigin', 'setDepth', 'setScale', 'setAlpha', 'setX', 'setY', 'setFrame', 'setDisplaySize', 'setBlendMode', 'destroy']) o[m] = () => o;
    return o;
  };
  const scene = {
    time: {
      delayedCall: (ms: number, fn: () => void) => {
        const e = { at: now + ms, fn, off: false };
        queue.push(e);
        return { remove: () => (e.off = true) };
      },
    },
    tweens: { add: () => ({}), killTweensOf: () => undefined },
    add: { image: thing, sprite: thing },
    textures: { exists: () => true, remove: () => undefined },
    cameras: { main: { shake: () => undefined } },
  };
  const cast = CAST.map((id) => ({ id, frameHeight: 100, sprite: thing() }));
  const host = {
    scene,
    vw: () => 1180,
    vh: () => 820,
    cast: () => cast,
    castSlots: () => CAST.map((_, i) => ({ x: i * 200, y: 520, w: 180, h: 300 })),
    plants: () => [],
    step: () => undefined,
    sfx: (name: string, gain?: number, rate?: number) => played.push({ at: now, name, gain, rate }),
    sparkle: () => undefined,
    depth: { shadow: 1, peek: 2, popup: 3, dust: 4, shafts: 5 },
    done: () => (doneAt = now),
  };
  new OpeningDirector(host as unknown as OpeningHost, mode).start();
  for (;;) {
    const next = queue.filter((e) => !e.off).sort((a, b) => a.at - b.at)[0];
    if (!next) return { played, doneAt };
    next.off = true;
    now = next.at;
    next.fn();
  }
}

describe.each(['full', 'short'] as const)('one friend, one entrance, one sound (%s opening)', (mode) => {
  const { played, doneAt } = playOpening(mode);
  const friends = played.filter((s) => ['pop', 'toot', 'hop'].includes(s.name));

  it('nobody is heard twice, and no two friends sound the same', () => {
    expect(friends.map((s) => s.name)).toEqual(mode === 'full' ? ['toot', 'pop', 'hop', 'pop'] : ['toot', 'hop']);
    expect(new Set(friends.map((s) => `${s.name}@${s.rate ?? 1}`)).size).toBe(friends.length);
  });

  it('entrance sounds never rattle, Giganto\'s step included', () => {
    const giganto = played.filter((s) => s.name === 'bum').at(-1) as Played;
    const at = [giganto, ...friends].map((s) => s.at);
    const gaps = at.slice(1).map((t, i) => t - (at[i] as number));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(mode === 'full' ? 350 : 200);
  });

  it('every sound is in the beat sheet, on the first beat of the friend it belongs to', () => {
    const beats = openingBeats(mode);
    expect(played.map((s) => [s.at, s.name])).toEqual(beats.filter((b) => b.sound).sort((a, b) => a.at - b.at).map((b) => [b.at, b.sound?.name]));
    for (const who of CAST) {
      const own = beats.filter((b) => b.who === who).sort((a, b) => a.at - b.at);
      const heard = mode === 'full' || ['giganto', 'rocky', 'mazu'].includes(who);
      expect(own.map((b) => !!b.sound), who).toEqual(own.map((_, i) => heard && i === 0));
      // However they come, everyone ends up standing in front.
      expect(own.at(-1)?.act, who).toBe('rise');
    }
  });

  it('ends on time', () => {
    expect(doneAt).toBe(mode === 'full' ? 7500 : 2100);
  });
});

// ---------------------------------------------------------------------------
// The hill blinks (openingHill.ts)

/** The welcome screen's cast from left to right. */
const FRIENDS: CharacterId[] = ['giganto', 'rocky', 'tiny', 'mazu', 'bill'];
const rigOf = (id: CharacterId): Rig => (JSON.parse(readFileSync(`public/assets/characters/${id}/puppet/puppet.json`, 'utf8')) as { textures: Array<{ rig: Rig }> }).textures[0]!.rig;
const RIGS = Object.fromEntries(FRIENDS.map((id) => [id, rigOf(id)])) as Record<CharacterId, Rig>;

function stageOf(vw: number, vh: number): Stage {
  const slots = castSlots(vw, vh, FRIENDS.map((id) => ({ aspect: RIGS[id].canvas[0] / RIGS[id].canvas[1], scale: CAST_SCALE[id], flushLeft: id === 'giganto' })));
  return { vw, vh, cast: Object.fromEntries(FRIENDS.map((id, i) => [id, { rig: RIGS[id], box: slots[i]! }])) as unknown as Stage['cast'] };
}

/** Where a painted spot of a friend is on the screen right now. */
function spot(s: Stage, shot: Shot, id: CharacterId, x: number, y: number): { x: number; y: number } {
  const { rig, box } = s.cast[id];
  const b = bendPoint(rig, shot.poses[id], x, y);
  return { x: (box.x + (b.x / rig.canvas[0]) * box.w - shot.view.x) * shot.view.zoom, y: (box.y + (b.y / rig.canvas[1]) * box.h - shot.view.y) * shot.view.zoom };
}
const flyAt = (shot: Shot): { x: number; y: number } => ({ x: (shot.fly.x - shot.view.x) * shot.view.zoom, y: (shot.fly.y - shot.view.y) * shot.view.zoom });
const apart = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('a value led through its keys', () => {
  it('meets every key, never swings past one and rests at both ends', () => {
    const keys = [[0, 0], [100, 4], [300, 5], [500, 5], [900, -2]] as const;
    for (const [t, v] of keys) expect(track(keys, t)).toBeCloseTo(v, 9);
    for (let t = -50; t < 950; t += 7) {
      expect(track(keys, t)).toBeLessThanOrEqual(5 + 1e-9);
      expect(track(keys, t)).toBeGreaterThanOrEqual(-2 - 1e-9);
    }
    expect(track(keys, 400)).toBeCloseTo(5, 9);
  });
});

const SCREENS = [[1180, 820], [844, 390], [390, 844], [1366, 1024], [820, 1180]] as const;

describe.each(['hill', 'hill-return'] as const)('the score of %s', (mode) => {
  const b = BEATS[mode];

  it.each(SCREENS)('ends exactly on the live welcome screen (%i x %i)', (vw, vh) => {
    const s = stageOf(vw, vh);
    const end = hillShot(mode, s, b.end);
    expect(end.view.zoom).toBeCloseTo(1, 6);
    expect(end.view.x).toBeCloseTo(0, 4);
    expect(end.view.y).toBeCloseTo(0, 4);
    for (const id of FRIENDS) for (const k of Object.keys(REST) as Array<keyof typeof REST>) expect(end.poses[id][k], `${id} ${k}`).toBeCloseTo(REST[k], 6);
    expect([end.lids, end.rocky, end.crest, end.breeze, end.canopy, end.fly.shown]).toEqual([{}, 0, 0, 0, null, false].map((v) => (v === 0 ? expect.closeTo(0, 6) : v)));
  });

  it.each(SCREENS)('moves without a jump, the butterfly least of all (%i x %i)', (vw, vh) => {
    const s = stageOf(vw, vh);
    const step = 1000 / 120;
    let was = hillShot(mode, s, 0);
    for (let t = step; t <= b.end; t += step) {
      const now = hillShot(mode, s, t);
      const at = `at ${Math.round(t)} ms`;
      expect(Math.abs(Math.log(now.view.zoom / was.view.zoom)), `zoom ${at}`).toBeLessThan(0.03);
      // The same painted spot on Giganto, seen by the camera, a frame later.
      expect(apart(spot(s, was, 'giganto', 925, 334), spot(s, now, 'giganto', 925, 334)) / Math.max(vw, vh), `picture ${at}`).toBeLessThan(0.03);
      if (was.fly.shown && now.fly.shown) expect(apart(flyAt(was), flyAt(now)) / Math.max(vw, vh), `butterfly ${at}`).toBeLessThan(0.02);
      was = now;
    }
  });

  it('the butterfly stands on the same painted spot while it stands', () => {
    const s = stageOf(1180, 820);
    for (let t = Math.max(0, b.lands); t < b.leaves; t += 20) {
      const shot = hillShot(mode, s, t);
      expect(apart(flyAt(shot), spot(s, shot, 'giganto', 925, 334)), `nose at ${t}`).toBeLessThan(0.01);
    }
    for (let t = b.crest; t < b.off; t += 20) {
      const shot = hillShot(mode, s, t);
      // The tip of the crest gives a little under it.
      expect(apart(flyAt(shot), spot(s, shot, 'rocky', 556, 25)) / shot.view.zoom, `crest at ${t}`).toBeLessThan(5);
    }
  });

  it("Giganto looks at the butterfly, never at us, and Czupur's stillness is complete", () => {
    const s = stageOf(1180, 820);
    for (let t = Math.max(0, b.lidOpen + 300); t < b.off - 200; t += 40) {
      const shot = hillShot(mode, s, t);
      const { eyeX, eyeY } = shot.poses.giganto;
      const eye = spot(s, shot, 'giganto', 605, 330);
      const to = flyAt(hillShot(mode, s, t - 150));
      const angle = Math.atan2(eyeY, eyeX) - Math.atan2(to.y - eye.y, to.x - eye.x);
      expect(Math.hypot(eyeX, eyeY), `off centre at ${t}`).toBeGreaterThan(0.06);
      expect(Math.cos(angle), `towards it at ${t}`).toBeGreaterThan(0.6);
    }
    const held = [b.crest, b.off].map((t) => hillShot(mode, s, t).poses.rocky);
    for (const k of ['low', 'high', 'head'] as const) expect(Math.abs(held[0]![k] - held[1]![k]) * (180 / Math.PI), k).toBeLessThan(0.3);
  });
});

/** Runs the real player on a fake scene; `until` skips it at that moment. */
function playHill(mode: HillMode, until = Infinity, [vw, vh]: readonly [number, number] = [1180, 820]): { heard: string[]; steps: string[]; stepAt: Record<string, number>; doneAt: number[]; left: () => string[] } {
  const s = stageOf(vw, vh);
  let now = 5000;
  const heard: string[] = [];
  const steps: string[] = [];
  const stepAt: Record<string, number> = {};
  const doneAt: number[] = [];
  // The first opening starts with the sand off the GPU and out of sight.
  const sand = { glTexture: mode === 'hill' ? null : {}, init: () => void (sand.glTexture = {}) } as { glTexture: object | null; init: () => void };
  let sandShown = mode !== 'hill';
  const alive = new Set<unknown>();
  const textures = new Set(['intro-hill', 'intro-canopy', 'bg-jungle']);
  const listeners = new Map<string, Set<() => void>>();
  let leavesGone = false;
  /** Every method chains; only what the opening reads is real. */
  const thing = (props: Record<string, unknown> = {}): never => {
    const o: Record<string, unknown> = { x: 0, y: 0, width: 100, height: 100, ...props };
    const p: unknown = new Proxy(o, {
      get: (_, k: string) => (k in o ? o[k] : k === 'destroy' ? () => alive.delete(p) : (...a: unknown[]) => (k === 'setX' ? (o.x = a[0]) : k === 'setVisible' && p === backdrop ? (sandShown = a[0] as boolean) : 0, p)),
    });
    return p as never;
  };
  const made = (props?: Record<string, unknown>): never => {
    const o = thing(props);
    alive.add(o);
    return o;
  };
  const fly = (JSON.parse(readFileSync('public/assets/intro/hill.json', 'utf8')) as { textures: Array<{ fly: unknown }> }).textures[0]!.fly;
  const pose = (): Record<string, number> => ({ ...REST });
  const cast = FRIENDS.map((id) => {
    const motor: { step: () => unknown } = Object.assign(Object.create({ step: () => 'its own' }) as { step: () => unknown }, { pose: pose(), wake: () => undefined });
    const { box } = s.cast[id];
    return { id, sprite: thing({ x: box.x, y: box.y + box.h, displayWidth: box.w, displayHeight: box.h, texture: { key: id } }), puppet: { motor, lid: 'idle-04', cols: [], rows: [], mesh: { visible: true, vertices: [] } } };
  });
  const camera = { width: 2 * vw, zoom: 0, scroll: [NaN, NaN], setZoom(z: number) { this.zoom = z; return this; }, setScroll(x: number, y: number) { this.scroll = [x, y]; return this; } };
  const canopy = made();
  const backdrop: unknown = thing();
  const scene = {
    time: { get now() { return now; } },
    events: { on: (e: string, f: () => void) => listeners.set(e, (listeners.get(e) ?? new Set()).add(f)), off: (e: string, f: () => void) => listeners.get(e)?.delete(f) },
    cameras: { main: camera },
    // The pieces of the butterfly hang in its body.
    add: { image: (...a: unknown[]) => (a[2] === 'spark' ? made() : thing()), container: (...a: unknown[]) => (a[2] ? thing() : made()) },
    children: { getByName: () => canopy },
    textures: { exists: (k: string) => textures.has(k), remove: (k: string) => textures.delete(k), get: (k: string) => ({ source: k === 'bg-jungle' ? [sand] : [], customData: k === 'intro-hill' ? { fly } : { rig: RIGS[k as CharacterId] } }) },
  };
  const host = {
    scene,
    vw: () => vw,
    vh: () => vh,
    cast: () => cast,
    castSlots: () => FRIENDS.map((id) => s.cast[id].box),
    plants: () => [],
    backdrop: () => backdrop,
    step: (step: string) => (steps.push(step), (stepAt[step] = now - 5000)),
    leaves: (poses: unknown) => (leavesGone = poses === null),
    sfx: (name: string) => heard.push(`sfx ${name}`),
    sparkle: () => heard.push('sparkle'),
    ambience: () => undefined,
    music: () => heard.push('music'),
    bed: () => heard.push('bed'),
    rustle: () => heard.push('rustle'),
    rumble: () => heard.push('rumble'),
    hello: () => (heard.push('hello'), 'bill'),
    depth: { shadow: 1, peek: 2, popup: 3, dust: 4, shafts: 5 },
    done: () => doneAt.push(now - 5000),
  };
  const opening = new HillOpening(host as unknown as HillHost, mode);
  opening.start();
  const run = (e: string): void => [...(listeners.get(e) ?? [])].forEach((f) => f());
  for (; now < 5000 + 9000; now += 16) {
    if (now - 5000 >= until) opening.skip();
    run('update');
    run('postupdate');
  }
  opening.skip();
  /** What the opening has left behind that the welcome screen does not expect. */
  const left = (): string[] => [
    ...(alive.size ? [`${alive.size} pictures`] : []),
    ...[...textures].filter((k) => k !== 'bg-jungle').map((k) => `texture ${k}`),
    ...(sand.glTexture && sandShown ? [] : ['no sand']),
    ...[...listeners.values()].flatMap((l) => [...l].map(() => 'listener')),
    ...(leavesGone ? [] : ['leaves']),
    ...cast.flatMap((a) => [...(a.puppet.motor.step() === 'its own' ? [] : [`${a.id} still borrowed`]), ...(a.puppet.lid === null ? [] : [`${a.id} eyes`]), ...((a.sprite as { x: number }).x === s.cast[a.id].box.x ? [] : [`${a.id} moved`])]),
    ...(camera.zoom === 2 && camera.scroll.join() === '0,0' ? [] : ['camera']),
  ];
  return { heard, steps, stepAt, doneAt, left };
}

describe.each(['hill', 'hill-return'] as const)('playing %s', (mode) => {
  it('a rustle, a breath, the music and one hello: no toot, pop, hop or any other effect', () => {
    const { heard, steps, doneAt, left } = playHill(mode);
    expect(heard).toEqual(mode === 'hill' ? ['rustle', 'music', 'rumble', 'bed', 'hello'] : ['music', 'rumble', 'bed', 'hello']);
    expect(steps).toEqual(['sign', 'leaf', 'finish']);
    expect(doneAt).toHaveLength(1);
    expect(Math.abs(doneAt[0]! - BEATS[mode].end)).toBeLessThanOrEqual(16);
    expect(left()).toEqual([]);
  });

  it('skipped at any moment it leaves nothing behind and ends once', () => {
    for (let t = 0; t < BEATS[mode].end; t += 170) {
      const { doneAt, steps, left } = playHill(mode, t);
      expect(left(), `skipped at ${t}`).toEqual([]);
      expect(doneAt, `skipped at ${t}`).toHaveLength(1);
      expect(steps.filter((x) => x === 'finish')).toHaveLength(1);
    }
  });
});

it('on a phone held sideways the sign comes down only when the butterfly has left the crest under it', () => {
  for (const size of [[844, 390], [667, 375], [932, 430]] as const) {
    const s = stageOf(size[0], size[1]);
    const { stepAt } = playHill('hill-return', Infinity, size);
    expect(stepAt.sign).toBeGreaterThanOrEqual(BEATS['hill-return'].off);
    // It leaves to the left, over Giganto: the sign hangs in the middle.
    const crest = flyAt(hillShot('hill-return', s, BEATS['hill-return'].off - 1));
    for (let t = BEATS['hill-return'].off; t < BEATS['hill-return'].end - 60; t += 20) expect(flyAt(hillShot('hill-return', s, t)).x).toBeLessThanOrEqual(crest.x + 0.5);
  }
  expect(playHill('hill-return').stepAt.sign).toBeLessThan(BEATS['hill-return'].crest);
});

describe('who says hello', () => {
  it('one of the four small friends, a word cut from their own hello; Giganto only rumbles', () => {
    expect(GREETERS).not.toContain('giganto');
    for (const lang of ['pl', 'en'] as const) {
      for (const who of GREETERS) {
        const [word] = greetingCuts(who, lang);
        expect(word!.src, who).toMatch(new RegExp(`/${lang}/(greet-)?${who}`));
        expect(word!.to - word!.from, who).toBeGreaterThanOrEqual(0.5);
        expect(word!.to - word!.from, who).toBeLessThanOrEqual(0.8);
      }
      // Only the low end of his voice: no word of it can be made out.
      expect(rumbleCut(lang)).toMatchObject({ speech: false });
      expect(rumbleCut(lang)!.lowpass).toBeLessThan(500);
    }
  });
});
