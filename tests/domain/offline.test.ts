/** Keeping the game and its voices for offline play (src/platform/offline.ts), with a stand-in for the browser. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/game/worldKit', () => ({ importKit: async () => null }));
import type { Controller } from '../../src/app/controller';
import type { Lang } from '../../src/domain/types';
import { voiceFiles } from '../../src/game/audio';

/** Some lines share a recording. */
const files = (lang: Lang): number => new Set(voiceFiles(lang)).size;
const PL = files('pl');
/** Long enough for a whole round of voices, shorter than the first wait for another. */
const ROUND = 20_000;

let kept: Map<string, unknown>;
let asked: number;
let network: (nth: number) => boolean;
let room: boolean;
let cachesOpen: boolean;
let register: ReturnType<typeof vi.fn>;
let changed: () => void;
let ctrl: { lang: string };

/** A launch of the game: the page's own memory starts empty, the cache stays. */
async function launch(): Promise<void> {
  vi.resetModules();
  const { registerServiceWorker } = await import('../../src/platform/offline');
  const listeners: Array<(e: { type: string }) => void> = [];
  ctrl = Object.assign({ lang: 'pl' }, { state: { screen: 'play' }, on: (fn: (e: { type: string }) => void) => listeners.push(fn) });
  changed = () => listeners.forEach((fn) => fn({ type: 'state' }));
  let onLoad = (): void => undefined;
  vi.stubGlobal('addEventListener', (_: string, fn: () => void) => (onLoad = fn));
  registerServiceWorker(ctrl as unknown as Controller);
  onLoad();
}

beforeEach(() => {
  kept = new Map();
  asked = 0;
  network = () => true;
  room = true;
  cachesOpen = true;
  register = vi.fn(async () => ({ waiting: null, addEventListener: () => undefined, update: async () => undefined }));
  vi.useFakeTimers();
  vi.stubEnv('DEV', false);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', { href: 'https://game.test/' });
  vi.stubGlobal('navigator', { serviceWorker: { register } });
  vi.stubGlobal('caches', {
    open: async () => {
      if (!cachesOpen) throw new Error('no cache');
      return {
        keys: async () => [...kept.keys()].map((url) => ({ url })),
        match: async (url: string) => kept.get(url),
        delete: async (req: { url: string }) => kept.delete(req.url),
        put: async (url: string, res: unknown) => {
          if (!room) throw new Error('QuotaExceededError');
          kept.set(url, res);
        },
      };
    },
  });
  vi.stubGlobal('fetch', async () => {
    if (!network(++asked)) throw new TypeError('Failed to fetch');
    return { ok: true };
  });
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('voices for offline play', () => {
  it('wait until the game is running, then come once', async () => {
    await launch();
    await vi.advanceTimersByTimeAsync(3_900);
    expect(asked).toBe(0);
    await vi.advanceTimersByTimeAsync(ROUND);
    expect(kept.size).toBe(PL);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(asked).toBe(PL);
  });

  it('cut short, they are picked up at the next launch, only the missing ones', async () => {
    network = (n) => n <= 10;
    await launch();
    await vi.advanceTimersByTimeAsync(ROUND);
    expect(kept.size).toBe(10);
    vi.clearAllTimers();
    asked = 0;
    network = () => true;
    await launch();
    await vi.advanceTimersByTimeAsync(ROUND);
    expect(kept.size).toBe(PL);
    expect(asked).toBe(PL - 10);
  });

  it('cut short, they are picked up later in the same session', async () => {
    network = (n) => n <= 10;
    await launch();
    await vi.advanceTimersByTimeAsync(ROUND);
    expect(kept.size).toBe(10);
    network = () => true;
    await vi.advanceTimersByTimeAsync(60_000 + ROUND);
    expect(kept.size).toBe(PL);
  });

  it('a cache that fails once does not stop them for the whole session', async () => {
    cachesOpen = false;
    await launch();
    await vi.advanceTimersByTimeAsync(ROUND);
    cachesOpen = true;
    ctrl.lang = 'en';
    changed();
    await vi.advanceTimersByTimeAsync(ROUND);
    expect(kept.size).toBe(files('en'));
  });

  it('with no room left, the rest is not downloaded for nothing', async () => {
    room = false;
    await launch();
    await vi.advanceTimersByTimeAsync(ROUND);
    expect(asked).toBe(1);
  });
});

describe('a service worker that cannot be registered', () => {
  it('leaves a trace and is tried again in the same session', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    register.mockRejectedValueOnce(new Error('no network'));
    await launch();
    await vi.advanceTimersByTimeAsync(ROUND);
    expect(warn).toHaveBeenCalledOnce();
    expect(kept.size).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000 + ROUND);
    expect(register).toHaveBeenCalledTimes(2);
    expect(kept.size).toBe(PL);
  });
});

describe('the service worker', () => {
  it('with no room left, still hands over the voice it fetched', async () => {
    const on: Record<string, (e: unknown) => void> = {};
    const self = { location: { origin: 'https://game.test' }, addEventListener: (type: string, fn: (e: unknown) => void) => (on[type] = fn) };
    const voice = { ok: true, clone: () => voice };
    const full = { open: async () => ({ match: async () => undefined, put: async () => Promise.reject(new Error('QuotaExceededError')) }) };
    const source = readFileSync('tools/build/sw-template.js', 'utf8').replace('__PRECACHE__', '[]');
    new Function('self', 'caches', 'fetch', source)(self, full, async () => voice);
    let answer: Promise<unknown> | undefined;
    on.fetch!({ request: { method: 'GET', url: 'https://game.test/assets/audio/voice/pl/hello.m4a' }, respondWith: (p: Promise<unknown>) => (answer = p) });
    await expect(answer).resolves.toBe(voice);
  });
});
