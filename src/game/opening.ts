/**
 * The opening animation (art/INTRO_ANIMATION_PLAN.md, concept A), ending
 * exactly on the welcome screen:
 *
 *   full  (first launch of the day, ≈ 7.5 s) leaf curtains part, two giant
 *         footsteps (shake, dust, a sweeping shadow), Giganto peeks in from the
 *         left and then stands up in front, the four friends pop up from bushes
 *         one after another, duck into the ground, run under it to the front
 *         as a mound and rise there, the title sign drops on vines and "Graj"
 *         sprouts from a seedling;
 *   short (later launches, ≈ 2 s) curtains, friends rise, sign, sprout;
 *   fade  (reduced motion) the curtains simply fade away.
 *
 * One friend, one entrance, one sound (owner, 26 Dec 2026): the sound belongs to
 * the first time a friend shows up, everything after it is silent. All beats
 * and all sounds are in `openingBeats`; the director only plays that table.
 *
 * Tap or key skips straight to the end. Phaser handles the scene pieces; the
 * curtains, sign and sprout are DOM (live, localized text) driven through
 * `ui.openingStep`. Textures used only here are released at the end.
 */
import Phaser from 'phaser';
import type { Sfx } from './audio';
import type { CharacterActor } from './actor';
import { ASSETS, assetUrl, baseHidden } from './assets';
import { popUp } from './motion';
import type { OpeningMode as AnyOpening } from '../app/controller';
import type { CharacterId } from '../domain/types';
import { peekRest, popupSpots, type Rect } from '../platform/layout';

/** The openings this director plays (openingHill.ts has its own). */
export type OpeningMode = Exclude<AnyOpening, 'hill' | 'hill-return'>;

export type OpeningStep = 'curtains' | 'sign' | 'sprout' | 'leaf' | 'finish';

export interface OpeningHost {
  scene: Phaser.Scene;
  vw(): number;
  vh(): number;
  /** Cast actors, left to right, already placed at their final positions. */
  cast(): CharacterActor[];
  castSlots(): Rect[];
  /** The leaves in front of the cast. */
  plants(): Phaser.GameObjects.Image[];
  step(step: OpeningStep, ms: number): void;
  sfx(name: Sfx, gain?: number, rate?: number): void;
  sparkle(x: number, y: number, n: number): void;
  depth: { shadow: number; peek: number; popup: number; dust: number; shafts: number };
  done(): void;
}

/** One beat of the opening. */
export interface OpeningBeat {
  at: number;
  act: 'curtains' | 'shadow' | 'footstep' | 'peek' | 'bush' | 'show' | 'duck' | 'mound' | 'rise' | 'sign' | 'sprout' | 'end';
  who?: CharacterId;
  /** How long a DOM step (curtains, sign, sprout) takes. */
  ms?: number;
  /** Where a footstep lands (share of the width). */
  x?: number;
  /** `rate` is the pitch, on top of the small random variation every effect has. */
  sound?: { name: Sfx; gain?: number; rate?: number };
}

/**
 * The friends after Giganto, left to right, each with the one sound of their
 * entrance, different enough to be four friends and not one who squeaks four
 * times: Czupur toots his crest, Miłka pops, Rudzia springs (her clip is
 * mastered hotter, so it plays softer), big Dudek pops lower. `at` is when
 * each bush appears in the full opening, uneven so the row never ticks.
 */
const FRIENDS: ReadonlyArray<{ who: CharacterId; at: number; sound: NonNullable<OpeningBeat['sound']> }> = [
  { who: 'rocky', at: 4300, sound: { name: 'toot' } },
  { who: 'tiny', at: 4650, sound: { name: 'pop' } },
  { who: 'mazu', at: 5080, sound: { name: 'hop', gain: 0.8 } },
  { who: 'bill', at: 5470, sound: { name: 'pop', rate: 0.86 } },
];

/** The short opening is too quick for four sounds (they would rattle): only these friends are heard. */
const HEARD_IN_SHORT: readonly CharacterId[] = ['rocky', 'mazu'];

/** How long the mound runs from the bush to the front; the friend rises as it arrives. */
const MOUND_MS = 280;

/** The beat sheet, in ms from the start. Pure: the director plays exactly this. */
export function openingBeats(mode: 'full' | 'short'): OpeningBeat[] {
  if (mode === 'short') {
    return [
      { at: 80, act: 'curtains', ms: 650 },
      { at: 300, act: 'rise', who: 'giganto', sound: { name: 'bum', gain: 0.4 } },
      ...FRIENDS.map(({ who, sound }, i): OpeningBeat => ({ at: 500 + i * 190, act: 'rise', who, ...(HEARD_IN_SHORT.includes(who) ? { sound } : {}) })),
      { at: 1150, act: 'sign', ms: 560 },
      { at: 1600, act: 'sprout', ms: 420 },
      { at: 2100, act: 'end' },
    ];
  }
  return [
    { at: 150, act: 'curtains', ms: 1000, sound: { name: 'curtains' } },
    { at: 1150, act: 'shadow' },
    { at: 1350, act: 'footstep', x: 0.16, sound: { name: 'bum' } },
    { at: 1850, act: 'footstep', x: 0.3, sound: { name: 'bum' } },
    { at: 2250, act: 'peek' },
    // Giganto steps in front: the third footstep.
    { at: 3950, act: 'rise', who: 'giganto', sound: { name: 'bum' } },
    ...FRIENDS.flatMap(({ who, at, sound }): OpeningBeat[] => [
      { at, act: 'bush', who, sound },
      { at: at + 330, act: 'show', who },
      { at: at + 620, act: 'duck', who },
      { at: at + 720, act: 'mound', who },
      { at: at + 720 + MOUND_MS, act: 'rise', who },
    ]),
    { at: 6200, act: 'sign', ms: 800, sound: { name: 'sign' } },
    { at: 6900, act: 'sprout', ms: 520 },
    { at: 7500, act: 'end' },
  ];
}

const KEYS = { peek: 'intro-peek', popups: 'intro-popups', dust: 'intro-dust', shafts: 'intro-shafts', shadow: 'intro-shadow', mound: 'intro-mound', contact: 'intro-contact' } as const;

/** Queue the opening's Phaser textures in the boot preload (full mode only). */
export function preloadOpening(scene: Phaser.Scene, mode: OpeningMode | null): void {
  if (mode !== 'full') return;
  const atlas = (key: string, json: string): void => {
    scene.load.multiatlas(key, assetUrl(json), assetUrl(json.slice(0, json.lastIndexOf('/') + 1)));
  };
  atlas(KEYS.peek, ASSETS.intro.gigantoPeek.atlas);
  atlas(KEYS.popups, ASSETS.intro.popups.atlas);
  atlas(KEYS.dust, ASSETS.intro.dust.atlas);
  scene.load.image(KEYS.shafts, assetUrl(ASSETS.intro.lightShafts.image));
}

/** A soft oval shadow, twice as wide as tall. */
function shadowTexture(rgb: string, width: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = width / 2;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const r = width / 2;
  const grad = g.createRadialGradient(r, r, r * 0.04, r, r, r * 0.98);
  grad.addColorStop(0, `rgba(${rgb},0.9)`);
  grad.addColorStop(0.6, `rgba(${rgb},0.45)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.scale(1, 0.5);
  g.fillRect(0, 0, width, width);
  return c;
}

/** Where the hump touches the ground, as a share of its texture's height. */
const MOUND_BASE = 0.84;

/**
 * The hump a friend pushes up while running underground: the clearing's own
 * sand, lit from the top left like the painted dust beside it. Drawn with a
 * fixed seed, so it is the same every time.
 */
function moundTexture(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 200;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const base = c.height * MOUND_BASE;
  let seed = 11;
  const rnd = (a: number, b: number): number => {
    seed = (seed * 16807) % 2147483647;
    return a + (b - a) * (seed / 2147483647);
  };
  const oval = (x: number, y: number, rx: number, ry: number, turn: number, fill: string): void => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    g.fill();
  };
  // Contact shadow, a little to the right of the hump.
  g.save();
  g.translate(204, base);
  g.scale(1, 0.17);
  const sh = g.createRadialGradient(0, 0, 80, 0, 0, 178);
  sh.addColorStop(0, 'rgba(120,72,24,0.65)');
  sh.addColorStop(1, 'rgba(120,72,24,0)');
  g.fillStyle = sh;
  g.fillRect(-190, -190, 380, 380);
  g.restore();
  // The hump's height at x: a round back that runs out softly into the ground.
  const top = (x: number): number => {
    const u = Math.min(1, Math.abs(x - 190) / 160);
    const round = Math.sqrt(1 - u * u);
    return base - round * (1 - 0.35 * u ** 3) * (124 + 4 * Math.sin(x / 17) + 2.5 * Math.sin(x / 7 + 1));
  };
  g.save();
  g.beginPath();
  g.moveTo(30, base);
  for (let x = 30; x <= 350; x += 2) g.lineTo(x, top(x));
  g.quadraticCurveTo(190, base + 34, 30, base);
  g.clip();
  const body = g.createRadialGradient(130, 62, 8, 165, 100, 205);
  body.addColorStop(0, '#fff3d0');
  body.addColorStop(0.35, '#fbdca0');
  body.addColorStop(0.68, '#e3ad66');
  body.addColorStop(1, '#ad7136');
  g.fillStyle = body;
  g.fillRect(0, 0, c.width, c.height);
  // Loose sand: short soft dabs, light where the sun falls, darker towards the shaded side.
  for (let n = 0; n < 420; n++) {
    const x = rnd(34, 346);
    const y = rnd(top(x), base + 16);
    const light = rnd(0, 1) < 1.1 - x / 400 - y / 330;
    oval(x, y, rnd(5, 17), rnd(2.5, 7), ((x - 190) / 160) * 0.8 + rnd(-0.4, 0.4), light ? `rgba(255,246,218,${rnd(0.1, 0.34)})` : `rgba(168,104,42,${rnd(0.05, 0.17)})`);
  }
  g.restore();
  // Crumbs of sand spill over the foot, so it has no cut edge.
  for (let n = 0; n < 34; n++) {
    const x = rnd(26, 356);
    const u = (x - 190) / 165;
    const y = base + 17 * Math.sqrt(Math.max(0, 1 - u * u)) + rnd(-3, 4);
    const r = rnd(3, 8);
    oval(x + 1, y + r * 0.5, r * 1.3, r * 0.6, 0, 'rgba(120,72,24,0.3)');
    oval(x, y, r * 1.3, r * 0.8, 0, x < 210 ? '#f3cd8c' : '#dba560');
    oval(x - r * 0.3, y - r * 0.25, r * 0.7, r * 0.4, 0, 'rgba(255,244,212,0.7)');
  }
  // Pebbles like those in the painted dust.
  for (const [x, y, r] of [[128, 62, 6], [226, 47, 7], [276, 92, 5], [88, 120, 5], [186, 92, 4], [300, base + 6, 7], [72, base + 8, 6]] as const) {
    oval(x + 1, y + r * 0.6, r * 1.3, r * 0.7, 0.1, 'rgba(96,54,16,0.35)');
    oval(x, y, r * 1.25, r * 0.85, 0.5, '#8d5d2c');
    oval(x - r * 0.2, y - r * 0.18, r * 0.9, r * 0.55, 0.5, '#bd8648');
  }
  return c;
}

export class OpeningDirector {
  private host: OpeningHost;
  private mode: OpeningMode;
  private timers: Phaser.Time.TimerEvent[] = [];
  private objects: Phaser.GameObjects.GameObject[] = [];
  private finished = false;
  private risen = new Set<CharacterId>();
  /** Each friend's bush, while it stands in the clearing. */
  private bushes = new Map<CharacterId, { sprite: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Image; x: number; y: number; size: number }>();

  constructor(host: OpeningHost, mode: OpeningMode) {
    this.host = host;
    this.mode = mode;
  }

  private get scene(): Phaser.Scene {
    return this.host.scene;
  }

  private at(ms: number, fn: () => void): void {
    this.timers.push(this.scene.time.delayedCall(ms, () => !this.finished && fn()));
  }

  private keep<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.objects.push(o);
    return o;
  }

  start(): void {
    if (this.mode === 'fade') {
      this.host.step('curtains', 500);
      this.host.step('sign', 0);
      this.host.step('sprout', 0);
      this.at(560, () => this.finish());
      return;
    }
    // Friends wait below the screen edge, behind the foreground plants.
    for (const a of this.host.cast()) a.sprite.setY(a.sprite.y + a.sprite.displayHeight * 1.05);
    if (this.mode === 'full') {
      this.shafts();
      // Drawn now, behind the closed curtains, so no frame is dropped later.
      this.texture(KEYS.contact, () => shadowTexture('104,60,16', 128));
      this.texture(KEYS.mound, moundTexture);
    }
    for (const b of openingBeats(this.mode)) this.at(b.at, () => this.play(b));
  }

  private play(b: OpeningBeat): void {
    if (b.sound) this.host.sfx(b.sound.name, b.sound.gain, b.sound.rate);
    const actor = this.host.cast().find((a) => a.id === b.who);
    switch (b.act) {
      case 'curtains':
      case 'sign':
      case 'sprout':
        return this.host.step(b.act, b.ms ?? 0);
      case 'shadow':
        return this.giantShadow();
      case 'footstep':
        return this.footstep(b.x ?? 0, false);
      case 'peek':
        return this.gigantoPeek();
      case 'end':
        return this.finish();
    }
    if (actor) this[b.act](actor);
    if (b.who === 'giganto' && this.mode === 'full') this.footstep(0.12, true);
  }

  private footstep(x: number, close: boolean): void {
    const vw = this.host.vw();
    const vh = this.host.vh();
    this.scene.cameras.main.shake(close ? 220 : 200, close ? 0.006 : 0.0045);
    this.dust(vw * x, vh * (close ? 0.99 : 0.97), Math.min(vw, vh) * (close ? 0.36 : 0.32));
  }

  /** Where a cast member rests: its slot, with the faded waist cut below the screen. */
  private restOf(actor: CharacterActor): { y: number; scale: number; slot: Rect } | null {
    const slot = this.host.castSlots()[this.host.cast().indexOf(actor)];
    if (!slot) return null;
    return { y: this.host.vh() + baseHidden(actor.id, slot.h), scale: slot.h / actor.frameHeight, slot };
  }

  /**
   * A friend rises from behind the foreground plants into its welcome place.
   * The friends are busts cut flat at the waist, so the bounce is a stretch
   * around the base (pinned below the screen edge), never a lift that would
   * show the cut. No wave here: loading every friend's wave atlas would push
   * GPU memory past the budget; idle frames are already in.
   */
  private rise(actor: CharacterActor): void {
    const heavy = actor.id === 'giganto';
    const rest = this.restOf(actor);
    if (!rest || this.risen.has(actor.id)) return;
    this.risen.add(actor.id);
    this.scene.tweens.killTweensOf(actor.sprite);
    const p = popUp(this.scene, actor.sprite, {
      restY: rest.y,
      scale: rest.scale,
      ...(heavy ? { zeta: 0.58, freq: 1.7, amount: 0.42 } : { zeta: 0.5, freq: 2.1, amount: 0.5 }),
    });
    this.at(p.arrival * 0.7, () => {
      const head = { x: rest.slot.x + rest.slot.w * 0.5, y: rest.slot.y + rest.slot.h * 0.2 };
      this.host.sparkle(head.x, head.y, heavy ? 10 : 7);
    });
  }

  private shafts(): void {
    if (!this.scene.textures.exists(KEYS.shafts)) return;
    const vw = this.host.vw();
    const img = this.keep(this.scene.add.image(0, 0, KEYS.shafts).setOrigin(0, 0).setDepth(this.host.depth.shafts));
    img.setScale((vw * 0.95) / img.width).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({ targets: img, alpha: 0.24, duration: 1400, delay: 500, ease: 'Sine.easeOut' });
    this.scene.tweens.add({ targets: img, alpha: 0.14, duration: 2400, delay: 2000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private texture(key: string, draw: () => HTMLCanvasElement): void {
    if (!this.scene.textures.exists(key)) this.scene.textures.addCanvas(key, draw());
  }

  private giantShadow(): void {
    this.texture(KEYS.shadow, () => shadowTexture('20,40,10', 512));
    const vw = this.host.vw();
    const vh = this.host.vh();
    const img = this.keep(this.scene.add.image(-vw * 0.5, vh * 0.62, KEYS.shadow).setDepth(this.host.depth.shadow).setAlpha(0));
    img.setDisplaySize(vw * 0.9, vh * 0.34);
    this.scene.tweens.add({ targets: img, x: vw * 1.45, duration: 1700, ease: 'Sine.easeInOut' });
    this.scene.tweens.add({ targets: img, alpha: 0.3, duration: 850, yoyo: true, ease: 'Sine.easeInOut' });
  }

  private dust(x: number, y: number, w: number, depth = this.host.depth.dust): void {
    if (!this.scene.textures.exists(KEYS.dust)) return;
    const frames = ASSETS.intro.dust.frames;
    const s = this.keep(this.scene.add.sprite(x, y, KEYS.dust, frames[0]).setOrigin(0.5, 0.85).setDepth(depth));
    s.setScale(w / s.width).setAlpha(0.95);
    frames.forEach((f, i) => this.at(i * 110, () => s.active && s.setFrame(f)));
    this.scene.tweens.add({ targets: s, alpha: 0, y: y - w * 0.08, duration: 520, delay: 200, ease: 'Sine.easeIn', onComplete: () => s.destroy() });
  }

  /**
   * Giganto leans in over the bottom-left plants (where he will stand up a
   * moment later): in, sniff, look, grin, blink, and back down. The cell is
   * cut straight on its left and bottom; those edges fade out (tools/art/v3.py)
   * and stay beyond the screen edges the whole time, sniffing bob included
   * (peekRest), so he seems to lean in from the jungle, not from a picture.
   */
  private gigantoPeek(): void {
    if (!this.scene.textures.exists(KEYS.peek)) return;
    const vh = this.host.vh();
    const peek = ASSETS.intro.gigantoPeek;
    const frames = peek.frames;
    const size = Math.min(vh * 0.46, 380);
    const lift = size * 0.02;
    const rest = peekRest(vh, size, peek.cut ?? { left: 0, bottom: 1, band: 0 }, lift);
    const s = this.keep(this.scene.add.sprite(0, rest.y, KEYS.peek, frames[0]).setOrigin(0, 1).setDepth(this.host.depth.peek));
    s.setScale(size / peek.frameSize).setX(rest.x - size * 0.6);
    this.scene.tweens.add({ targets: s, x: rest.x, duration: 420, ease: 'Sine.easeOut' });
    const beats: Array<[number, number]> = [[0, 0], [260, 1], [560, 2], [900, 3], [1180, 4], [1480, 5], [1600, 4]];
    for (const [t, f] of beats) this.at(t, () => s.active && s.setFrame(frames[f] as string));
    this.at(560, () => this.scene.tweens.add({ targets: s, y: rest.y - lift, duration: 140, yoyo: true, repeat: 1 }));
    this.at(1850, () => this.scene.tweens.add({ targets: s, y: vh + size * 1.05, duration: 380, ease: 'Sine.easeIn', onComplete: () => s.destroy() }));
  }

  /** Things in the clearing stand in front of what is further up the ground. */
  private groundDepth(y: number): number {
    return this.host.depth.popup + (0.9 * y) / this.host.vh();
  }

  /** A bush pushes up out of the ground in the clearing with a friend in it. */
  private bush(actor: CharacterActor): void {
    // Without its painting the friend simply rises in front, now, with the sound.
    if (!this.scene.textures.exists(KEYS.popups)) return this.rise(actor);
    const spot = popupSpots(this.host.vw(), this.host.vh(), FRIENDS.length)[FRIENDS.findIndex((f) => f.who === actor.id)];
    if (!spot) return;
    const { y, size } = spot;
    const scale = size / ASSETS.intro.popups.cellSize;
    const sprite = this.keep(this.scene.add.sprite(spot.x, y, KEYS.popups, `${actor.id}-0`).setDepth(this.groundDepth(y)));
    // It stands on the ground by the foot of the painted bush, which each cell has at its own height.
    const f0 = sprite.frame;
    sprite.setOrigin(0.5, (f0.y + f0.height) / f0.realHeight);
    const x = spot.x + ((f0.x + f0.width / 2) / f0.realWidth - 0.5) * size;
    const shadow = this.keep(this.scene.add.image(x + size * 0.03, y - size * 0.03, KEYS.contact).setDepth(this.host.depth.popup - 0.5));
    shadow.setDisplaySize(((f0.width * 1.2) / f0.realWidth) * size, size * 0.2).setAlpha(0);
    sprite.setScale(scale * 0.7, scale * 0.15).setAlpha(0);
    this.scene.tweens.add({ targets: sprite, scaleX: scale, scaleY: scale, duration: 260, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: sprite, alpha: 1, duration: 70 });
    this.scene.tweens.add({ targets: shadow, alpha: 0.85, duration: 200 });
    this.bushes.set(actor.id, { sprite, shadow, x, y, size });
    [1, 2, 3].forEach((f, i) => this.at(110 * (i + 1), () => sprite.active && sprite.setFrame(`${actor.id}-${f}`)));
  }

  private show(actor: CharacterActor): void {
    const b = this.bushes.get(actor.id);
    if (!b) return;
    this.host.sparkle(b.x, b.y - b.size * 0.55, 6);
    this.scene.tweens.add({ targets: b.sprite, scaleY: b.sprite.scaleY * 1.05, scaleX: b.sprite.scaleX * 0.97, duration: 140, yoyo: true });
  }

  /** Down through the bush and into the ground: the bush folds after the friend. */
  private duck(actor: CharacterActor): void {
    const b = this.bushes.get(actor.id);
    if (!b) return;
    const s = b.sprite;
    [2, 1, 0].forEach((f, i) => this.at(i * 32, () => s.active && s.setFrame(`${actor.id}-${f}`)));
    this.scene.tweens.add({ targets: s, scaleY: s.scaleY * 0.12, scaleX: s.scaleX * 0.8, delay: 70, duration: 110, ease: 'Quad.easeIn', onComplete: () => s.destroy() });
    this.scene.tweens.add({ targets: b.shadow, alpha: 0, delay: 70, duration: 160, onComplete: () => b.shadow.destroy() });
  }

  /**
   * The friend runs under the sand to the front: a hump travels from the bush
   * to its place, three puffs stay behind it, and the leaves there shiver.
   */
  private mound(actor: CharacterActor): void {
    const b = this.bushes.get(actor.id);
    const slot = this.restOf(actor)?.slot;
    if (!b || !slot) return;
    // It dives under the leaves at the front edge of the clearing.
    const to = { x: slot.x + slot.w * 0.5, y: this.host.vh() * 0.86 };
    const w = b.size * 0.62;
    const m = this.keep(this.scene.add.image(b.x, b.y, KEYS.mound).setOrigin(0.5, MOUND_BASE).setDepth(this.groundDepth(b.y)));
    const s = w / m.width;
    m.setScale(s * 0.7, 0);
    // It swells at the bush, runs across and then towards us, growing as it comes closer.
    this.scene.tweens.add({
      targets: m,
      x: { value: to.x, ease: 'Sine.easeInOut' },
      y: { value: to.y, ease: 'Sine.easeIn' },
      scaleX: s * 1.25,
      duration: MOUND_MS,
      onUpdate: () => m.setDepth(this.groundDepth(m.y)),
      onComplete: () => m.destroy(),
    });
    this.scene.tweens.add({ targets: m, scaleY: s * 1.15, duration: 90, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: m, scaleY: s * 0.3, alpha: 0, delay: MOUND_MS - 80, duration: 70, ease: 'Quad.easeIn' });
    // Each puff: when (share of the run) and how wide; the first one hides the bush folding away.
    for (const [k, size] of [[0, 1.4], [0.5, 0.9], [0.9, 1.1]] as const) {
      this.at(k * MOUND_MS, () => this.dust(m.x, m.y, w * size, this.groundDepth(m.y)));
    }
    this.at(MOUND_MS * 0.7, () => this.shiver(to.x, slot.w * 0.8));
  }

  /** The front leaves within `reach` of `x` tremble once and come to rest where they were. */
  private shiver(x: number, reach: number): void {
    for (const p of this.host.plants()) {
      if (Math.abs(p.x - x) > reach) continue;
      const rest = (p.getData('restAngle') as number | undefined) ?? 0;
      const k = { t: 0 };
      this.scene.tweens.add({
        targets: k,
        t: 1,
        duration: 480,
        onUpdate: () => p.active && p.setData('baseAngle', this.finished ? rest : rest + 6 * Math.sin(k.t * Math.PI * 5) * (1 - k.t) ** 2),
      });
    }
  }

  /** Jump to the end state immediately (tap, key or resize). */
  skip(): void {
    if (this.finished) return;
    for (const a of this.host.cast()) {
      this.scene.tweens.killTweensOf(a.sprite);
      const rest = this.restOf(a);
      if (rest) a.sprite.setY(rest.y).setScale(rest.scale);
    }
    this.host.step('curtains', 0);
    this.host.step('sign', 0);
    this.host.step('sprout', 0);
    this.finish();
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    for (const t of this.timers) t.remove();
    this.timers = [];
    this.host.step('finish', 0);
    // Fade out what remains of the opening, then release its textures.
    const live = this.objects.filter((o) => o.active) as Phaser.GameObjects.Image[];
    for (const o of live) this.scene.tweens.killTweensOf(o);
    if (live.length) {
      this.scene.tweens.add({ targets: live, alpha: 0, duration: 400, onComplete: () => this.cleanup() });
    } else this.cleanup();
    this.host.done();
  }

  private cleanup(): void {
    for (const o of this.objects) o.destroy();
    this.objects = [];
    for (const key of Object.values(KEYS)) if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
  }
}
