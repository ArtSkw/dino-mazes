/**
 * What is said in the opening "The hill blinks" (openingHill.ts): as the picture lands one of the
 * four small friends says hello in a word or two, or laughs. Giganto himself never speaks here.
 */
import { voiceCue, type Cut } from './audio';
import manifest from '../data/audioManifest.json';
import type { CharacterId, Lang } from '../domain/types';

export type Greeter = Exclude<CharacterId, 'giganto'>;
export const GREETERS: readonly Greeter[] = ['tiny', 'rocky', 'bill', 'mazu'];

/** What a friend says hello with: how long it lasts, and whether it is a laugh. */
export interface Hello {
  who: Greeter;
  ms: number;
  laugh: boolean;
  /** How far the mouth is open `since` ms after the start: 0 closed, 1 wide. Closed while nothing is heard. */
  mouth?: (since: number) => number;
}

/** The words first, then the laugh (recorded once for both languages). */
export function greetingCuts(who: Greeter, lang: Lang): Cut[] {
  return [voiceCue(lang, `greet-${who}`), voiceCue(lang, `greet-${who}-laugh`)].flatMap((c) => (c ? [{ src: c.src, from: 0, to: c.s, head: 0.005, tail: 0.02, speech: true }] : []));
}

/** The mouth is read off the recording in steps this long (ms). */
const MOUTH_STEP = 20;

/** The mouth that says this: as far open as the voice is loud. It opens a moment ahead of the sound, closes slower, and is shut as the recording ends. */
export function mouthOf(samples: Float32Array, rate: number): (since: number) => number {
  const n = Math.round((rate * MOUTH_STEP) / 1000);
  const loud = Array.from({ length: Math.ceil(samples.length / n) }, (_, i) => {
    const part = samples.subarray(i * n, (i + 1) * n);
    return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
  });
  const most = Math.max(...loud, 1e-6);
  const open = loud.map((v) => {
    const k = Math.min(1, Math.max(0, v / most - 0.08) / 0.5) ** 0.7;
    // A breath is no word.
    return k < 0.2 ? 0 : k;
  });
  const last = open.length - 1;
  const at = (i: number): number => open[i] ?? 0;
  for (let i = last; i >= 0; i--) open[i] = Math.max(at(i), at(i + 1) - 0.28);
  for (let i = 0; i <= last; i++) open[i] = Math.min(Math.max(at(i), at(i - 1) - 0.1), 0.28 * i, 0.16 * (last - i));
  return (since) => {
    const u = since / MOUTH_STEP;
    const i = Math.floor(u);
    return at(i) + (at(i + 1) - at(i)) * (u - i);
  };
}

/** The leaves are pushed aside: their rustle is over as the butterfly sits down. */
export const RUSTLE: Cut = { src: manifest.fx.curtains.src, from: 0, to: 0.89, head: 0.005, tail: 0.32, speech: false };
