/**
 * A friend's reactive animation (DEVELOPMENT_PLAN.md §5.5) on the V3 atlases,
 * with the timing charts of docs/TRAILER_POLISH.md §2.1 C1 (actorTiming.ts).
 *
 * Priority: celebration > encouragement/talk > drawing reaction > idle.
 * Drawing reactions at most every 6 s, encouragement at most every 4 s.
 * Reactions respond to effort and events only, never to route correctness.
 *
 * Two tiers share one logical frame: `corner` (play, welcome cast) and
 * `stage` (the large quest-intro pose; key poses only). Both play from the
 * same charts: every frame has its own duration, the idle is a steady plate
 * kept alive by a breath, a slow lean, randomised blinks and rarer glances.
 * A reaction whose atlas is not loaded yet is loaded first, then played if it
 * is still wanted.
 *
 * Painted breakdowns (§2.1 C2; piloted on Miłka, then all five; manifest `extraFrames`): a
 * friend whose loaded atlases hold every frame of a C2 chart plays it (wave
 * and celebration with breakdowns, the half-open mouth between the plate and
 * an open-mouth pose); everyone else plays the C1 charts. `awe(holdMs)` is
 * the gift-reveal pose (A6), with the content smile as the fallback.
 *
 * Blink as a layer: a friend whose manifest entry lists eye patches
 * (`blink`: half, closed, half, packed on the full frame canvas in the idle
 * and stage atlases) blinks with a small image drawn over the plate, so the
 * body never shimmers. Without patches (today, every friend) she swaps to the
 * full painted idle-03/04/05 frames on the same chart.
 *
 * Contract with the scene (scene.ts owns position, size, alpha and depth):
 * - The actor never writes x, y or alpha.
 * - It writes scale only as `baseScale` (sprite data) × its own multiplier
 *   (breath, anticipation squash, settle stretch), and only while no scene
 *   tween runs on the sprite: the scene's hops, pop-ups and squashes win, and
 *   the breath blends back in over 400 ms after they end.
 * - It writes rotation (the lean, under 0.4°) about the sprite's own origin,
 *   limited so the base never lifts into view.
 * The eye patch follows the sprite every frame (position, scale, rotation,
 * origin, flip, alpha, tint, visibility; depth + 0.01).
 *
 * Puppet (puppet.ts; Dudek, the others behind a dev switch): the plate is a mesh that breathes,
 * watches and blinks by itself; the sprite stays the scene's handle (place,
 * size, tweens) and is not drawn meanwhile. Every painted reaction starts from
 * the puppet's rest pose, where the mesh is the painted plate. The turn to the
 * board is the puppet's own bend, not the painted one.
 *
 * Reduced motion: no breath, lean or squash; the blink stays as a plain
 * open/closed swap; each reaction shows one static pose.
 */
import type Phaser from 'phaser';
import type { CharacterId, Point } from '../domain/types';
import { ASSETS, type Reaction } from './assets';
import {
  ANTICIPATION,
  anticipation,
  approach,
  armsDown,
  ARMS_UP,
  AWE_1,
  AWE_2,
  aweChart,
  blinkSteps,
  breath,
  celebrationChart,
  chartDuration,
  dip,
  DRAWING,
  ease,
  GLANCE,
  glanceSteps,
  GREET,
  greetChart,
  JOY_FRAME,
  JOY_HOLD,
  LEAD_IN,
  lean,
  leanLimits,
  nextBlinkDelay,
  nextGlanceDelay,
  joyHold,
  joyOut,
  lookChart,
  PLATE,
  recheerChart,
  settle,
  stepAt,
  stompChart,
  stepStart,
  talkSteps,
  TEMPER_DEFAULT,
  temperCheer,
  temperOf,
  waveChart,
  type Temperament,
  type Eyes,
  type Step,
} from './actorTiming';
import { BLINK_GAP, oneBlink, oneBlinkFirst, press, PUPPET_BLINK, PUPPETS, Puppet, type Beat, type Moves, type Rig, type Watch } from './puppet';
import { ARM_TEMPERS, GREETINGS, NAPES, STILL_GREETING, type Still } from './greetings';
import { babble, LOUD_MS, loudestIn, REACTIONS, type Lips, type Reactions } from './reactions';
import { atlasKey, cornerGroupOf, hasAtlas, hasPaintedFrame, stageGroupOf, type CharacterTextures } from './characterTextures';

export type { Reaction };
export type Tier = 'corner' | 'stage';

/** What she is doing: a reaction, or the awe pose (actor.awe). */
type Pose = Reaction | 'awe';

const PRIORITY: Record<Pose, number> = { idle: 0, drawing: 1, talk: 2, encouragement: 2, awe: 2, celebration: 3 };
const COOLDOWN: Partial<Record<Reaction, number>> = { drawing: 6000, encouragement: 4000 };
/** Static expressions for reduced motion. */
const STATIC_FRAME: Record<Reaction, string> = {
  idle: 'idle-00',
  drawing: 'drawing-08',
  encouragement: 'encouragement-19',
  celebration: 'celebration-28',
  talk: 'talk-34',
};
const STAGE_STATIC: Partial<Record<Reaction, string>> = { idle: 'idle-00', encouragement: 'encouragement-19' };
/** The breath and lean pause for a reaction's first 300 ms. */
const AMBIENT_PAUSE = 300;
/** A dropped gesture is back on the plate within this (ms), from wherever it was. */
const DROP_MS = 200;

type Clip = 'idle' | 'blink' | 'glance' | 'act' | Pose;

interface Playing {
  clip: Clip;
  steps: Beat[];
  start: number;
  /** Index of the step on screen (-1 before the first frame is shown). */
  index: number;
  /** Called when the chart is over (not when interrupted). */
  then: () => void;
}

/** One dip of the body, from a standstill to a standstill; let go at `left`, it eases out within DROP_MS. */
function bobAt({ at, ms, depth, left }: { at: number; ms: number; depth: number; left: number }, now: number): number {
  const u = Math.min(now, left) - at;
  if (u <= 0 || u >= ms) return 0;
  return -depth * Math.sin((Math.PI * u) / ms) ** 2 * (1 - ease((now - Math.min(now, left)) / DROP_MS));
}

export class CharacterActor {
  readonly id: CharacterId;
  readonly sprite: Phaser.GameObjects.Sprite;
  private scene: Phaser.Scene;
  private textures: CharacterTextures;
  private reduced: boolean;
  private tier: Tier;
  private current: Pose = 'idle';
  private destroyed = false;
  private last: Partial<Record<Reaction, number>> = {};
  private talkUntil = 0;
  /** On the bending picture: how far open the mouth is now (null: nothing is being said), since when, and how strongly she speaks. */
  private lips: Lips | null = null;
  /** When he says the loudest word of it (ms after `talkAt`), once the voice is heard. */
  private weightAt: number | null = null;
  private talkAt = 0;
  private loud = 0;
  private sleeping = false;
  private playing: Playing | null = null;
  /** Reduced motion: the static pose holds until then, then idle. */
  private staticUntil = 0;
  /** The happy pose after a celebration holds until then. */
  private joyUntil = 0;
  /** The cheer is over, she is glad (reactions.ts `joy`). */
  private glad = false;
  private nextBlinkAt = 0;
  private nextGlanceAt = 0;
  private eyes: Eyes | null = null;
  private patch: Phaser.GameObjects.Image | null = null;
  /** Ambient (breath) and lean weights 0..1, and the clocks of the accents. */
  private wBreath = 0;
  private wLean = 0;
  private lastTick = 0;
  private reactionAt = -Infinity;
  private squashAt = -Infinity;
  private squashHold = 0;
  private squashDepth: number | undefined;
  /** The squash is the puppet's press on the way to its plate (puppet.ts), not a painted one. */
  private pressing = false;
  /** Puppet only: until when the lids were last on the eyes, whatever put them there. */
  private lidsAt = -Infinity;
  /** How this friend moves through her frames (actorTiming TEMPERS). */
  private readonly temper: Temperament;
  /**
   * Called when the arms land up in a cheer ('land') and on each later pump
   * ('pump'), with the temperament (the scene adds the sparkles).
   */
  onAccent: ((kind: 'land' | 'pump' | 'stomp', temper: Temperament) => void) | null = null;
  /** He breathes out over what grows in front of him (Beat.puff). */
  onPuff: ((share: number) => void) | null = null;
  /** How high the leaves beside her reach (share of her height); absent: none. */
  leaves: (() => number) | null = null;
  private stretchAt = -Infinity;
  private stretchAmount = 0;
  private dipAt = -Infinity;
  /** The dip of a gesture's beat (Beat.bob): since when, how long, how deep; let go early at `left`. */
  private bob = { at: -Infinity, ms: 1, depth: 0, left: Infinity };
  /** Scale the actor wrote last (to tell whether someone else changed it since). */
  private wroteScale: { x: number; y: number } | null = null;
  private wroteRotation = 0;
  private phase = Math.random() * 10000;
  /** Where her resting frames are: in the maze the sheet with both arms, or Giganto's with his jaw. */
  private readonly sheet: 'idle' | 'more';
  /** The plate as a living mesh (puppet.ts), for the friends who have one. */
  private readonly puppet: Puppet | null;
  /** What she does on it beside a greeting: speak, cheer, be glad, look up (reactions.ts); null: on the welcome and the stage, or without WebGL. */
  private readonly figure: Reactions | null;
  private readonly onPostUpdate = (): void => this.tick();

  /** `sheet`: the welcome's friends say 'idle'; the maze's sheet may still be loaded when they come, and they would keep it. */
  constructor(scene: Phaser.Scene, id: CharacterId, reduced: boolean, textures: CharacterTextures, tier: Tier = 'corner', sheet: 'idle' | 'more' = 'more') {
    this.scene = scene;
    this.id = id;
    this.reduced = reduced;
    this.textures = textures;
    this.tier = tier;
    this.temper = temperOf(id);
    this.sheet = textures.has(id, sheet) ? sheet : 'idle';
    this.sprite = scene.add.sprite(0, 0, this.keyFor(PLATE), PLATE);
    this.sprite.setOrigin(ASSETS.characters[id].pivot.x, 1);
    // A mesh needs WebGL; without it she stands on her painted plate and blinks.
    this.puppet = PUPPETS.has(id) && textures.has(id, this.sheet) && 'gl' in scene.renderer ? new Puppet(scene, id, this.sprite, atlasKey(id, this.sheet), ARM_TEMPERS[id], NAPES[id]) : null;
    this.figure = this.puppet?.cheers ? REACTIONS[id] : null;
    this.puppet?.show(null);
    const now = scene.time.now;
    this.lastTick = now;
    this.nextBlinkAt = now + 600 + Math.random() * 2500;
    this.nextGlanceAt = now + this.glanceDelay();
    if (tier === 'stage') this.fetchStageExtra();
    scene.events.on('postupdate', this.onPostUpdate);
    scene.events.once('shutdown', () => this.destroy());
  }

  get frameWidth(): number {
    const c = ASSETS.characters[this.id];
    return this.tier === 'stage' ? c.stage.frameWidth : c.frameWidth;
  }

  get frameHeight(): number {
    const c = ASSETS.characters[this.id];
    return this.tier === 'stage' ? c.stage.frameHeight : c.frameHeight;
  }

  get currentTier(): Tier {
    return this.tier;
  }

  get isSleeping(): boolean {
    return this.sleeping;
  }

  /** Switch resolution tier (e.g. the quest-intro pose shrinking into the corner). */
  setTier(tier: Tier): void {
    if (tier === this.tier) return;
    this.tier = tier;
    this.playing = null;
    this.current = 'idle';
    this.eyes = null;
    this.joyUntil = 0;
    this.show(PLATE);
    // Out of sight here: a greeting cut short does not come along with its hand up and its mouth open.
    this.puppet?.motor.hold(null, 0);
    this.patch?.destroy();
    this.patch = null;
    if (tier === 'stage') this.fetchStageExtra();
  }

  setReduced(reduced: boolean): void {
    this.reduced = reduced;
    if (reduced) {
      this.playing = null;
      this.eyes = null;
      this.showStill(this.current);
      this.staticUntil = this.current === 'idle' ? 0 : this.scene.time.now + 1400;
      this.nextBlinkAt = this.scene.time.now + nextBlinkDelay(Math.random, true);
    }
  }

  /** Request a reaction; respects priority and cooldowns. Returns true if it plays (or will, once loaded). */
  react(kind: Reaction, force = false): boolean {
    if (this.destroyed) return false;
    this.sleeping = false;
    const now = this.scene.time.now;
    if (kind === 'idle') {
      this.toIdle();
      return true;
    }
    // A repeated celebration continues the one already playing (and cheers again from the held pose).
    if (kind === 'celebration' && this.current === 'celebration') {
      this.recheer();
      return true;
    }
    // A puppet answers the first stroke once: it blinks and bends toward the line, no painted turn before.
    if (kind === 'drawing' && this.puppet) {
      if (this.puppet.attend(now) && !this.playing && this.rested(now)) this.nextBlinkAt = now;
      return true;
    }
    if (!force) {
      if (this.current !== 'idle' && PRIORITY[this.current] > PRIORITY[kind]) return false;
      const cd = COOLDOWN[kind];
      if (cd !== undefined && now - (this.last[kind] ?? -Infinity) < cd) return false;
    }
    if (this.tier === 'stage' && kind !== 'encouragement') return false;
    this.last[kind] = now;
    const group = this.tier === 'stage' ? 'stage' : this.livesThrough(kind) ? this.sheet : cornerGroupOf(this.chart(kind, this.current === 'idle')[0]?.frame ?? PLATE);
    if (!this.textures.has(this.id, group)) {
      void this.textures.ensure([[this.id, group]]).then(() => {
        if (!this.destroyed && this.textures.has(this.id, group)) this.start(kind);
      });
      return true;
    }
    this.start(kind);
    return true;
  }

  /**
   * Celebrate, then hold the happy pose until `holdMs` from now (at least the
   * usual 2.2 s hold after the cheer). Calling it again during the
   * celebration extends the hold and cheers once more from the held pose.
   */
  cheer(holdMs: number): void {
    if (this.destroyed) return;
    const until = this.scene.time.now + holdMs;
    this.joyUntil = Math.max(this.joyUntil, until);
    this.react('celebration', true);
    this.joyUntil = Math.max(this.joyUntil, until);
  }

  /** Keep the held happy pose (after a celebration) until `until` (scene time, ms). */
  holdJoy(until: number): void {
    this.joyUntil = Math.max(this.joyUntil, until);
    if (this.reduced && this.current === 'celebration') this.staticUntil = Math.max(this.staticUntil, until);
  }

  /**
   * Awe: she receives the gift with the child (docs/TRAILER_POLISH.md §4b A6,
   * addendum §2). From the plate a blink turns her eyes up, from another pose
   * a soft dip; a cheer in progress first brings its arms down (C-c → C-d →
   * 30). Then `awe-1` (looking up, hands together), a delighted inhale to
   * `awe-2` and back, held with breath (and a smaller inhale every few
   * seconds) until `holdMs` from now, then a blink back onto the plate and
   * idle. A friend without awe frames holds the content smile
   * (`celebration-31`) instead. Any reaction may cut in (awe ranks with the
   * wave); a celebration always does. Reduced motion: the static awe (or
   * smile) pose for `holdMs`. Corner tier only.
   */
  awe(holdMs: number): void {
    if (this.destroyed || this.tier !== 'corner') return;
    const until = this.scene.time.now + holdMs;
    if (this.figure) {
      this.sleeping = false;
      this.current = 'awe';
      this.joyUntil = 0;
      if (this.reduced) {
        this.playing = null;
        this.showStill('awe');
        this.staticUntil = until;
        return;
      }
      this.play('awe', this.blinkedOnce(this.figure.awe(holdMs, this.raised)), () => this.toIdle());
      return;
    }
    // Her awe frames live in `more` (loaded on play): load first, then start with what is left.
    if (hasPaintedFrame(this.id, AWE_1) && !this.textures.has(this.id, 'more')) {
      void this.textures.ensure([[this.id, 'more']]).then(() => {
        const left = until - this.scene.time.now;
        if (!this.destroyed && this.textures.has(this.id, 'more') && left > 300) this.awe(left);
      });
      return;
    }
    const now = this.scene.time.now;
    const from = this.currentFrame();
    const fromPlate = this.current === 'idle' || this.sleeping || from === PLATE;
    this.sleeping = false;
    this.current = 'awe';
    this.joyUntil = 0;
    if (this.reduced) {
      this.playing = null;
      this.eyes = null;
      this.showStill('awe');
      this.staticUntil = until;
      return;
    }
    const has = (f: string): boolean => this.hasFrame(f);
    const lead = !fromPlate && ARMS_UP.has(from) ? armsDown(has) : [];
    const steps =
      (!(has(AWE_1) && has(AWE_2)) && lookChart(has, holdMs - chartDuration(lead), this.temper, fromPlate)) ||
      aweChart(has, holdMs - chartDuration(lead), Math.random, fromPlate);
    if (!steps.every((s) => has(s.frame))) {
      this.toIdle();
      return;
    }
    this.reactionAt = now;
    this.play('awe', [...lead, ...steps], () => this.toIdle());
  }

  /**
   * She speaks for about `ms` while the speech bubble is up (corner tier). `lips`: how far her mouth is open now,
   * read off the voice (null: it is not heard, not yet or no longer); without it she speaks in syllables.
   */
  talk(ms: number, lips?: Lips): void {
    if (this.tier !== 'corner') return;
    this.talkAt = this.scene.time.now;
    this.talkUntil = this.talkAt + ms;
    this.lips = lips ?? babble(ms);
    this.loud = 0;
    this.weightAt = null;
    this.react('talk', true);
  }

  /** Look aside now (if idle): blink, near look, held far look, back. */
  glance(): void {
    if (this.destroyed || this.reduced || this.current !== 'idle' || this.sleeping || this.playing) return;
    this.lookAside();
    this.nextGlanceAt = this.scene.time.now + this.glanceDelay();
  }

  /** Puppet only: what the child draws, asked once a frame. */
  watch(line: () => Watch | null): void {
    if (this.puppet && !this.reduced) this.puppet.watch(line(), this.scene.time.now);
  }

  /** Puppet only: the neck gives way for a moment (a fresh start). False: this friend answers with a reaction. */
  sympathise(): boolean {
    if (!this.puppet || this.reduced || this.sleeping) return false;
    if (this.current === 'idle') this.puppet.sympathise(this.scene.time.now);
    return true;
  }

  /** Where her head is on screen (a gesture looks from here), or null: no bending picture. */
  get head(): Point | null {
    return this.puppet?.head ?? null;
  }

  /** What she is made of, for the treasure board (ui/figureView.ts); null: a friend who still has her paintings there, or no bending picture. */
  get rig(): Rig | null {
    return this.figure && this.puppet ? this.puppet.rig : null;
  }

  /** How she moves (a gesture stays within it). */
  get moves(): Moves | null {
    return this.puppet?.motor.moves ?? null;
  }

  /** Something is going on with her: a reaction, sleep. (A blink, a look around or a gesture is not.) */
  get busy(): boolean {
    return this.current !== 'idle' || this.sleeping;
  }

  /** A gesture may start now: awake, on the bending picture, eyes open and not looking around. */
  get ready(): boolean {
    return !this.destroyed && !this.reduced && !this.busy && !this.playing && !!this.puppet?.active && !this.puppet.watching && !this.puppet.motor.glancing;
  }

  get acting(): boolean {
    return this.playing?.clip === 'act';
  }

  /** What plays moves the bending picture itself: a gesture, a greeting, a reaction. */
  private get live(): boolean {
    return this.acting || (!!this.playing && this.livesThrough(this.playing.clip));
  }

  /** This is played on the bending picture: nothing is cut, so there is no blink to hide it and no wait for the plate. */
  private livesThrough(clip: Clip): boolean {
    return clip === 'encouragement' ? !!this.puppet?.greets : !!this.figure && (clip === 'talk' || clip === 'celebration' || clip === 'awe');
  }

  /** Lids on their way finish it first, and soon after a blink the eyes stay open. */
  private blinkedOnce(beats: Beat[]): Beat[] {
    return oneBlinkFirst(beats, this.puppet?.lid ?? null, this.scene.time.now - this.lidsAt);
  }

  /** No looking around until then (scene time, ms): someone is making a gesture. */
  hush(until: number): void {
    this.nextGlanceAt = Math.max(this.nextGlanceAt, until);
  }

  /** Play a gesture (gestures.ts) from here. Anything else she does takes over from it; it is never resumed. */
  act(beats: Beat[]): boolean {
    if (!this.ready) return false;
    this.play('act', beats, () => {
      this.playing = null;
      this.show(PLATE);
      this.nextBlinkAt = Math.max(this.nextBlinkAt, this.scene.time.now + 1200);
    });
    return true;
  }

  /** The child touched the screen: the gesture is over, and she is on her plate within DROP_MS. */
  dropAct(): void {
    const { puppet, playing } = this;
    if (!puppet || playing?.clip !== 'act') return;
    const now = this.scene.time.now;
    const { motor, lid } = puppet;
    this.letGo(now);
    motor.toRest(Math.min(DROP_MS, motor.restMs()));
    motor.stay();
    this.playing = null;
    this.nextBlinkAt = Math.max(this.nextBlinkAt, now + 1200);
    // Lids on their way finish it.
    if (lid) this.play('blink', this.puppetBlink().slice(lid === 'idle-03' ? 1 : 2), () => this.toIdle());
  }

  /** A gesture's hold on the body ends (its pose stays where it is, for whatever comes next). */
  private letGo(now: number): void {
    const motor = this.puppet?.motor;
    if (motor) {
      motor.act = null;
      motor.arm?.take(null);
      motor.other?.take(null);
      motor.gape = 0;
    }
    this.bob.left = Math.min(this.bob.left, now);
  }

  /**
   * Anticipation squash (4 %, 80 ms) on demand, e.g. when the scene starts a
   * move of its own. Ignored while a scene tween runs on the sprite.
   */
  anticipate(holdMs = 80): void {
    if (this.reduced) return;
    this.squashAt = this.scene.time.now;
    this.squashHold = holdMs;
    this.squashDepth = undefined;
  }

  /** Doze off: eyes closed, held until woken. */
  sleep(): void {
    if (this.destroyed || this.tier !== 'corner') return;
    this.playing = null;
    this.current = 'idle';
    this.joyUntil = 0;
    this.sleeping = true;
    this.show(PLATE, 'idle-04');
  }

  /** Wake up with a little wave. */
  wake(): void {
    if (!this.sleeping) return;
    this.sleeping = false;
    this.eyes = null;
    this.react('encouragement', true);
  }

  /** Kept for the scene's loop; the actor runs on the scene's post-update. */
  update(_now?: number): void {}

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene.events.off('postupdate', this.onPostUpdate);
    this.patch?.destroy();
    this.patch = null;
    this.puppet?.destroy();
    this.sprite.destroy();
  }

  // ---------------------------------------------------------------------------
  // Charts

  /** The chart for a reaction, with this friend's painted breakdowns where she has them loaded. */
  private chart(kind: Reaction, fromPlate: boolean): Beat[] {
    const has = (f: string): boolean => this.hasFrame(f);
    const greeting = kind === 'encouragement' && this.puppet?.greets && GREETINGS[this.id];
    if (greeting) return this.blinkedOnce(greeting(!!this.puppet?.motor.arm?.raised, this.leaves?.()));
    if (this.figure && kind === 'celebration') return this.blinkedOnce(this.figure.cheer(this.raised));
    if (this.figure && kind === 'talk') return this.speaking();
    if (this.tier === 'stage') return kind === 'encouragement' ? this.waveOrGreet(has, 'stage', fromPlate) : [];
    switch (kind) {
      case 'encouragement':
        return this.waveOrGreet(has, 'corner', fromPlate);
      case 'celebration':
        return this.cheerChart(has);
      case 'drawing':
        return [...DRAWING];
      case 'talk':
        return talkSteps(Math.max(400, this.talkUntil - this.scene.time.now), Math.random);
      default:
        return [];
    }
  }

  /** Both her arms are up. */
  private get raised(): boolean {
    return !!this.puppet?.motor.arm?.raised && !!this.puppet.motor.other?.raised;
  }

  /** While she speaks she only blinks by the chart; the rest goes with the voice (`speak`). */
  private speaking(): Beat[] {
    const long = Math.max(300, this.talkUntil - this.scene.time.now);
    const beats: Beat[] = [];
    let at = 0;
    for (let next = 500 + Math.random() * 900; next + 400 < long; next += 1900 + Math.random() * 1600) {
      beats.push({ frame: PLATE, ms: next - at }, ...this.puppetBlink());
      at = chartDuration(beats);
    }
    return this.blinkedOnce([...beats, { frame: PLATE, ms: long - at }]);
  }

  /** Every frame of it: the mouth as the voice is, and the neck and head along with it. */
  private speak(now: number, dt: number): void {
    const motor = this.puppet?.motor;
    if (!motor || !this.figure || !this.lips) return;
    const since = now - this.talkAt;
    const heard = this.lips(since);
    const open = heard ?? 0;
    this.loud += (open - this.loud) * (1 - Math.exp(-dt / LOUD_MS));
    const { heavy, loudest } = this.figure;
    if (heavy && heard !== null) this.weightAt ??= since + loudestIn(this.lips, since, this.talkUntil - now);
    const weight = heavy && this.weightAt !== null ? heavy.further * ease(1 - Math.abs(since - this.weightAt) / heavy.ms) : 0;
    motor.gape = heavy ? Math.min(heavy.most, this.loud * (1 + weight) * loudest) : open * loudest;
    motor.act = this.figure.speak(since / 1000, this.loud);
  }

  /** The wave, or Giganto's one slow raised hand (greetChart) when he has its frames. */
  private waveOrGreet(has: (f: string) => boolean, tier: 'corner' | 'stage', fromPlate: boolean): Step[] {
    return (this.temper.greet && greetChart(has, tier, fromPlate)) || waveChart(has, tier, fromPlate, this.id);
  }

  /**
   * The cheer in this friend's temperament, with or without her painted
   * breakdowns. Miłka (the default temperament) plays the pilot chart as timed.
   */
  private cheerChart(has: (f: string) => boolean): Step[] {
    const stomp = this.temper.stomp ? stompChart(has) : null;
    if (stomp) return stomp;
    const steps = celebrationChart(has);
    return this.temper === TEMPER_DEFAULT && has('cel-a') ? steps : temperCheer(steps, this.temper);
  }

  private start(kind: Reaction): void {
    if (this.destroyed || !this.sprite.active) return;
    const now = this.scene.time.now;
    const fromIdle = this.current === 'idle';
    this.current = kind;
    this.sleeping = false;
    this.glad = false;
    if (kind !== 'celebration') this.joyUntil = 0;
    if (this.reduced) {
      this.playing = null;
      this.eyes = null;
      this.showStill(kind);
      const greet = kind === 'encouragement' && this.temper.greet;
      const hold = kind === 'celebration' ? Math.max(2600, this.joyUntil - now) : kind === 'talk' ? Math.max(800, this.talkUntil - now) : greet ? 600 : 1400;
      this.staticUntil = now + hold;
      return;
    }
    const steps = this.chart(kind, fromIdle);
    const live = this.livesThrough(kind);
    if (steps.length === 0 || !steps.every((s) => this.hasFrame(s.frame))) {
      this.toIdle();
      return;
    }
    // From the plate the eyes close on the way into the pose; from another
    // pose the anticipation squash alone hides the cut.
    const lead: Beat[] = fromIdle && kind !== 'talk' && !live ? [...LEAD_IN] : [];
    this.reactionAt = now;
    if (this.figure && live && kind !== 'encouragement') {
      // The chart has its own gathering.
      this.play(kind, steps, () => this.afterReaction(kind));
      return;
    }
    // A cheer winds up in the friend's temperament (a longer, deeper squash before the arms rise).
    const windup = kind === 'celebration' ? Math.max(80, this.temper.windup) : 80;
    if (kind !== 'talk') {
      // Giganto's greeting starts with a slow, shallow press instead of the quick 4 % squash.
      const greet = kind === 'encouragement' && this.temper.greet;
      this.squashAt = now;
      this.squashHold = Math.max(lead.length ? chartDuration(lead) : 80, windup, greet ? GREET.pressMs : 0);
      this.squashDepth = kind === 'celebration' ? this.temper.squash : greet ? GREET.press : undefined;
    }
    if (kind === 'celebration' && windup > chartDuration(lead)) {
      lead.push({ frame: lead.length ? 'idle-04' : this.currentFrame(), ms: windup - chartDuration(lead) - (lead.length ? 0 : 80) });
    }
    if (!lead.length && kind !== 'talk' && !live) steps.unshift({ frame: this.currentFrame(), ms: 80 });
    this.play(kind, [...lead, ...steps], () => this.afterReaction(kind));
  }

  private afterReaction(kind: Reaction): void {
    if (kind === 'talk' && this.figure) {
      // A voice that came late is heard to its end (a second at the most).
      const now = this.scene.time.now;
      if (now > this.talkUntil + 1000 || (this.lips?.(now - this.talkAt) ?? null) === null) this.toIdle();
      else this.play('talk', [{ frame: PLATE, ms: 60 }], () => this.afterReaction('talk'));
      return;
    }
    if (kind === 'talk' && this.scene.time.now < this.talkUntil - 120) {
      this.start('talk');
      return;
    }
    if (kind === 'celebration') {
      // The happy pose holds, then the eyes close back onto the plate.
      const hold = Math.max(JOY_HOLD, this.joyUntil - this.scene.time.now);
      this.joyUntil = this.scene.time.now + hold;
      if (this.figure) {
        this.glad = true;
        this.play('celebration', this.blinkedOnce(this.figure.joy(hold)), () => this.toIdle());
        return;
      }
      this.play('celebration', joyHold(hold, this.temper), () => this.backToPlate());
      return;
    }
    this.toIdle();
  }

  /** A repeated celebration: continue the cheer; from the held pose, cheer again. */
  private recheer(): void {
    const now = this.scene.time.now;
    if (this.reduced) {
      this.staticUntil = Math.max(this.staticUntil, now + 2600);
      return;
    }
    if (this.figure) {
      // Still cheering: it goes on. Glad already: the arms go up again from wherever they are.
      // Giganto stomps once; asked again he only stands there longer.
      if (this.glad && !this.temper.stomp) this.start('celebration');
      return;
    }
    if (this.temper.stomp) return;
    const p = this.playing;
    const holding = p?.clip === 'celebration' && p.steps.every((s) => s.frame === JOY_FRAME);
    if (p?.clip === 'celebration' && !holding) return; // still cheering: it continues
    const has = (f: string): boolean => this.hasFrame(f);
    const again = this.temper === TEMPER_DEFAULT && has('cel-a') ? recheerChart(has) : temperCheer(recheerChart(has), this.temper);
    if (!holding || !again.every((s) => this.hasFrame(s.frame))) {
      // Closing back onto the plate (or frames missing): a fresh cheer.
      this.current = 'idle';
      this.react('celebration', true);
      return;
    }
    this.reactionAt = now;
    this.squashAt = now;
    this.squashHold = 80;
    this.squashDepth = undefined;
    this.play('celebration', [{ frame: JOY_FRAME, ms: 80 }, ...again], () => this.afterReaction('celebration'));
  }

  private backToPlate(): void {
    this.play('idle', joyOut((f) => this.hasFrame(f)), () => this.toIdle());
  }

  private toIdle(): void {
    if (this.destroyed) return;
    this.current = 'idle';
    this.playing = null;
    this.staticUntil = 0;
    this.joyUntil = 0;
    if (this.reduced) this.puppet?.motor.hold(null, 0);
    this.show(PLATE);
    const now = this.scene.time.now;
    this.nextBlinkAt = Math.max(this.nextBlinkAt, now + 1200);
  }

  private playIdleClip(clip: 'blink' | 'glance', steps: Step[]): void {
    if (!steps.every((s) => this.hasFrame(s.frame))) return;
    if (steps.some((s) => s.dip)) this.dipAt = this.scene.time.now;
    this.play(clip, steps, () => {
      this.playing = null;
      this.show(PLATE);
    });
  }

  private play(clip: Clip, steps: Beat[], then: () => void): void {
    this.pressing = false;
    if (this.live) this.letGo(this.scene.time.now);
    if (this.puppet?.active && clip !== 'blink' && clip !== 'idle' && clip !== 'act') steps = this.fromRest(this.puppet, steps, clip);
    this.playing = { clip, steps, start: this.scene.time.now, index: -1, then };
    this.advance(this.scene.time.now);
  }

  /** Puppet only: long enough since the last blink for another one. */
  private rested(now: number): boolean {
    return now - this.lidsAt >= BLINK_GAP;
  }

  /**
   * The puppet eases back onto the plate under the chart's own lead-in; a short lead-in waits
   * for it first, so its blink covers the end of the way and the change to the painting. Talking
   * gives that time up, so the mouth stays with the voice; so does Giganto's look over the board,
   * so his stomp stays on its beat.
   */
  private fromRest(puppet: Puppet, steps: Step[], clip: Clip): Step[] {
    // A cheer's wind-up holds the painted closed eyes: on the puppet they are its lids.
    steps = steps.map((s) => (s.frame === 'idle-04' ? { ...s, frame: PLATE, eyes: 'idle-04' } : { ...s }));
    const painted = steps.findIndex((s) => s.frame !== PLATE);
    if (painted < 0) return steps;
    const cover = stepStart(steps, painted);
    const need = puppet.motor.restMs();
    // One frame on the plate itself before the painting (the last step of the way ends there).
    const wait = Math.max(0, need + 17 - cover);
    puppet.motor.toRest(Math.max(cover, need));
    this.pressing = true;
    this.squashHold += wait;
    const lead = steps.slice(0, painted);
    if (wait > 0) lead.unshift({ frame: PLATE, ms: wait });
    const rest = steps.slice(painted);
    const beat = rest.findIndex((s) => s.accent);
    let late = clip === 'talk' || beat > 0 ? wait : 0;
    for (const s of beat > 0 ? rest.slice(0, beat).sort((a, b) => b.ms - a.ms) : rest) {
      const cut = Math.min(late, s.ms);
      s.ms -= cut;
      late -= cut;
    }
    return [...oneBlink(lead, puppet.lid, this.scene.time.now - this.lidsAt), ...rest.filter((s) => s.ms > 0)];
  }

  private glanceDelay(): number {
    return nextGlanceDelay(Math.random) * (this.puppet?.motor.moves.pace ?? 1);
  }

  /** The idle glance: painted frames, or the puppet's own neck and eyes behind a blink. */
  private lookAside(): void {
    if (!this.puppet) {
      this.playIdleClip('glance', glanceSteps(Math.random, this.tier));
      return;
    }
    const { motor } = this.puppet;
    motor.glance(Math.random() < 0.7 ? 1 : -1, ((GLANCE.holdMin + Math.random() * (GLANCE.holdMax - GLANCE.holdMin)) / 1000) * motor.moves.pace);
    if (this.rested(this.scene.time.now)) this.playIdleClip('blink', this.puppetBlink());
  }

  private puppetBlink(): Step[] {
    const b = PUPPET_BLINK;
    const k = this.puppet?.motor.moves.blink ?? 1;
    return [
      { frame: PLATE, eyes: 'idle-03', ms: b.half * k },
      { frame: PLATE, eyes: 'idle-04', ms: b.closed * k },
      { frame: PLATE, eyes: 'idle-05', ms: b.opening * k },
    ];
  }

  /** Show the step due at `now`; run the chart's end. */
  private advance(now: number): void {
    const p = this.playing;
    if (!p) return;
    const i = stepAt(p.steps, now - p.start);
    if (i === -1) {
      if (this.live) this.letGo(now);
      this.playing = null;
      p.then();
      return;
    }
    if (i === p.index) return;
    p.index = i;
    const s = p.steps[i] as Beat;
    this.show(s.frame, s.eyes);
    if (this.puppet) {
      const { motor } = this.puppet;
      if (s.act !== undefined) motor.act = s.act;
      if (s.arm !== undefined) motor.arm?.take(s.arm);
      if (s.other !== undefined) motor.other?.take(s.other);
      if (s.mouth !== undefined) motor.gape = s.mouth;
      if (s.puff) this.onPuff?.(s.puff);
      this.puppet.laughs = !!s.laugh;
    }
    if (s.bob) this.bob = { at: p.start + stepStart(p.steps, i), ms: s.ms, depth: s.bob, left: Infinity };
    if (s.stretch && !this.reduced) {
      this.stretchAt = p.start + stepStart(p.steps, i);
      this.stretchAmount = s.stretch;
      if (p.clip === 'celebration' && s.frame === 'celebration-28') {
        const first = p.steps.findIndex((x) => x.frame === 'celebration-28') === i;
        this.onAccent?.(first ? 'land' : 'pump', this.temper);
      }
    }
    if (s.dip && !this.reduced) this.dipAt = p.start + stepStart(p.steps, i);
    if (s.lift && !this.reduced) {
      // The anticipation curve upside down: rise, hold for the step, release into the next.
      this.squashAt = p.start + stepStart(p.steps, i);
      this.squashHold = s.ms;
      this.pressing = false;
      this.squashDepth = -s.lift;
    }
    if (s.accent && !this.reduced) this.onAccent?.(s.accent, this.temper);
  }

  // ---------------------------------------------------------------------------
  // Frames and the eye patch

  private keyFor(frame: string): string {
    const group = this.tier === 'stage' ? stageGroupOf(this.id, frame) : cornerGroupOf(frame);
    return atlasKey(this.id, group === 'idle' ? this.sheet : group);
  }

  /**
   * The stage tier's painted breakdowns (`stageExtra`) are fetched once the
   * quest pose is on screen, never before it; until they arrive, the stage
   * wave plays without them.
   */
  private fetchStageExtra(): void {
    if (!hasAtlas(this.id, 'stageExtra') || this.textures.has(this.id, 'stageExtra')) return;
    this.scene.time.delayedCall(700, () => {
      if (!this.destroyed && this.tier === 'stage') void this.textures.ensure([[this.id, 'stageExtra']]);
    });
  }

  /** Reduced motion's awe: the first awe frame, or the content smile. */
  private aweStatic(): string {
    return this.hasFrame(AWE_1) ? AWE_1 : JOY_FRAME;
  }

  private hasFrame(frame: string): boolean {
    const key = this.keyFor(frame);
    return this.scene.textures.exists(key) && this.scene.textures.get(key).has(frame);
  }

  private currentFrame(): string {
    return this.sprite.frame?.name ?? PLATE;
  }

  /** Reduced motion: one pose for the reaction, on the bending picture where she plays it there. */
  private showStill(kind: Pose): void {
    const on: Partial<Record<Pose, Still>> = { ...this.figure?.still, ...(this.puppet?.greets ? { encouragement: STILL_GREETING[this.id] } : {}) };
    const still = on[kind];
    const arm = typeof still?.arm === 'function' ? still.arm(this.leaves?.() ?? 0) : still?.arm;
    if (still) this.show(PLATE, still.laugh ? 'idle-04' : undefined);
    else this.show(kind === 'awe' ? this.aweStatic() : this.staticFrame(kind));
    if (!this.puppet) return;
    this.puppet.laughs = !!still?.laugh;
    this.puppet.motor.hold(arm ?? null, still?.mouth ?? 0, still?.bow, still?.other, still?.pose);
  }

  private staticFrame(kind: Reaction): string {
    if (kind === 'celebration' && this.temper.stomp && this.tier === 'corner') return JOY_FRAME;
    // Giganto's greeting, still: the hand up.
    if (kind === 'encouragement' && this.temper.greet && this.hasFrame('encouragement-20')) return 'encouragement-20';
    return this.tier === 'stage' ? (STAGE_STATIC[kind] ?? PLATE) : STATIC_FRAME[kind];
  }

  /** Patch frame names in the plate's atlas (manifest `blink`), if this friend has them. */
  private patchName(eyes: Eyes): string | null {
    const names = ASSETS.characters[this.id].blink;
    if (!names) return null;
    const name = names[['idle-03', 'idle-04', 'idle-05'].indexOf(eyes)];
    return name && this.hasFrame(PLATE) && this.scene.textures.get(this.keyFor(PLATE)).has(name) ? name : null;
  }

  /** Show a body frame, with eyelids over the plate (a patch, or the full lid frame). */
  private show(frame: string, eyes?: Eyes): void {
    if (this.destroyed || !this.sprite.active) return;
    this.eyes = null;
    if (this.puppet) {
      // A painting that is not here yet: she lives on as she is.
      if (frame === PLATE || !this.hasFrame(frame)) this.puppet.show(eyes ?? null);
      else this.puppet.hide();
      this.setFrame(frame);
      return;
    }
    if (frame === PLATE && eyes) {
      const patch = this.patchName(eyes);
      if (patch) {
        this.eyes = eyes;
        this.setFrame(PLATE);
        this.ensurePatch().setFrame(patch);
        this.syncPatch();
        return;
      }
      // No patch: the painted full frame (the stage tier only has the closed one).
      const full = this.hasFrame(eyes) ? eyes : this.hasFrame('idle-04') ? 'idle-04' : PLATE;
      this.setFrame(full);
      this.syncPatch();
      return;
    }
    this.setFrame(frame);
    this.syncPatch();
  }

  private setFrame(frame: string): void {
    const key = this.keyFor(frame);
    if (!this.hasFrame(frame)) return;
    if (this.sprite.texture.key !== key) this.sprite.setTexture(key, frame);
    else if (this.sprite.frame.name !== frame) this.sprite.setFrame(frame);
  }

  private ensurePatch(): Phaser.GameObjects.Image {
    const key = this.keyFor(PLATE);
    if (!this.patch || !this.patch.active) {
      this.patch = this.scene.add.image(0, 0, key, PLATE).setVisible(false);
    } else if (this.patch.texture.key !== key) {
      this.patch.setTexture(key, PLATE);
    }
    return this.patch;
  }

  /** The patch follows the sprite exactly (same canvas, so the same origin and transform). */
  private syncPatch(): void {
    const p = this.patch;
    if (!p) return;
    const s = this.sprite;
    const on = this.eyes !== null && s.visible && s.active && s.texture.key === p.texture.key;
    p.setVisible(on);
    if (!on) return;
    p.setPosition(s.x, s.y)
      .setOrigin(s.originX, s.originY)
      .setScale(s.scaleX, s.scaleY)
      .setRotation(s.rotation)
      .setFlip(s.flipX, s.flipY)
      .setAlpha(s.alpha)
      .setScrollFactor(s.scrollFactorX, s.scrollFactorY)
      .setDepth(s.depth + 0.01);
    if (s.isTinted) p.setTint(s.tintTopLeft, s.tintTopRight, s.tintBottomLeft, s.tintBottomRight);
    else if (p.isTinted) p.clearTint();
  }

  // ---------------------------------------------------------------------------
  // Every frame (after the scene's tweens and update)

  private tick(): void {
    if (this.destroyed || !this.sprite.active) return;
    const now = this.scene.time.now;
    const dt = Math.min(100, Math.max(0, now - this.lastTick));
    this.lastTick = now;
    if (this.puppet?.active && this.puppet.lid) this.lidsAt = now;
    this.advance(now);
    if (this.playing?.clip === 'talk') this.speak(now, dt);
    this.schedule(now);
    this.ambient(now, dt);
    this.puppet?.update(now, dt, this.sleeping, this.reduced, this.current !== 'idle' && this.live);
    this.syncPatch();
  }

  /** Idle life: blinks and glances; reduced motion's static poses end. */
  private schedule(now: number): void {
    if (this.reduced) {
      if (this.current !== 'idle' && this.staticUntil && now >= Math.max(this.staticUntil, this.joyUntil)) this.toIdle();
      if (this.current === 'idle' && !this.sleeping && !this.playing && now >= this.nextBlinkAt) {
        this.nextBlinkAt = now + nextBlinkDelay(Math.random, true);
        this.playIdleClip('blink', blinkSteps(Math.random, true));
      }
      return;
    }
    if (this.current !== 'idle' || this.sleeping || this.playing) return;
    // The treasure is close: his eyes stay wide open, the cheer's own blink comes next.
    if (this.puppet && (this.puppet.motor.eager || !this.rested(now))) return;
    if (now >= this.nextGlanceAt && now >= this.nextBlinkAt - 400 && !this.puppet?.watching) {
      this.nextGlanceAt = now + this.glanceDelay();
      this.nextBlinkAt = now + 1600 + nextBlinkDelay(Math.random);
      this.lookAside();
    } else if (now >= this.nextBlinkAt) {
      this.nextBlinkAt = now + (this.puppet ? (PUPPET_BLINK.min + Math.random() * (PUPPET_BLINK.max - PUPPET_BLINK.min)) * this.puppet.motor.moves.blink : nextBlinkDelay(Math.random));
      this.playIdleClip('blink', this.puppet ? this.puppetBlink() : blinkSteps(Math.random));
    }
  }

  /** Breath, lean, squash, stretch and dip, written as baseScale × multiplier. */
  private ambient(now: number, dt: number): void {
    const s = this.sprite;
    const base = s.getData('baseScale') as number | undefined;
    const tweening = this.scene.tweens.isTweening(s);
    if (this.reduced || base === undefined) {
      this.wBreath = this.wLean = 0;
      this.restoreRest(base);
      return;
    }
    if (tweening) {
      // The scene owns the scale now; accents are dropped, not resumed later.
      this.wBreath = 0;
      this.squashAt = this.stretchAt = this.dipAt = -Infinity;
      this.wroteScale = null;
    }
    // Someone set a new scale outside a tween (placeCompanion, a tier swap):
    // take it as the rest and blend the breath back in from there.
    if (this.wroteScale && (Math.abs(s.scaleX - this.wroteScale.x) > 1e-6 || Math.abs(s.scaleY - this.wroteScale.y) > 1e-6)) this.wBreath = 0;
    // The puppet breathes in its mesh: the painted breath hands over to it, unhurried.
    const puppet = !!this.puppet?.active;
    const paused = tweening || puppet || now - this.reactionAt < AMBIENT_PAUSE;
    this.wBreath = approach(this.wBreath, paused ? 0 : 1, dt, 400, puppet ? 700 : 150);
    this.wLean = approach(this.wLean, paused ? 0 : 1, dt, 400, puppet ? 700 : 200);

    // Lean: never lift the base into view (origin and margin as placed now).
    // World coordinates are CSS px (the camera zooms by the DPR); the game's height is in device px.
    const vh = window.innerHeight;
    const fade = (ASSETS.characters[this.id].cutFade ?? 0) * s.displayHeight;
    const margin = s.y - vh - fade * 0.5;
    const { lo, hi } = leanLimits(s.originX, s.displayWidth, margin);
    const rotation = lean(now + this.phase, lo, hi) * ease(this.wLean);
    if (Math.abs(s.rotation - this.wroteRotation) < 1e-6 || s.rotation === 0) {
      s.setRotation(rotation);
      this.wroteRotation = rotation;
    }
    if (tweening) return;

    const b = breath(now + this.phase);
    const w = ease(this.wBreath);
    const since = now - this.squashAt;
    // No press where the friend has none (Giganto before his stomp).
    const squash = this.pressing && this.puppet ? press(since, this.squashHold, this.squashDepth === 0 ? 0 : this.puppet.motor.moves.press) : anticipation(since, this.squashHold, this.squashDepth ?? ANTICIPATION.depth);
    const stretch = settle(now - this.stretchAt, this.stretchAmount);
    const d = dip(now - this.dipAt) + bobAt(this.bob, now);
    const y = 1 + b.y * w + squash + stretch + d;
    const x = 1 + b.x * w - squash * 0.5 - stretch * 0.4 - d * 0.4;
    s.setScale(base * x, base * y);
    this.wroteScale = { x: s.scaleX, y: s.scaleY };
  }

  /** Reduced motion (or no rest scale yet): leave the scene's scale alone, undo our rotation. */
  private restoreRest(base: number | undefined): void {
    const s = this.sprite;
    if (this.wroteRotation !== 0 && Math.abs(s.rotation - this.wroteRotation) < 1e-6) s.setRotation(0);
    this.wroteRotation = 0;
    if (base !== undefined && this.wroteScale && !this.scene.tweens.isTweening(s) && Math.abs(s.scaleX - this.wroteScale.x) < 1e-6) s.setScale(base);
    this.wroteScale = null;
  }
}
