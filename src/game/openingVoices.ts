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
}

/** The words first, then the laugh (recorded once for both languages). */
export function greetingCuts(who: Greeter, lang: Lang): Cut[] {
  return [voiceCue(lang, `greet-${who}`), voiceCue(lang, `greet-${who}-laugh`)].flatMap((c) => (c ? [{ src: c.src, from: 0, to: c.s, head: 0.005, tail: 0.02, speech: true }] : []));
}

/** The leaves are pushed aside: their rustle is over as the butterfly sits down. */
export const RUSTLE: Cut = { src: manifest.fx.curtains.src, from: 0, to: 0.89, head: 0.005, tail: 0.32, speech: false };
