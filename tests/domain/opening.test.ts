import { describe, expect, it, vi } from 'vitest';
import { decideOpening, localDate } from '../../src/app/controller';
import { OpeningDirector, openingBeats, type OpeningHost } from '../../src/game/opening';

// The director only needs Phaser's blend-mode constant; the scene is faked below.
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 } } }));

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
