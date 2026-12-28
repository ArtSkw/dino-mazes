/**
 * How a friend with an arm of her own says hello (arm.ts), in place of the painted wave: the chart the
 * actor plays on the bending picture. The arm, the neck, the eyes and the mouth each set off in their turn.
 */
import type Phaser from 'phaser';
import type { CharacterId } from '../domain/types';
import { PLATE } from './actorTiming';
import type { ArmAim, ArmTemper } from './arm';
import { PUPPET_BLINK, type Act, type Beat, type Nape, type Pose } from './puppet';

const DEG = Math.PI / 180;

export const ARM_TEMPERS: Partial<Record<CharacterId, ArmTemper>> = {
  // Czupur: quick and loose. The hand flaps after the arm, the fingers after the hand.
  rocky: { up: [0.62, 2.6], fore: [0.5, 2.9], hand: [0.5, 3.4], trail: [0.75, 0.9], trailS: [0.06, 0.055] },
  // Miłka: it floats up and settles; the fingers come last, one long soft ripple.
  tiny: { up: [0.86, 1.7], fore: [0.78, 1.8], hand: [0.62, 2.1], trail: [0.55, 1.1], trailS: [0.09, 0.1] },
  // Rudzia: there at once, then still; nothing dangles.
  mazu: { up: [0.8, 3.1], fore: [0.74, 3.2], hand: [0.72, 4.2], trail: [0.3, 0.45], trailS: [0.035, 0.04] },
  // Dudek: slowly, as if nobody were to notice.
  bill: { up: [0.92, 2], fore: [0.88, 1.9], hand: [0.72, 2.3], trail: [0.4, 0.8], trailS: [0.07, 0.08] },
};

/** Czupur's hand up beside his neck. */
export const UP: ArmAim = { up: 40 * DEG, upper: 0.66, fore: -80 * DEG, lower: 1, shape: 'open', behind: false };
/** The wave: the forearm so many degrees to a side, the hand further. */
export const tilt = (deg: number): ArmAim => ({ ...UP, fore: (UP.fore as number) + deg * DEG, hand: deg * 1.7 * DEG });
/** At the child, the neck leaning so far (share of its reach is the caller's). */
export const at = (bend: number, more?: Partial<Act>): Act => ({ bend: bend * DEG, rise: 0, eyeX: 0, eyeY: 0, ...more });
export const step = (ms: number, beat: Partial<Beat>): Beat => ({ frame: PLATE, ms, ...beat });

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
// Miłka: first her eyes have you, then the head comes floating after them, and last of all the hand, beside her cheek.

export const TINY_UP: ArmAim = { up: 4 * DEG, upper: 0.8, fore: 100 * DEG, lower: 0.86, shape: 'open', behind: false };
const ripple = (deg: number): ArmAim => ({ ...TINY_UP, fore: (TINY_UP.fore as number) + deg * 0.35 * DEG, hand: deg * DEG, fingers: deg * 0.8 * DEG });

export function tinyGreeting(up: boolean): Beat[] {
  const rise: Beat[] = [
    step(180, { act: at(0, { wide: 1 }) }),
    step(120, { act: at(-2.2, { wide: 1, tilt: -4 * DEG, stretch: 0.02 }), arm: { up: -2 * DEG } }),
    step(420, { arm: TINY_UP, act: at(-3.4, { wide: 0.8, tilt: -6 * DEG, stretch: 0.03 }), mouth: 0.55 }),
  ];
  return [
    ...(up ? [] : rise),
    ...[14, -11, 13, -10].map((deg, i) => step(230, { arm: ripple(deg), act: at(i % 2 ? -3.6 : -1.6, { wide: 0.5, tilt: (i % 2 ? -6 : -3.5) * DEG, stretch: 0.02 }), mouth: i % 2 ? 0.6 : 1 })),
    step(160, { arm: TINY_UP, mouth: 0.5 }),
    step(180, { arm: { ...TINY_UP, fore: 70 * DEG, up: 0 }, act: at(-1), mouth: 0.2 }),
    step(420, { arm: null, act: null, mouth: 0 }),
  ];
}

// ---------------------------------------------------------------------------
// Rudzia: a bird. She has seen you: the head cocked, quite still. Then the hand is up, all at once, and still again;
// the head goes over to the other side and the fingers say it once more.

export const MAZU_UP: ArmAim = { up: -3 * DEG, upper: 0.76, fore: 135 * DEG, lower: 0.78, shape: 'open', behind: false };
const flick = (deg: number): ArmAim => ({ ...MAZU_UP, fore: (MAZU_UP.fore as number) + deg * 0.3 * DEG, hand: deg * DEG, fingers: deg * 0.6 * DEG });

export function mazuGreeting(up: boolean): Beat[] {
  const seen = at(-3, { tilt: -8 * DEG, stretch: 0.03, wide: 1 });
  const other = at(3.5, { tilt: 8 * DEG, stretch: 0.045, wide: 0.5 });
  return [
    ...(up ? [] : [step(330, { act: seen }), step(60, { arm: { up: 3 * DEG, fore: -6 * DEG } }), step(380, { arm: MAZU_UP, mouth: 1 })]),
    step(90, { act: other }),
    ...[17, -15, 17, -13].map((deg) => step(95, { arm: flick(deg), mouth: 1 })),
    step(430, { arm: MAZU_UP, mouth: 0.85 }),
    step(120, { arm: { ...MAZU_UP, fore: 100 * DEG }, act: at(0), mouth: 0.3 }),
    step(300, { arm: null, act: null, mouth: 0 }),
  ];
}

// ---------------------------------------------------------------------------
// Dudek: shy. He ducks and shuts his eyes, and meanwhile the hand slips away behind the leaves beside him;
// first its fingertips look out, then he does. The fingers say hello for him; the head stays level all the while.

/**
 * How far his hand goes: over the leaves beside him, which reach up to `leaves` of his height (a third on a
 * tablet, over half on a phone held upright). `slip`: on its way there, low and out to the side, where they
 * hide it; `tips`: no more than the fingertips.
 */
export function billArm(leaves: number): Record<'up' | 'slip' | 'tips', ArmAim> {
  const k = Math.min(1, Math.max(0, (leaves - 0.35) / 0.22));
  const mix = (low: number, high: number): number => low + (high - low) * k;
  const lower = mix(0.63, 1.73);
  const up: ArmAim = { up: mix(-38, -60) * DEG, upper: mix(1.08, 1.1), fore: mix(62, 56) * DEG, lower, shape: 'open', behind: false };
  return { up, slip: { ...up, fore: 16 * DEG, lower: 0.1 }, tips: { ...up, lower: lower - 0.32 } };
}

export function billGreeting(raised: boolean, leaves = 0): Beat[] {
  const { up, slip, tips } = billArm(leaves);
  const wiggle = (deg: number): ArmAim => ({ ...up, hand: deg * 0.5 * DEG, fingers: deg * DEG });
  const shy = at(6.5, { eyeX: 0.04, eyeY: 0.04, stretch: -0.1 });
  return [
    ...(raised
      ? []
      : [
          step(140, { act: at(0, { wide: 1, stretch: 0.02 }) }),
          step(PUPPET_BLINK.half * 2, { eyes: 'idle-03', act: shy }),
          step(300, { eyes: 'idle-04', act: shy, arm: slip, mouth: 0.25 }),
          step(380, { eyes: 'idle-05', act: at(3, { stretch: -0.06 }), arm: tips, mouth: 0.4 }),
          step(340, { act: at(-4, { stretch: 0.02 }), arm: up, mouth: 0.8 }),
        ]),
    ...[16, -12, 16, -12].map((deg, i) => step(170, { arm: wiggle(deg), act: at(i % 2 ? -4.6 : -3.4, { stretch: 0.02 }), mouth: 1 })),
    step(200, { arm: up, mouth: 0.8 }),
    // Enough. Down with it, and a slow blink (not when his hand was up already: he has just had one).
    step(PUPPET_BLINK.half * 2, { eyes: raised ? undefined : 'idle-03', arm: null, act: at(1, { stretch: -0.05 }), mouth: 0.3 }),
    step(PUPPET_BLINK.closed * 2, { eyes: raised ? undefined : 'idle-04', mouth: 0 }),
    step(PUPPET_BLINK.opening * 2, { eyes: raised ? undefined : 'idle-05' }),
    step(420, { act: null }),
  ];
}

// ---------------------------------------------------------------------------
// Giganto (TRAILER_POLISH.md decisions 9 and 12): slow, heavy, never cheerful, and his mouth stays shut.

/** Where his head turns, and the band of neck that gives way under it (canvas px): nape, neck, throat, the open air under the jaw. */
const NAPE: Nape = { at: [350, 790], band: [[215, 480, 820], [430, 630, 900], [590, 680, 940], [720, 790, 945]] };

/** A slow blink on the way: the lids of a giant take their time. */
const heavyBlink = (): Beat[] => [
  step(PUPPET_BLINK.half * 2, { eyes: 'idle-03' }),
  step(PUPPET_BLINK.closed * 2.4, { eyes: 'idle-04' }),
  step(PUPPET_BLINK.opening * 2, { eyes: 'idle-05' }),
];

/**
 * No hand: he bows to the child. The eye finds it first; a breath in, and the great head comes down; he looks;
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
    step(900, { act: at(2.1, { ...eye, bow: 8.6 * DEG, air: 0 }), puff: 1 }),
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

/** His breath over the leaves in front of him: the nearest first and most, away from his nose. `share`: how strong, 1 is his greeting. */
export function stir(scene: Phaser.Scene, plants: readonly Phaser.GameObjects.Image[], him: Phaser.GameObjects.Sprite, share: number): void {
  const nose = him.x + (0.78 - him.originX) * him.displayWidth;
  for (const p of plants) {
    const far = Math.abs(p.x - nose) / him.displayWidth;
    if (!p.active || p.getData('growing') || p.getData('swayTween') || far > 1.1) continue;
    const rest = (p.getData('restAngle') as number | undefined) ?? 0;
    const push = (p.x < nose - him.displayWidth * 0.35 ? -1 : 1) * 13 * share * (1 - far / 1.5);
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

/** How high the leaves reach where a hand comes up beside her (share of her height). */
export function leavesBeside(her: Phaser.GameObjects.Sprite, plants: readonly Phaser.GameObjects.Image[]): number {
  const x = her.x + (0.86 - her.originX) * her.displayWidth;
  return Math.max(0, ...plants.filter((p) => p.active && Math.abs(p.x - x) < p.displayWidth * 0.4).map((p) => (her.y - p.y + p.displayHeight) / her.displayHeight));
}

/** The still for reduced motion: a hand up and a mouth open, or a bowed head; laughing lids, eyes that look up. */
export interface Still {
  arm?: ArmAim | ((leaves: number) => ArmAim);
  other?: ArmAim;
  mouth?: number;
  bow?: number;
  laugh?: true;
  pose?: Partial<Pose>;
}
export const STILL_GREETING: Partial<Record<CharacterId, Still>> = { rocky: { arm: UP, mouth: 1 }, tiny: { arm: TINY_UP, mouth: 1 }, mazu: { arm: MAZU_UP, mouth: 1 }, bill: { arm: (leaves) => billArm(leaves).up, mouth: 1 }, giganto: { bow: 6 * DEG } };
export const GREETINGS: Partial<Record<CharacterId, (up: boolean, leaves?: number) => Beat[]>> = { rocky: rockyGreeting, tiny: tinyGreeting, mazu: mazuGreeting, bill: billGreeting, giganto: bowGreeting };
export const NAPES: Partial<Record<CharacterId, Nape>> = { giganto: NAPE };
