/**
 * The hill's own music (data/hillMusic.ts, audio.ts playHill), heard through a stand-in for the
 * browser's sound: where it is, how loud, and that there is never a second melody beside it.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));
import manifest from '../../src/data/audioManifest.json';
import { HILL_MUSIC, nextBeat, type HillMusicMode } from '../../src/data/hillMusic';
import { SoundBoard } from '../../src/game/audio';
import { BEATS } from '../../src/game/openingHill';

let clock = 0;
let slow = 0;
let broken = false;
/** The browser calls its sound running, but its clock stands for this long yet (ms). */
let still = 0;
/** Safari: a resume made without a tap waits for good. */
let untapped = false;

class Param {
  value = 1;
  events: Array<{ v: number; t: number; tau: number }> = [];
  setTargetAtTime(v: number, t: number, tau: number): void {
    this.events.push({ v, t, tau });
    this.events.sort((a, b) => a.t - b.t);
  }
  setValueAtTime = (v: number, t: number): void => this.setTargetAtTime(v, t, 0);
  linearRampToValueAtTime = (v: number, t: number): void => this.setTargetAtTime(v, t, 0);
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
  decodeAudioData = async (src: string): Promise<object> => ({ src, duration: Object.values(manifest.music).find((m) => src.includes(m.src))?.s ?? 36 });
  resume = (): Promise<void> => (untapped ? new Promise(() => undefined) : Promise.resolve(void (this.state = 'running')));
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
    if (still > 0) still -= 10;
    else if (ctx.state === 'running') {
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
/** Music at its usual level. */
const FULL = 0.8;

let board: SoundBoard;
beforeEach(() => {
  clock = 1000;
  slow = 0;
  broken = false;
  still = 0;
  untapped = false;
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

type Mode = HillMusicMode;
/** The hand-over (s of the hill's file): the bed begins on its bar while the file fades away under it. */
const crossing = (mode: Mode): boolean => {
  const { at } = heard('theme-hill');
  const { seam } = HILL_MUSIC[mode];
  return at > seam - 0.02 && at < manifest.music[HILL_MUSIC[mode].file].s;
};
/** Two melodies at once: the other has begun, and this is not the short hand-over. */
const both = (mode: Mode = 'hill'): boolean => !crossing(mode) && Math.min(theme(), bed()) > 0.2 * FULL;
const BED_CUE: Record<Mode, number> = { hill: 6037, 'hill-return': 1540 };

/** The opening from its tap to `until` ms after it, with the cues that concern the music. */
async function open(mode: Mode, until: number, each: (t: number) => void = () => undefined): Promise<void> {
  board.unlock();
  board.setAmbience(0.5, 100);
  for (let t = 0; t < until; t += 10) {
    if (t === 0) board.playHill(mode, 0);
    if (t === Math.ceil(BED_CUE[mode] / 10) * 10) board.welcomeBed(1500, false);
    await pass(10, () => each(t + 10));
  }
}

describe.each(['hill', 'hill-return'] as const)("%s: the hill's own music", (mode) => {
  const { file, theme: melody, seam } = HILL_MUSIC[mode];
  const length = manifest.music[file].s;

  it('keeps to the picture from the tap, then the bed takes over on the bar, never two melodies but for the short hand-over', async () => {
    let handed = 0;
    await open(mode, 20_000, (t) => {
      expect(both(mode), `at ${t}`).toBe(false);
      if (t > 60 && t / 1000 < seam) expect(Math.abs(heard('theme-hill').at - t / 1000), `at ${t}`).toBeLessThan(0.03);
      if (!handed && bed() > 0.05) handed = t;
      if (t > 200 && t / 1000 < seam) expect(theme(), `at ${t}`).toBeGreaterThan(0.95 * FULL);
      if (t / 1000 > length + 0.02) expect(theme(), `at ${t}`).toBe(0);
    });
    expect(length - seam).toBeLessThanOrEqual(0.75);
    expect(Math.abs(handed / 1000 - seam)).toBeLessThan(0.05);
    expect(bed()).toBeGreaterThan(0.99 * FULL);
    // It loops from its first beat on.
    expect(heard('welcome-bed').at).toBeCloseTo(20 - seam, 1);
  });

  it('the jungle comes up to its usual level when the bed takes over, not before', async () => {
    await open(mode, seam * 1000);
    expect(heard('ambience').level).toBeCloseTo(0.5 * FULL, 2);
    await pass(12_000);
    expect(heard('ambience').level).toBeCloseTo(FULL, 2);
  });

  it('is there from the tap, and its theme begins as the picture clears, before the friends have settled', () => {
    const at = melody * 1000;
    if (mode === 'hill') expect(Math.abs(at - BEATS.hill.wipe)).toBeLessThan(34);
    expect(at).toBeGreaterThan(BEATS[mode].breath);
    expect(at).toBeLessThan(mode === 'hill' ? BEATS.hill.clear : BEATS['hill-return'].crest);
  });

  it('is cut as the game expects it: the theme and the hand-over bar of the recording lie where they are said to be', () => {
    type Part = { from: number; to: number; at: number; out: number };
    const cues = JSON.parse(readFileSync('audio/cues.json', 'utf8')) as { music: Array<{ id: string; cuts?: Record<string, Part[]> }> };
    const parts = cues.music.find((m) => m.id === 'theme-hill')!.cuts![file]!;
    expect(parts).toHaveLength(2);
    // The recording's own seconds (measured): the theme begins at 8.0, a bar is 8/3 s; it begins a hair early for the attack.
    const [, last] = parts;
    const heardAt = (s: number): number => last!.at + s - last!.from;
    expect(Math.abs(heardAt(8) - melody)).toBeLessThan(0.005);
    const bars = ((seam - melody) * HILL_MUSIC.bpm) / 60 / 4;
    expect(Math.abs(bars - Math.round(bars))).toBeLessThan(0.01);
    // It fades away with the hand-over (the return a tenth of a second before it, as in the approved mix).
    expect(Math.abs(heardAt(last!.to) - last!.out - seam)).toBeLessThan(0.11);
  });
});

it('cut short, it makes way on the next beat; once its theme plays it goes on to its seam', async () => {
  for (const mode of ['hill', 'hill-return'] as const) {
    const { theme: melody, seam } = HILL_MUSIC[mode];
    for (let cut = 0; cut < BEATS[mode].end - 100; cut += mode === 'hill' ? 430 : 170) {
      board = new SoundBoard();
      await open(mode, cut);
      const reached = heard('theme-hill').at;
      board.welcomeBed(1500, true);
      let handed = 0;
      let together = 0;
      await pass(20_000, () => {
        if (theme() > 0.2 * FULL && bed() > 0.2 * FULL) together += 10;
        if (!handed && bed() > 0.05) handed = heard('theme-hill').at || -1;
      });
      const what = `${mode} cut at ${cut}`;
      expect(together, what).toBeLessThanOrEqual(reached >= melody ? 700 : 200);
      expect(bed(), what).toBeGreaterThan(0.99 * FULL);
      expect(theme(), what).toBe(0);
      if (!(reached > 0)) continue;
      if (reached >= melody) {
        expect(Math.abs(handed - seam), what).toBeLessThan(0.05);
        continue;
      }
      const beats = ((handed - melody) * HILL_MUSIC.bpm) / 60;
      expect(Math.abs(beats - Math.round(beats)), `${what}: on a beat`).toBeLessThan(0.1);
      expect(handed - reached, what).toBeLessThan(1.2);
    }
  }
});

it('leaving the welcome screen ends it, and the bed that waited for its beat never comes', async () => {
  for (const at of [500, 3000, 9000, 13_800, 14_100, 17_000]) {
    board = new SoundBoard();
    await open('hill', at);
    board.stopMusic(0.8);
    await pass(1000);
    let loudest = 0;
    await pass(20_000, () => (loudest = Math.max(loudest, theme(), bed())));
    expect(loudest, `left at ${at}`).toBe(0);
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
    if (now === 'theme-hill') expect(Math.abs(heard(now).at - (at + away + 1800) / 1000)).toBeLessThan(0.04);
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

it('back from the background without a tap the sound may stay off; the next tap brings it back', async () => {
  await open('hill', 9000);
  board.setHidden(true);
  await pass(500);
  untapped = true;
  board.setHidden(false);
  board.play('hop');
  await pass(1000);
  expect(Math.max(theme(), bed())).toBe(0);
  untapped = false;
  board.unlock();
  await pass(1000);
  expect(theme()).toBeGreaterThan(0.95 * FULL);
  expect(Math.abs(heard('theme-hill').at - 11.5)).toBeLessThan(0.04);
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
  board.stepBack();
  await pass(200);
  await pass(600, () => expect(theme() / FULL).toBeCloseTo(HILL_MUSIC.rumble.to, 1));
  await pass(700);
  expect(theme()).toBeGreaterThan(0.95 * FULL);
  await pass(16_000);
  board.stepBack();
  await pass(300);
  expect(bed()).toBeGreaterThan(0.99 * FULL);
});

it('a slow download joins where the picture is; one that fails leaves the bed at its own time', async () => {
  slow = 900;
  await open('hill', 2500);
  expect(Math.abs(heard('theme-hill').at - 2.5)).toBeLessThan(0.04);
  board = new SoundBoard();
  broken = true;
  await open('hill', 9000, (t) => t < 6000 && expect(bed()).toBe(0));
  expect([theme(), bed() > 0.8 * FULL]).toEqual([0, true]);
});

it('a browser whose clock starts late: the music is where the picture is, and the rustle that is long past stays away', async () => {
  still = 2600;
  await open('hill', 3500, (t) => {
    if (t === 130) board.play('curtains');
    if (t > 2700) expect(Math.abs(heard('theme-hill').at - t / 1000), `at ${t}`).toBeLessThan(0.04);
  });
  expect(theme()).toBeGreaterThan(0.95 * FULL);
  expect(Ctx.now.sources.filter((s) => s.buffer.src.includes('curtains'))).toHaveLength(0);
});

it('a voice counts as heard from its start to its end, and not a moment when voices are off or it is cut short', async () => {
  const cut = { src: 'assets/audio/voice/pl/greet-tiny-laugh.m4a', from: 0, to: 2, head: 0.005, tail: 0.02, speech: true };
  board.unlock();
  board.prepareCuts([cut]);
  await pass(50);
  expect(board.heard(cut)).toBeNull();
  board.playCut(cut, 1);
  expect(board.heard(cut)).not.toBeNull();
  expect(board.heard({ ...cut, src: 'another' })).toBeNull();
  await pass(500);
  expect(board.heard(cut)).not.toBeNull();
  board.stopVoice();
  expect(board.heard(cut)).toBeNull();
  board.setChannels({ effects: true, music: true, voices: false });
  board.playCut(cut, 1);
  expect(board.heard(cut)).toBeNull();
});

it('the next beat', () => {
  const beat = 60 / HILL_MUSIC.bpm;
  for (const mode of ['hill', 'hill-return'] as const) {
    const { theme: melody } = HILL_MUSIC[mode];
    expect(nextBeat(mode, melody - 2 * beat)).toBeCloseTo(melody - 2 * beat, 6);
    expect(nextBeat(mode, melody - 2 * beat + 0.01)).toBeCloseTo(melody - beat, 6);
  }
});
