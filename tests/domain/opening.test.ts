import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { decideOpening, localDate } from '../../src/app/controller';
import { CAST_SCALE, CURTAIN_LEAVES } from '../../src/game/assets';
import { FadeOpening, type OpeningHost } from '../../src/game/opening';
import { BEATS, SWEPT, HillOpening, hillShot, track, type HillHost, type HillMode, type Shot, type Stage } from '../../src/game/openingHill';
import { voiceCue } from '../../src/game/audio';
import { GREETERS, greetingCuts, mouthOf, type Hello } from '../../src/game/openingVoices';
import { bendPoint, MOVES, REST, type Rig } from '../../src/game/puppet';
import { castSlots } from '../../src/platform/layout';
import { leafPlace } from '../../src/platform/leafCurtain';
import type { CharacterId } from '../../src/domain/types';
import { hides, on } from './fixtures/curtainCover';

// The openings only need Phaser's constants; the scenes are faked below.
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, Scenes: { Events: { UPDATE: 'update', POST_UPDATE: 'postupdate' } } } }));

describe('which opening plays', () => {
  it('the story on the first launch of the day, its return later that day, a fade with reduced motion', () => {
    expect(decideOpening('auto', false, undefined, '2026-10-14')).toBe('hill');
    expect(decideOpening('auto', false, '2026-10-13', '2026-10-14')).toBe('hill');
    expect(decideOpening('auto', false, '2026-10-14', '2026-10-14')).toBe('hill-return');
    expect(decideOpening('auto', true, undefined, '2026-10-14')).toBe('fade');
  });

  it('explicit policies win; off means no opening', () => {
    expect(decideOpening('off', false, undefined, '2026-10-14')).toBeNull();
    expect(decideOpening('hill-return', false, undefined, '2026-10-14')).toBe('hill-return');
    expect(decideOpening('fade', false, undefined, '2026-10-14')).toBe('fade');
  });

  it('asked for, either plays whatever the date, and never against reduced motion', () => {
    expect(decideOpening('hill', false, '2026-10-14', '2026-10-14')).toBe('hill');
    expect(decideOpening('hill-return', false, undefined, '2026-10-14')).toBe('hill-return');
    for (const policy of ['hill', 'hill-return'] as const) expect(decideOpening(policy, true, undefined, '2026-10-14')).toBe('fade');
  });

  it('dates are local YYYY-MM-DD', () => {
    expect(localDate(new Date(2026, 9, 4, 23, 30))).toBe('2026-10-04');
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

  it('stays finite and smooth when two keys share a timestamp', () => {
    const keys = [[0, 0], [0, 0], [500, 0.55], [1020, 1]] as const;
    for (let t = 0; t <= 1020; t += 20) {
      const v = track(keys, t);
      expect(Number.isFinite(v), `t=${t}`).toBe(true);
      expect(v, `t=${t}`).toBeGreaterThanOrEqual(-1e-9);
      expect(v, `t=${t}`).toBeLessThanOrEqual(1 + 1e-9);
    }
    expect(track(keys, 250)).toBeGreaterThan(0.1);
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
      if (mode === 'hill-return' || t < b.wipe) {
        CURTAIN_LEAVES.forEach((name, i) => {
          const a = was.leaves[i]!;
          const c = now.leaves[i]!;
          expect(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.r), `${name} finite at ${at}`).toBe(true);
          expect(apart(a, c) / Math.max(vw, vh), `${name} jump at ${at}`).toBeLessThan(0.04);
        });
      }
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
function playHill(mode: HillMode, until = Infinity, [vw, vh]: readonly [number, number] = [1180, 820], hello: Hello = { who: 'bill', ms: 700, laugh: false }, hidden?: { at: number; ms: number }): { heard: string[]; heardAt: Record<string, number>; greeter: { step: () => unknown; pose: Record<string, number>; mouth: number }; opened: string[]; tick: (ms: number) => void; steps: string[]; stepAt: Record<string, number>; doneAt: number[]; left: () => string[]; broughtAt: number } {
  const s = stageOf(vw, vh);
  // At the tap the game's clock still tells the time of the frame before it, a slow one.
  let now = 5000 - 420;
  const heard: string[] = [];
  const heardAt: Record<string, number> = {};
  const hear = (what: string): void => {
    heard.push(what);
    heardAt[what] = now - 5000;
  };
  const steps: string[] = [];
  const stepAt: Record<string, number> = {};
  const doneAt: number[] = [];
  /** Whose mouth has been open. */
  const opened = new Set<string>();
  // The first opening starts with the welcome screen's place off the GPU and out of sight.
  let placeUp = mode !== 'hill';
  /** When it was brought in. */
  let broughtAt = placeUp ? 0 : Infinity;
  const alive = new Set<unknown>();
  const textures = new Set(['intro-hill', 'intro-canopy']);
  const listeners = new Map<string, Set<() => void>>();
  let leavesGone = false;
  /** Every method chains; only what the opening reads is real. */
  const thing = (props: Record<string, unknown> = {}): never => {
    const o: Record<string, unknown> = { x: 0, y: 0, width: 100, height: 100, ...props };
    const p: unknown = new Proxy(o, {
      get: (_, k: string) => (k in o ? o[k] : k === 'destroy' ? () => alive.delete(p) : (...a: unknown[]) => (k === 'setX' ? (o.x = a[0]) : 0, p)),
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
    const motor: { step: () => unknown } = Object.assign(Object.create({ step(this: { pose: object }) { return Object.assign(this.pose, REST); } }) as { step: () => unknown }, { pose: pose(), mouth: 0, wake: () => undefined });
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
    textures: { exists: (k: string) => textures.has(k), remove: (k: string) => textures.delete(k), get: (k: string) => ({ source: [], customData: k === 'intro-hill' ? { fly } : { rig: RIGS[k as CharacterId] } }) },
  };
  const host = {
    scene,
    vw: () => vw,
    vh: () => vh,
    cast: () => cast,
    castSlots: () => FRIENDS.map((id) => s.cast[id].box),
    plants: () => [],
    backdrop: () => backdrop,
    rest: () => ({ x: vw / 2, y: vh / 2, scale: 1 }),
    bring: () => {
      if (!placeUp) broughtAt = now - 5000;
      placeUp = true;
    },
    step: (step: string) => (steps.push(step), (stepAt[step] = now - 5000)),
    leaves: (poses: unknown) => (leavesGone = poses === null),
    sfx: (name: string) => hear(`sfx ${name}`),
    sparkle: () => hear('sparkle'),
    ambience: () => undefined,
    music: () => hear('music'),
    bed: () => hear('bed'),
    rustle: () => hear('rustle'),
    rumble: () => hear('rumble'),
    hello: () => (hear('hello'), hello),
    depth: { popup: 3, shafts: 5 },
    done: () => doneAt.push(now - 5000),
  };
  const opening = new HillOpening(host as unknown as HillHost, mode);
  opening.start();
  const run = (e: string): void => [...(listeners.get(e) ?? [])].forEach((f) => f());
  for (now = 5000; now < 5000 + 9000; now += 16) {
    if (now - 5000 >= until) opening.skip();
    if (hidden && now - 5000 >= hidden.at) {
      now += hidden.ms;
      hidden = undefined;
    }
    run('update');
    // The friends draw themselves in between.
    if (!doneAt.length) for (const { id, puppet } of cast) if ((puppet.motor.step(), (puppet.motor as unknown as { mouth: number }).mouth > 0)) opened.add(id);
    run('postupdate');
  }
  opening.skip();
  /** What the opening has left behind that the welcome screen does not expect. */
  const left = (): string[] => [
    ...(alive.size ? [`${alive.size} pictures`] : []),
    ...[...textures].map((k) => `texture ${k}`),
    ...(placeUp ? [] : ['no place']),
    ...[...listeners.values()].flatMap((l) => [...l].map(() => 'listener')),
    ...(leavesGone ? [] : ['leaves']),
    ...cast.flatMap((a) => [...(Object.hasOwn((a.puppet.motor.step(), a.puppet.motor), 'step') ? [`${a.id} still borrowed`] : []), ...(a.puppet.lid === null ? [] : [`${a.id} eyes`]), ...((a.sprite as { x: number }).x === s.cast[a.id].box.x ? [] : [`${a.id} moved`])]),
    ...(camera.zoom === 2 && camera.scroll.join() === '0,0' ? [] : ['camera']),
  ];
  const greeter = cast.find((a) => a.id === hello.who)!.puppet.motor as unknown as { step: () => unknown; pose: Record<string, number>; mouth: number };
  return { heard, heardAt, broughtAt, greeter, opened: [...opened], tick: (ms) => void (now += ms), steps, stepAt, doneAt, left };
}

describe.each(['hill', 'hill-return'] as const)('playing %s', (mode) => {
  it('a rustle, a breath, the music and one hello: no toot, pop, hop or any other effect', () => {
    const { heard, steps, doneAt, left } = playHill(mode);
    expect(heard).toEqual(mode === 'hill' ? ['music', 'rustle', 'rumble', 'bed', 'hello'] : ['music', 'rumble', 'bed', 'hello']);
    expect(steps).toEqual(['sign', 'bird', 'leaf', 'finish']);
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

it('back from a hidden page it does not play at once all it missed', () => {
  for (const mode of ['hill', 'hill-return'] as const) {
    for (let at = 0; at < BEATS[mode].end; at += 230) {
      const { heard, heardAt, doneAt, left } = playHill(mode, Infinity, undefined, undefined, { at, ms: 9000 });
      for (const sound of ['rustle', 'rumble', 'hello']) if (heard.includes(sound)) expect(heardAt[sound], `${mode}: ${sound}, hidden at ${at}`).toBeLessThanOrEqual(at + 16);
      expect(doneAt, `${mode} hidden at ${at}`).toHaveLength(1);
      expect(left(), `${mode} hidden at ${at}`).toEqual([]);
    }
  }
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

it('the place comes in under the jungle, just before the leaves uncover it; the hummingbird is at its flower before the hello', () => {
  const { broughtAt } = playHill('hill');
  expect(broughtAt).toBeGreaterThan(BEATS.hill.crest);
  expect(broughtAt).toBeLessThan(BEATS.hill.wipe - 200);
  for (const [mode, size] of [['hill', [1180, 820]], ['hill', [844, 390]], ['hill-return', [390, 844]]] as const) {
    const { stepAt } = playHill(mode, Infinity, size);
    const b = BEATS[mode];
    expect(stepAt.bird).toBeGreaterThan(stepAt.sign!);
    expect(stepAt.bird! + b.birdMs, `${mode} ${size.join(' x ')}`).toBeLessThanOrEqual(b.hello + 16);
    // In the last second or so of the story.
    if (mode === 'hill') expect(stepAt.bird).toBeGreaterThanOrEqual(b.end - 1200);
  }
});

describe.each(['hill', 'hill-return'] as const)('one friend, one voice, one breath (%s)', (mode) => {
  const { heard, heardAt } = playHill(mode);

  it('nobody is heard twice, and no two friends sound the same', () => {
    expect(new Set(heard).size).toBe(heard.length);
    for (const lang of ['pl', 'en'] as const) {
      const sounds = GREETERS.flatMap((who) => greetingCuts(who, lang).map((c) => c.src));
      expect(sounds).toHaveLength(2 * GREETERS.length);
      expect(new Set(sounds).size).toBe(sounds.length);
    }
  });

  it('the sounds never rattle', () => {
    const at = ['rustle', 'rumble', 'hello'].flatMap((s) => heardAt[s] ?? []);
    expect(Math.min(...at.slice(1).map((t, i) => t - at[i]!))).toBeGreaterThanOrEqual(1000);
  });

  it('every sound comes with the beat it belongs to', () => {
    for (const [sound, beat] of [['rumble', BEATS[mode].breath], ['hello', BEATS[mode].hello], ['music', 0]] as const) expect(Math.abs(heardAt[sound]! - beat), sound).toBeLessThanOrEqual(34);
  });

  it('ends on time', () => {
    expect(playHill(mode).doneAt).toEqual([expect.closeTo(mode === 'hill' ? 8000 : 2520, -1.5)]);
  });
});

describe('who says hello', () => {
  it('one of the four small friends, in a word or two or a laugh that is played to its end; Giganto only rumbles', () => {
    expect(GREETERS).not.toContain('giganto');
    for (const lang of ['pl', 'en'] as const) {
      for (const who of GREETERS) {
        const [word, laugh] = greetingCuts(who, lang);
        expect(word!.src, who).toContain(`/${lang}/greet-${who}-`);
        expect(word!.to, who).toBeGreaterThanOrEqual(0.5);
        expect(word!.to, who).toBeLessThanOrEqual(1.5);
        // Recorded once: the English game laughs the same laugh.
        expect(laugh!.src, who).toBe(voiceCue('pl', `greet-${who}-laugh`)!.src);
        expect(laugh!.to, who).toBe(voiceCue(lang, `greet-${who}-laugh`)!.s);
        expect(laugh!.to, who).toBeLessThanOrEqual(2.1);
      }
      for (const cue of ['greet-giganto', 'greet-giganto-laugh']) expect(voiceCue(lang, cue)).toBeNull();
    }
  });

  it('a laugh goes on past the landing, and the friend moves with it until it is over', () => {
    for (const mode of ['hill', 'hill-return'] as const) {
      const ms = 2040;
      const { greeter, doneAt, tick, left } = playHill(mode, BEATS[mode].hello + 200, undefined, { who: 'tiny', ms, laugh: true });
      expect(doneAt[0]).toBeLessThan(BEATS[mode].hello + 300);
      // The fake clock stands at 9000 ms; back to just after the skip.
      tick(BEATS[mode].hello + 500 - 9000);
      // It shakes with laughter, within what its picture may bend.
      const seen: number[] = [];
      for (let i = 0; i < 30; i++, tick(16)) {
        greeter.step();
        seen.push(greeter.pose.stretch!);
        expect(greeter.pose.head).toBeGreaterThan(REST.head + 0.04);
      }
      expect(Math.max(...seen) - Math.min(...seen)).toBeGreaterThan(0.04);
      expect(Math.max(...seen)).toBeLessThanOrEqual(MOVES.tiny!.limit.stretch);
      tick(ms);
      expect(left()).toEqual([]);
      expect(greeter.pose).toEqual(REST);
    }
  });
});

describe('the mouth of the one who says hello', () => {
  /** "Hej, … hej": a breath, a word, a pause, a word, a rest. Loudness per 100 ms. */
  const rate = 8000;
  const voice = (levels: number[]): Float32Array => Float32Array.from({ length: levels.length * rate * 0.1 }, (_, i) => (levels[Math.floor(i / (rate * 0.1))] as number) * Math.sin(i * 0.9));

  it('opens with the voice, a moment ahead of it, never snaps, and is shut at both ends', () => {
    const open = mouthOf(voice([0.05, 0, 0.8, 0.9, 0, 0, 0, 0, 0.6, 0.7, 0]), rate);
    expect([open(0), open(1100), open(2000)]).toEqual([0, 0, 0]);
    expect(open(60), 'a breath is no word').toBe(0);
    expect(open(180), 'ahead of the word').toBeGreaterThan(0.3);
    for (const t of [240, 300, 380, 860, 940]) expect(open(t), `at ${t}`).toBeGreaterThan(0.8);
    expect(open(660), 'the pause').toBe(0);
    for (let t = 0; t < 1200; t += 10) expect(Math.abs(open(t + 10) - open(t)), `at ${t}`).toBeLessThan(0.15);
  });

  it('is shut for silence, and while there is no recording', () => {
    const open = mouthOf(new Float32Array(4000), rate);
    for (let t = 0; t < 600; t += 20) expect(open(t)).toBe(0);
  });

  it.each(['hill', 'hill-return'] as const)('moves on her bending picture before and past the landing, and nobody else opens theirs (%s)', (mode) => {
    const at: number[] = [];
    const mouth = (since: number): number => (at.push(since), since < 1500 ? 0.7 : 0);
    const { hello } = BEATS[mode];
    const { greeter, tick, opened } = playHill(mode, hello + 300, undefined, { who: 'mazu', ms: 1600, laugh: true, mouth });
    expect(at[0], 'counted from the voice').toBeGreaterThanOrEqual(0);
    expect(at[0]).toBeLessThan(34);
    expect(opened).toEqual(['mazu']);
    tick(hello + 900 - 9000);
    greeter.step();
    expect(greeter.mouth).toBeCloseTo(0.7);
    // A tap that makes her speak opens it wider.
    greeter.mouth = 1;
    greeter.step();
    expect(greeter.mouth).toBe(1);
  });
});

/** How far below the friends' cut the big leaves may begin (share of the height). */
const LOW = 0.11;

describe('the pictures of the openings', () => {
  // The old opening's leafy hideouts (owner request, 16 Oct 2026): inside the screen, and big enough on phones.
  it('who matters is on the screen, apart, and big enough on phones', () => {
    for (const [w, h] of [[393, 852], [852, 393], [375, 667], [667, 375], [1180, 820], [768, 1024], [1366, 768]] as const) {
      const s = stageOf(w, h);
      const inside = (p: { x: number; y: number }, what: string): void => {
        expect(p.x, `${what} ${w}x${h}`).toBeGreaterThanOrEqual(0);
        expect(p.x, `${what} ${w}x${h}`).toBeLessThanOrEqual(w);
        expect(p.y, `${what} ${w}x${h}`).toBeGreaterThanOrEqual(0);
        expect(p.y, `${what} ${w}x${h}`).toBeLessThanOrEqual(h);
      };
      for (const mode of ['hill', 'hill-return'] as const) {
        const b = BEATS[mode];
        // The eye that opens (the return: as the leaves have let the view free), and the butterfly on his nose.
        const shot = hillShot(mode, s, mode === 'hill' ? b.lidOpen + 200 : 620);
        const eye = spot(s, shot, 'giganto', 605, 330);
        inside(eye, `${mode} eye`);
        inside(flyAt(shot), `${mode} butterfly`);
        expect(apart(eye, flyAt(shot)), `${mode} ${w}x${h}`).toBeGreaterThan(40);
        // The old hideouts were at least min(30 % of the height, 20 % of the width, 250); his head is more.
        const head = apart(spot(s, shot, 'giganto', 340, 330), spot(s, shot, 'giganto', 925, 330));
        expect(head, `${mode} ${w}x${h}`).toBeGreaterThanOrEqual(Math.min(h * 0.3, w * 0.2, 250));
        inside(flyAt(hillShot(mode, s, b.crest + 40)), `${mode} on the crest`);
      }
    }
  });

  // The old opening's Giganto peek: a painting cut straight never shows its cut.
  it("the friends' flat waists stay at or below the edge of the screen, whatever the camera does", () => {
    for (const [w, h] of [[320, 568], [393, 852], [852, 393], [1180, 820], [768, 1024], [820, 1180], [1024, 1366], [1366, 768]] as const) {
      const s = stageOf(w, h);
      for (const mode of ['hill', 'hill-return'] as const) {
        for (let t = 0; t <= BEATS[mode].end; t += 40) {
          const { view, leaves } = hillShot(mode, s, t);
          const cut = (h - view.y) * view.zoom;
          if (cut >= h - 0.5) continue;
          // Only close to the hill on an upright screen, and only until the passing leaves fill it.
          expect([h > w, mode, t < BEATS.hill.wipe + SWEPT], `${mode} ${w}x${h} at ${t}`).toEqual([true, 'hill', true]);
          expect(cut, `${mode} ${w}x${h} at ${t}`).toBeGreaterThanOrEqual(0.79 * h);
          // The big leaves at the foot of the screen are still there, or the sweep that covers all: nothing shows below them.
          // (Between the cut and the leaves stand the bushes in front of the friends; LOW is as far down as looked at in the browser.)
          const at = CURTAIN_LEAVES.map((name, i) => [name, { ...leaves[i]!, w: leafPlace(name, 'waiting', w, h).w }] as const);
          for (let i = 0; i <= 20; i++) {
            for (const y of [0, 0.5, 1].map((k) => Math.min(h - 1, cut + LOW * h) * (1 - k) + (h - 1) * k)) expect(at.some(([name, p]) => hides(name, p, (i / 20) * w, y)), `${w}x${h} at ${t}: ${Math.round((i / 20) * w)}, ${Math.round(y)}`).toBe(true);
          }
        }
      }
    }
  });

  it('the dark banks at the back never come in so far that the straight outer edge of their painting shows', () => {
    for (const [w, h] of [[320, 568], [393, 852], [768, 1024], [820, 1180], [1024, 1366], [1180, 820], [852, 393]] as const) {
      const s = stageOf(w, h);
      for (const mode of ['hill', 'hill-return'] as const) {
        for (let t = 0; t < (mode === 'hill' ? BEATS.hill.wipe : BEATS[mode].end); t += 40) {
          const { leaves } = hillShot(mode, s, t);
          for (const name of ['pool', 'bank'] as const) {
            const at = { ...leaves[CURTAIN_LEAVES.indexOf(name)]!, w: leafPlace(name, 'waiting', w, h).w };
            for (let i = 0; i <= 10; i++) {
              const [u] = on(name, at, name === 'pool' ? 0 : w, (i / 10) * h);
              expect(name === 'pool' ? u : 1 - u, `${name} on ${w}x${h} at ${t}, ${mode}`).toBeGreaterThanOrEqual(0);
              for (const y of [0, h]) expect(on(name, at, (i / 10) * w, y)[1], `${name} on ${w}x${h} at ${t}, ${mode}`).toSatisfy((v: number) => v >= 0 && v <= 1);
            }
          }
        }
      }
    }
  });
});

it('with reduced motion the curtain fades and everything is in place, once', () => {
  for (const early of [false, true]) {
    const steps: string[] = [];
    let done = 0;
    let later = (): void => undefined;
    const fade = new FadeOpening({ scene: { time: { delayedCall: (_: number, fn: () => void) => ((later = fn), { remove: () => undefined }) } }, step: (s: string) => steps.push(s), done: () => done++ } as unknown as OpeningHost);
    fade.start();
    if (early) fade.skip();
    later();
    expect(steps).toEqual(['curtains', 'sign', 'leaf', 'finish']);
    expect(done).toBe(1);
  }
});
