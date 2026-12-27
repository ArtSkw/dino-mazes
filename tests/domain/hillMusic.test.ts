/**
 * The hill's own music (data/hillMusic.ts, audio.ts playHill), heard through a stand-in for the
 * browser's sound: where it is, how loud, and that there is never a second melody beside it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));
import manifest from '../../src/data/audioManifest.json';
import { beatAt, HILL_MUSIC, nextBeat } from '../../src/data/hillMusic';
import { SoundBoard } from '../../src/game/audio';
import { BEATS } from '../../src/game/openingHill';

// Until it is recorded: a place for it in the sound list.
Object.assign(manifest.music, { 'theme-hill': { src: 'theme-hill', s: 18 } });

const SEAM = beatAt(HILL_MUSIC.seam.beat);
let clock = 0;
let slow = 0;
let broken = false;

class Param {
  value = 1;
  events: Array<{ v: number; t: number; tau: number }> = [];
  setTargetAtTime(v: number, t: number, tau: number): void {
    this.events.push({ v, t, tau });
    this.events.sort((a, b) => a.t - b.t);
  }
  cancelScheduledValues(t: number): void {
    this.events = this.events.filter((e) => e.t < t);
  }
  at(t: number): number {
    let v = this.value;
    this.events.forEach((e, i) => {
      if (e.t > t) return;
      const until = Math.min(t, this.events[i + 1]?.t ?? Infinity);
      v = e.tau > 0 ? e.v + (v - e.v) * Math.exp(-(until - e.t) / e.tau) : e.v;
    });
    return v;
  }
}
class Out {
  gain = new Param();
  threshold = new Param();
  ratio = new Param();
  to: Out | null = null;
  connect(n: Out): Out {
    return (this.to = n);
  }
}
class Source extends Out {
  buffer!: { duration: number; src: string };
  playbackRate = { value: 1 };
  loop = false;
  onended: (() => void) | null = null;
  begin = Infinity;
  offset = 0;
  end = Infinity;
  over = false;
  start(t = 0, offset = 0): void {
    this.begin = Math.max(t, Ctx.now.currentTime);
    this.offset = offset;
  }
  stop(t = 0): void {
    this.end = Math.max(t, Ctx.now.currentTime);
  }
  finish(): number {
    return Math.min(this.end, this.loop ? Infinity : this.begin + this.buffer.duration - this.offset);
  }
}
class Ctx {
  static now: Ctx;
  currentTime = 0;
  state = 'running';
  destination = new Out();
  sources: Source[] = [];
  constructor() {
    Ctx.now = this;
  }
  createGain = (): Out => new Out();
  createDynamicsCompressor = (): Out => new Out();
  createBufferSource = (): Source => {
    const s = new Source();
    this.sources.push(s);
    return s;
  };
  decodeAudioData = async (src: string): Promise<object> => ({ src, duration: src.includes('theme-hill') ? 18 : 36 });
  resume = async (): Promise<void> => void (this.state = 'running');
  suspend = async (): Promise<void> => void (this.state = 'suspended');
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

/** Lets `ms` pass; `each` is called after every 10 ms. */
async function pass(ms: number, each: () => void = () => undefined): Promise<void> {
  for (let i = 0; i < ms / 10; i++) {
    clock += 10;
    const ctx = Ctx.now;
    if (ctx.state === 'running') {
      ctx.currentTime += 0.01;
      for (const s of ctx.sources) {
        if (s.over || ctx.currentTime < s.finish()) continue;
        s.over = true;
        s.onended?.();
      }
    }
    await vi.advanceTimersByTimeAsync(10);
    await settle();
    each();
  }
}

/** What of a recording is heard now: its level past every volume on the way out, and its second. */
function heard(name: string): { level: number; at: number } {
  const ctx = Ctx.now;
  const t = ctx.currentTime;
  let best = { level: 0, at: NaN };
  for (const s of ctx.sources) {
    if (!s.buffer.src.includes(name) || ctx.state !== 'running' || t < s.begin || t >= s.finish()) continue;
    let level = 1;
    for (let n: Out | null = s.to; n; n = n.to) level *= n.gain.at(t);
    if (level > best.level) best = { level, at: s.offset + t - s.begin };
  }
  return best;
}
const theme = (): number => heard('theme-hill').level;
const bed = (): number => heard('welcome-bed').level;
/** Two melodies at once: neither has given way. */
const both = (): boolean => Math.min(theme(), bed()) > 0.2 * FULL;
/** Music at its usual level. */
const FULL = 0.8;

let board: SoundBoard;
beforeEach(() => {
  clock = 1000;
  slow = 0;
  broken = false;
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('window', { AudioContext: Ctx });
  vi.stubGlobal('fetch', async (src: string) => {
    if (src.includes('theme-hill')) {
      if (broken) throw new Error('offline');
      if (slow) await new Promise((r) => setTimeout(r, slow));
    }
    return { ok: true, arrayBuffer: async () => src };
  });
  board = new SoundBoard();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Mode = keyof typeof HILL_MUSIC.enter;
const BED_CUE: Record<Mode, number> = { hill: 6037, 'hill-return': 1540 };

/** The opening from its tap to `until` ms after it, with the cues that concern the music. */
async function open(mode: Mode, until: number, each: (t: number) => void = () => undefined): Promise<void> {
  board.unlock();
  const { at, offset, fade } = HILL_MUSIC.enter[mode];
  board.setAmbience(1, 100);
  for (let t = 0; t < until; t += 10) {
    if (t === Math.ceil(at / 10) * 10) board.playHill(offset + t / 1000, fade);
    if (t === Math.ceil(BED_CUE[mode] / 10) * 10) board.welcomeBed(1500, false);
    await pass(10, () => each(t + 10));
  }
}

describe.each(['hill', 'hill-return'] as const)("%s: the hill's own music", (mode) => {
  const { at, offset } = HILL_MUSIC.enter[mode];

  it('keeps to the picture, then the bed takes over on the beat, never two melodies at once', async () => {
    let handed = 0;
    await open(mode, 20_000, (t) => {
      expect(both(), `at ${t}`).toBe(false);
      if (t > at + 60 && t / 1000 + offset < SEAM) expect(Math.abs(heard('theme-hill').at - (offset + t / 1000)), `at ${t}`).toBeLessThan(0.03);
      if (!handed && bed() > 0.05) handed = t;
      if (t > at + 900 && t / 1000 + offset < SEAM - 0.6) expect(theme(), `at ${t}`).toBeGreaterThan(0.95 * FULL);
    });
    expect(Math.abs(handed / 1000 + offset - SEAM)).toBeLessThan(0.05);
    expect(bed()).toBeGreaterThan(0.99 * FULL);
    // It loops from its first beat on.
    expect(heard('welcome-bed').at).toBeCloseTo(20 + offset - SEAM, 1);
  });

  it('keeps the jungle under it, lower than on its own', async () => {
    await open(mode, 4000);
    expect(heard('ambience').level).toBeCloseTo(HILL_MUSIC.jungle * FULL, 2);
    await pass(18_000);
    expect(heard('ambience').level).toBeCloseTo(FULL, 2);
  });

  it('comes in before what it tells about, and its theme before the friends have settled', () => {
    expect(at).toBeLessThan(mode === 'hill' ? BEATS.hill.lidUp : BEATS['hill-return'].breath);
    const theme = (HILL_MUSIC.theme - offset) * 1000;
    expect(theme).toBeGreaterThan(mode === 'hill' ? BEATS.hill.breath : 0);
    expect(theme).toBeLessThan(mode === 'hill' ? BEATS.hill.clear : BEATS['hill-return'].crest);
  });
});

it('cut short, it makes way on the next beat; once its theme plays it goes on to its seam', async () => {
  const { offset } = HILL_MUSIC.enter.hill;
  for (let cut = 0; cut < 7900; cut += 430) {
    board = new SoundBoard();
    await open('hill', cut);
    const reached = heard('theme-hill').at;
    board.welcomeBed(1500, true);
    let handed = 0;
    await pass(20_000, () => {
      expect(both(), `cut at ${cut}`).toBe(false);
      if (!handed && bed() > 0.05) handed = heard('theme-hill').at || -1;
    });
    expect(bed(), `cut at ${cut}`).toBeGreaterThan(0.99 * FULL);
    expect(theme()).toBe(0);
    if (!(reached > 0)) continue;
    const beats = ((handed - HILL_MUSIC.beat) * HILL_MUSIC.bpm) / 60;
    expect(Math.abs(beats - Math.round(beats)), `cut at ${cut}: on a beat`).toBeLessThan(0.1);
    if (offset + cut / 1000 < HILL_MUSIC.theme) expect(handed - reached, `cut at ${cut}`).toBeLessThan(1.2);
    else expect(Math.abs(handed - SEAM), `cut at ${cut}`).toBeLessThan(0.05);
  }
});

it('leaving the welcome screen ends it, and the bed that waited for its beat never comes', async () => {
  for (const at of [500, 3000, 9000, 15_300, 15_650, 17_000]) {
    board = new SoundBoard();
    await open('hill', at);
    board.stopMusic(0.8);
    await pass(1000);
    let loudest = 0;
    await pass(20_000, () => (loudest = Math.max(loudest, theme(), bed())));
    expect(loudest, `left at ${at}`).toBe(0);
    expect(heard('ambience').level).toBeCloseTo(FULL, 2);
    // Back again: the bed alone.
    board.playMusic('welcome-bed', true, 1.5);
    await pass(3000);
    expect([theme(), bed() > 0.9 * FULL]).toEqual([0, true]);
  }
});

describe('a hidden page', () => {
  it.each([
    ['comes back during the opening: the music is where the picture is', 1500, 1200, 'theme-hill'],
    ['comes back while the theme plays on', 9000, 2000, 'theme-hill'],
    ['comes back after the seam', 3000, 30_000, 'welcome-bed'],
  ] as const)('%s', async (_, at, away, now) => {
    await open('hill', at);
    board.setHidden(true);
    await pass(away, () => expect(Math.max(theme(), bed())).toBe(0));
    board.setHidden(false);
    await pass(1800, () => expect(both()).toBe(false));
    expect(heard(now).level).toBeGreaterThan(0.85 * FULL);
    expect(now === 'theme-hill' ? bed() : theme()).toBe(0);
    if (now === 'theme-hill') expect(Math.abs(heard(now).at - (HILL_MUSIC.enter.hill.offset + (at + away + 1800) / 1000))).toBeLessThan(0.04);
    await pass(20_000, () => expect(both()).toBe(false));
    expect(bed()).toBeGreaterThan(0.99 * FULL);
  });

  it('hidden just after the opening was cut short: the bed, not the hush again', async () => {
    await open('hill', 1800);
    board.welcomeBed(1500, true);
    await pass(100);
    board.setHidden(true);
    await pass(400);
    board.setHidden(false);
    await pass(3000, () => expect(theme()).toBeLessThan(0.05));
    expect(bed()).toBeGreaterThan(0.85 * FULL);
  });
});

it('switched off it is silent, switched on again it is where it would have been', async () => {
  await open('hill', 4000);
  board.setChannels({ effects: true, music: false, voices: true });
  await pass(800);
  await pass(6000, () => expect(Math.max(theme(), bed())).toBeLessThan(0.001));
  board.setChannels({ effects: true, music: true, voices: true });
  await pass(600);
  expect(theme()).toBeGreaterThan(0.95 * FULL);
  board.setChannels({ effects: true, music: false, voices: true });
  await pass(8000);
  board.setChannels({ effects: true, music: true, voices: true });
  await pass(600);
  expect([theme(), bed() > 0.95 * FULL]).toEqual([0, true]);
});

it('steps back for the rumble and comes up again; the welcome screen’s own music does not', async () => {
  await open('hill', BEATS.hill.breath + 10);
  board.stepBack(0.92);
  await pass(250);
  await pass(600, () => expect(theme()).toBeLessThan(0.4 * FULL));
  await pass(1100);
  expect(theme()).toBeGreaterThan(0.95 * FULL);
  await pass(16_000);
  board.stepBack(0.92);
  await pass(300);
  expect(bed()).toBeGreaterThan(0.99 * FULL);
});

it('a slow download joins where the picture is; one that fails leaves the bed at its own time', async () => {
  slow = 900;
  await open('hill', 2500);
  expect(Math.abs(heard('theme-hill').at - (HILL_MUSIC.enter.hill.offset + 2.5))).toBeLessThan(0.04);
  board = new SoundBoard();
  broken = true;
  await open('hill', 9000, (t) => t < 6000 && expect(bed()).toBe(0));
  expect([theme(), bed() > 0.8 * FULL]).toEqual([0, true]);
});

it('the next beat', () => {
  const beat = 60 / HILL_MUSIC.bpm;
  expect(nextBeat(beatAt(5))).toBeCloseTo(beatAt(5), 6);
  expect(nextBeat(beatAt(5) + 0.01)).toBeCloseTo(beatAt(5) + beat, 6);
});
