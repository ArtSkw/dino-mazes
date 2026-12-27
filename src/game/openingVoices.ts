/**
 * What is said in the opening "The hill blinks" (openingHill.ts): Giganto breathes out, and as the
 * picture lands one of the four small friends says hello. Giganto himself never speaks here.
 *
 * Each has a slot of its own in the sound list, by the name of its cue. Until it is recorded, a
 * moment of the friend's first line on the welcome screen stands in for it.
 */
import { voiceCue, voiceClip, type Cut } from './audio';
import manifest from '../data/audioManifest.json';
import { VOICES } from '../data/content';
import type { CharacterId, Lang } from '../domain/types';

export type Greeter = Exclude<CharacterId, 'giganto'>;
export const GREETERS: readonly Greeter[] = ['tiny', 'rocky', 'bill', 'mazu'];

/** Where the first word of each friend's hello ends (s): before the next one starts. */
const FIRST_WORD: Record<Greeter, Record<Lang, number>> = {
  tiny: { pl: 0.68, en: 0.63 },
  rocky: { pl: 0.6, en: 0.54 },
  bill: { pl: 0.62, en: 0.52 },
  mazu: { pl: 0.58, en: 0.54 },
};

/** The words of a hello first, a laugh after them when there is one. */
export function greetingCuts(who: Greeter, lang: Lang): Cut[] {
  const cut = (src: string, to: number, tail: number): Cut => ({ src, from: 0, to, head: 0.005, tail, speech: true });
  const word = voiceCue(lang, `greet-${who}`);
  const laugh = voiceCue(lang, `greet-${who}-laugh`);
  const hello = voiceClip(lang, who, VOICES[who].hello[lang]);
  const out: Cut[] = [];
  if (word) out.push(cut(word.src, word.s, 0.02));
  else if (hello) out.push(cut(hello.src, FIRST_WORD[who][lang], 0.06));
  if (laugh) out.push(cut(laugh.src, laugh.s, 0.02));
  return out;
}

/** The low part of his roar alone: a big animal breathing out, felt more than heard. */
export function rumbleCut(lang: Lang): Cut | null {
  const hello = voiceClip(lang, 'giganto', VOICES.giganto.hello[lang]);
  return hello && { src: hello.src, from: 0.09, to: 1.01, head: 0.1, tail: 0.18, lowpass: 440, speech: false };
}

/** The leaves are pushed aside: their rustle is over as the butterfly sits down. */
export const RUSTLE: Cut = { src: manifest.fx.curtains.src, from: 0, to: 0.89, head: 0.005, tail: 0.32, speech: false };
