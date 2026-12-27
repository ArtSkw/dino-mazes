/**
 * How a friend with an arm of her own says hello (arm.ts), in place of the painted wave: the chart the
 * actor plays on the bending picture. The arm, the neck, the eyes and the mouth each set off in their turn.
 */
import type Phaser from 'phaser';
import type { CharacterId } from '../domain/types';
import { PLATE } from './actorTiming';
import type { ArmAim, ArmTemper } from './arm';
import { PUPPET_BLINK, type Act, type Beat, type Nape } from './puppet';

const DEG = Math.PI / 180;

export const ARM_TEMPERS: Partial<Record<CharacterId, ArmTemper>> = {
  // Czupur: quick and loose. The hand flaps after the arm, the fingers after the hand.
  // Giganto: heavy. Each joint sets off after the one before it, and nothing swings.
  giganto: { up: [0.95, 0.75], fore: [0.93, 0.72], hand: [0.9, 0.8], trail: [0.9, 0.8], trailS: [0.2, 0.16] },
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

// ---------------------------------------------------------------------------
// Giganto (TRAILER_POLISH.md decisions 9 and 12): slow, heavy, never cheerful. Two versions to choose from.

/** Where his head turns, and the band of neck that gives way under it (canvas px): nape, neck, throat, the open air under the jaw. */
const NAPE: Nape = { at: [350, 790], band: [[215, 480, 820], [430, 630, 900], [590, 680, 940], [720, 790, 945]] };

/** A slow blink on the way: the lids of a giant take their time. */
const heavyBlink = (then: Partial<Beat> = {}): Beat[] => [
  step(PUPPET_BLINK.half * 2, { eyes: 'idle-03', ...then }),
  step(PUPPET_BLINK.closed * 2.4, { eyes: 'idle-04' }),
  step(PUPPET_BLINK.opening * 2, { eyes: 'idle-05' }),
];

/** His paw raised before his chest, the claws open. */
const PAW: ArmAim = { up: 1, fore: -21 * DEG, hand: -100 * DEG, fingers: -9 * DEG };

/**
 * a, one slow raised hand: the eye finds the child; he takes the weight back and the shoulder heaves; the forearm
 * comes after it, the paw hanging from the wrist; it unfolds, the claws last. The head nods once, as far as a giant nods.
 */
export function pawGreeting(up: boolean): Beat[] {
  const eye = { eyeX: -0.075, eyeY: 0.03 };
  return [
    ...(up
      ? []
      : [
          step(170, { act: at(0, eye) }),
          step(200, { act: at(-1.5, { ...eye, bow: -1 * DEG, air: 1 }), arm: { up: 1 } }),
          step(560, { arm: { ...PAW, hand: -8 * DEG, fingers: 6 * DEG } }),
        ]),
    step(560, { arm: { ...PAW, fingers: 5 * DEG }, act: at(1, { ...eye, bow: 1.8 * DEG, air: 1 }) }),
    ...heavyBlink({ arm: PAW }),
    step(620, { act: at(1.3, { ...eye, bow: 2.4 * DEG, air: 0.2 }) }),
    step(340, { arm: { up: 0.8, fore: -17 * DEG, hand: -30 * DEG, fingers: 4 * DEG }, act: at(0.4, { ...eye, bow: 0.6 * DEG, air: 0 }) }),
    step(760, { arm: null, act: at(0, { ...eye, bow: 0, air: 0.3 }) }),
    step(300, { act: null }),
  ];
}

/**
 * b, no hand: he bows to the child. The eye finds it first; a breath in, and the great head comes down; he looks;
 * the breath goes out through the nose and stirs the leaves; he rises.
 */
export function bowGreeting(): Beat[] {
  const eye = { eyeX: -0.075, eyeY: 0.05 };
  return [
    step(280, { act: at(0, eye) }),
    step(420, { act: at(-1.2, { ...eye, bow: -1.4 * DEG, air: 1 }) }),
    step(1050, { act: at(1.6, { ...eye, bow: 7.5 * DEG, air: 1 }) }),
    ...heavyBlink(),
    step(260, {}),
    step(900, { act: at(2.1, { ...eye, bow: 8.6 * DEG, air: 0 }), puff: true }),
    step(1150, { act: at(-0.4, { ...eye, bow: 0, air: 0.35 }) }),
    step(300, { act: null }),
  ];
}

/** How far a leaf leans `ms` into his breath: pressed down, trembling while it lasts, then swinging back (share of the full lean). */
export function blown(ms: number): number {
  if (ms <= 0) return 0;
  if (ms < BREATH_MS) return Math.min(1, ms / 280) ** 0.6 * (1 - 0.1 * Math.sin(ms / 38) * Math.sin((Math.PI * ms) / BREATH_MS));
  const t = ms - BREATH_MS;
  return Math.exp(-t / 420) * Math.cos(t / 170);
}
const BREATH_MS = 820;
const STIR_MS = 2900;

/** His breath over the leaves in front of him: the nearest first and most, away from his nose. */
export function stir(scene: Phaser.Scene, plants: readonly Phaser.GameObjects.Image[], him: Phaser.GameObjects.Sprite): void {
  const nose = him.x + (0.78 - him.originX) * him.displayWidth;
  for (const p of plants) {
    const far = Math.abs(p.x - nose) / him.displayWidth;
    if (!p.active || p.getData('growing') || p.getData('swayTween') || far > 1.1) continue;
    const rest = (p.getData('restAngle') as number | undefined) ?? 0;
    const push = (p.x < nose - him.displayWidth * 0.35 ? -1 : 1) * 13 * (1 - far / 1.5);
    const k = { ms: 0 };
    const lean = (deg: number): void => void p.setData('sway', deg).setData('baseAngle', rest + deg);
    p.setData(
      'swayTween',
      scene.tweens.add({
        targets: k,
        ms: STIR_MS,
        delay: far * 240,
        duration: STIR_MS,
        onUpdate: () => lean(push * blown(k.ms)),
        onComplete: () => {
          lean(0);
          p.setData('swayTween', undefined);
        },
      }),
    );
  }
}

/** The still for reduced motion: a hand up and a mouth open, or a bowed head. */
export interface Still {
  arm?: ArmAim;
  mouth?: number;
  bow?: number;
}
export const STILL_GREETING: Partial<Record<CharacterId, Still>> = { rocky: { arm: UP, mouth: 1 } };
export const GREETINGS: Partial<Record<CharacterId, (up: boolean) => Beat[]>> = { rocky: rockyGreeting };
export const NAPES: Partial<Record<CharacterId, Nape>> = {};

/** Giganto's greeting: `a`, one slow raised hand; `b`, a bow. */
export function useGreet(version: string | null): void {
  if (version !== 'a' && version !== 'b') return;
  NAPES.giganto = NAPE;
  GREETINGS.giganto = version === 'a' ? pawGreeting : bowGreeting;
  STILL_GREETING.giganto = version === 'a' ? { arm: PAW, bow: 2 * DEG } : { bow: 6 * DEG };
}
// ?greet=a|b, on the dev server only.
if (import.meta.env.DEV && typeof location !== 'undefined') useGreet(new URLSearchParams(location.search).get('greet'));
