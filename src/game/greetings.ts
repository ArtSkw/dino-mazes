/**
 * How a friend with an arm of her own says hello (arm.ts), in place of the painted wave: the chart the
 * actor plays on the bending picture. The arm, the neck, the eyes and the mouth each set off in their turn.
 */
import type { CharacterId } from '../domain/types';
import { PLATE } from './actorTiming';
import type { ArmAim, ArmTemper } from './arm';
import type { Act, Beat } from './puppet';

const DEG = Math.PI / 180;

export const ARM_TEMPERS: Partial<Record<CharacterId, ArmTemper>> = {
  // Czupur: quick and loose. The hand flaps after the arm, the fingers after the hand.
  rocky: { up: [0.62, 2.6], fore: [0.5, 2.9], hand: [0.5, 3.4], trail: [0.75, 0.9], trailS: [0.06, 0.055] },
};

/** Czupur's hand up beside his neck. */
export const UP: ArmAim = { up: 40 * DEG, upper: 0.66, fore: -80 * DEG, lower: 1, shape: 'open', behind: false };
/** The wave: the forearm so many degrees to a side, the hand further. */
export const tilt = (deg: number): ArmAim => ({ ...UP, fore: (UP.fore as number) + deg * DEG, hand: deg * 1.7 * DEG });
/** At the child, the neck leaning so far (share of its reach is the caller's). */
const at = (bend: number, more?: Partial<Act>): Act => ({ bend: bend * DEG, rise: 0, eyeX: 0, eyeY: 0, ...more });
const step = (ms: number, beat: Partial<Beat>): Beat => ({ frame: PLATE, ms, ...beat });

/** `up`: the hand is up already (another tap): he just goes on waving. */
export function rockyGreeting(up: boolean): Beat[] {
  const rise: Beat[] = [
    // A small gathering, then the shoulder, then all the rest at once.
    step(90, { act: at(-1.5, { stretch: -0.03, wide: 0.6 }), arm: { up: -5 * DEG, fore: 6 * DEG } }),
    step(60, { arm: { ...UP, fore: 0, lower: 1 }, mouth: 0.6 }),
    step(230, { arm: UP, act: at(4, { stretch: 0.05, wide: 1 }), mouth: 1 }),
  ];
  const wave = [11, -12, 11, -12].map((deg, i) => step(150, { arm: tilt(deg), act: at(i % 2 ? 4.4 : 2.6, { stretch: 0.04, wide: 0.6 }), mouth: i % 2 ? 0.8 : 1 }));
  return [
    ...(up ? [] : rise),
    ...wave,
    step(170, { arm: UP, act: at(3, { stretch: 0.03 }) }),
    step(130, { arm: { ...UP, fore: -58 * DEG, up: 28 * DEG }, mouth: 0.35 }),
    step(330, { arm: null, act: null, mouth: 0 }),
  ];
}

/** The hand up, for reduced motion. */
export const STILL_GREETING: Partial<Record<CharacterId, ArmAim>> = { rocky: UP };
export const GREETINGS: Partial<Record<CharacterId, (up: boolean) => Beat[]>> = { rocky: rockyGreeting };
