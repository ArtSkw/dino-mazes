import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SoundBoard } from '../../src/game/audio';

/** Just enough of the browser's sound to tell a recording from the synthesised stand-in. */
let heard: string[];
let time: number;
let missing: boolean;
let asked: string[];
class Ctx {
  state = 'running';
  destination = {};
  get currentTime(): number {
    return (time += 0.01);
  }
  resume = async (): Promise<void> => undefined;
  private param = { value: 1, setValueAtTime: () => 0, setTargetAtTime: () => 0, exponentialRampToValueAtTime: () => 0, linearRampToValueAtTime: () => 0 };
  createGain = (): unknown => ({ gain: { ...this.param }, connect: (to: unknown) => to });
  createDynamicsCompressor = (): unknown => ({ threshold: { value: 0 }, ratio: { value: 0 }, connect: (to: unknown) => to });
  createBufferSource = (): unknown => {
    const node = { buffer: '', playbackRate: { value: 1 }, connect: (to: unknown) => to, stop: () => 0, start: () => heard.push(/fx\/(.+)-\w+\.m4a/.exec(node.buffer)![1]!) };
    return node;
  };
  createOscillator = (): unknown => ({ type: '', frequency: { ...this.param }, connect: (to: unknown) => to, stop: () => 0, start: () => heard.push('beep') });
  decodeAudioData = async (src: string): Promise<string> => src;
}

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 40));

beforeEach(() => {
  heard = [];
  asked = [];
  time = 0;
  missing = false;
  vi.stubGlobal('window', { AudioContext: Ctx });
  vi.stubGlobal('fetch', async (src: string) => {
    asked.push(src);
    if (missing) throw new Error('offline');
    return { ok: true, arrayBuffer: async () => src };
  });
});
afterEach(() => vi.unstubAllGlobals());

it('the very first button tapped has its own recorded sound, once, and never the stand-in beep', async () => {
  for (const id of ['ui-leaf', 'ui-wood'] as const) {
    heard = [];
    const board = new SoundBoard();
    board.fetchTaps();
    board.unlock();
    board.play(id);
    await settle();
    expect(heard).toEqual([id]);
    board.play(id);
    expect(heard).toEqual([id, id]);
  }
});

it('they are fetched before the tap, and only once', async () => {
  const board = new SoundBoard();
  board.fetchTaps();
  expect(asked.filter((s) => s.includes('ui-'))).toHaveLength(2);
  await settle();
  board.unlock();
  await settle();
  expect(asked.filter((s) => s.includes('ui-'))).toHaveLength(2);
});

it('what could not be fetched ahead is asked for again at the tap; without it a button still answers', async () => {
  missing = true;
  const board = new SoundBoard();
  board.fetchTaps();
  await settle();
  board.unlock();
  await settle();
  board.play('ui-leaf');
  await settle();
  expect(heard).toEqual(['beep']);
  missing = false;
  board.play('ui-leaf');
  await settle();
  expect(heard).toEqual(['beep', 'ui-leaf']);
});
