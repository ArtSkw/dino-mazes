/**
 * The single Phaser scene. It renders accepted state only; it never decides
 * gameplay. World coordinates are CSS pixels; the camera zooms by the device
 * pixel ratio so textures stay crisp.
 */
import Phaser from 'phaser';
import type { Controller, GameEvent, Reward } from '../app/controller';
import { TREASURES } from '../data/content';
import { nodePos } from '../domain/maze';
import type { Hint } from '../domain/trail';
import type { CharacterId, Point, TreasureId } from '../domain/types';
import { castSlots, introCharacterRect, plantClearOfFace, toScreen, type Rect } from '../platform/layout';
import { CharacterActor } from './actor';
import { watchTrail, type Part } from './puppet';
import { BUSH_LEAD, PASSAGE_PACE, passageOf, SINK_SETTLE, temperOf, WAVE_AFTER_ARRIVAL, type Passage, type Temperament } from './actorTiming';
import { ASSETS, CAST_SCALE, assetUrl, baseHidden, faceRect, friendFrame, rigFor, grainTexture, handTexture, pawTexture, ringTexture, sparkTexture, starTexture } from './assets';
import { AmbientWorld } from './ambient';
import { FirstPlace, toGpu } from './firstPlace';
import { footprint, paintBoard, type ArtImage, type BoardImages, type PaintedBoard } from './boardPainter';
import { atlasKey, CharacterTextures, type AtlasRef } from './characterTextures';
import { pinnedPopUp, popUp, spring } from './motion';
import { PartRig, RIG_ATLAS_KEY, RigFollowers } from './rig';
import { corners, thin } from './ribbon';
import { HOPPERS, STAR_FLARE, TURNERS } from './rigMotion';
import { canopyShower, confettiBurst } from './confetti';
import { Visitors } from './visitors';
import { FadeOpening, type OpeningHost, type OpeningStep } from './opening';
import { CLOSE, HillOpening, preloadHill, type LeafPose } from './openingHill';
import { Gestures } from './gestures';
import { leavesBeside, stir } from './greetings';
import type { FriendFigure } from '../ui/figureView';
import type { WorldLife } from './worldLife';
import { addPicture, importKit, loadImage, type WorldKit } from './worldKit';
import type { PassageArt, PassageScene } from './giantPassage';
import { WORLDS, type ArtRole, type World } from './worlds';

export interface UiBridge {
  rectOf(name: 'collection' | 'chest' | 'reset' | 'hint' | 'quest-treasure' | 'play'): DOMRect | null;
  pulse(name: 'collection' | 'reset'): void;
  setCastRects(rects: Array<{ id: CharacterId; rect: Rect }>): void;
  /** The "New treasure!" banner over the board; it leaves by itself after `holdMs`. */
  celebrationBanner(reward: Reward, holdMs?: number): void;
  /** The stage chest left its button (the button shows its empty disc) or came home. */
  setChestAway(away: boolean): void;
  /** Act 2 of a new treasure: the collection opens out of the stage chest at `from`. */
  rewardJourney(j: { treasureId: TreasureId; from: { x: number; y: number; size: number } }): void;
  /** The host for the collection: her living picture, or her painted frames as data URLs. */
  setFriendFrames(f: { id: CharacterId; idle: string; blink: string; cheer: string; cheer2: string; content: string } | FriendFigure | null): void;
  /** The arriving butterfly has landed beside the friend: reveal the hint button. */
  hintLanded(): void;
  /** Screen rect of the corner companion's frame (null while it is not on the board). */
  setCompanionRect(rect: Rect | null): void;
  /** Drive the DOM parts of the opening (curtains, title sign, the "Graj" leaf). */
  openingStep(step: OpeningStep, ms: number): void;
  /** The opening leads the leaf curtain itself (null: it is gone); `held`: how much of its sway from before the tap is left. */
  openingLeaves(poses: readonly LeafPose[] | null, held?: number): void;
  /** Where the first screen's sign hangs from the branch (px from the top); null: there is no branch. */
  setBranch(y: number | null): void;
  /** Its picture has come: the leaf curtains of an upright screen show a little of it. */
  curtainView(picture: HTMLImageElement): void;
  /** The hummingbird at the sign drinks. */
  sip(): void;
  /** The leaf curtains between two places: their pictures, their moves. */
  prepareCurtains(): Promise<void>;
  travelCurtains(step: 'close' | 'wait' | 'open', ms: number, quick?: boolean): Promise<void>;
}

const D = {
  bg: 0,
  ambient: 5,
  board: 10,
  trail: 20,
  treasureGlow: 24,
  treasure: 25,
  marker: 30,
  hand: 35,
  hint: 40,
  fx: 45,
  companion: 50,
  foreground: 55,
  fly: 60,
} as const;

/** His last step sounds like the ground it meets, a little fuller than the ones before (they play at -28 to -26 LUFS, this one at about -25). */
const LAST_STEP = { water: ['step-water', 0.45], grass: ['step-grass', 0.66], stones: ['step-stones', 0.57], ferns: ['bum', 0.73] } as const;

/** Trailer art (docs/TRAILER_POLISH.md §4b), present once exported into the manifest. */
interface TrailerArt {
  paw?: { image: string; width: number; height: number };
}
const TRAILER = (): TrailerArt => (ASSETS as unknown as { trailer?: TrailerArt }).trailer ?? {};
const HD_BACKDROP = (): { image: string } | undefined => (ASSETS.backgrounds as unknown as { jungleHd?: { image: string } }).jungleHd;

/** The closing leaves hide the whole screen this far into their way (measured: two thirds); what is behind them may change from here on. */
const COVERED = 0.76;
/**
 * Between the first screen and a maze (owner, December 2026: shut leaves must not feel like waiting): they
 * part as soon as they have shut, and whoever is behind them has arrived `arrive` ms later, as the view opens;
 * the first screen's friends from the middle outward, `beat` apart.
 */
const QUICK = { shut: 450, part: 660, arrive: 315, beat: 30 } as const;

/** The jungle's pictures are on the GPU from boot, under the keys its rigs and the welcome cast know. */
const JUNGLE_KEYS: Partial<Record<ArtRole, string>> = {
  backdrop: 'bg-jungle',
  wallA: 'fol-hedge-a',
  wallB: 'fol-hedge-b',
  stampA: 'fol-flower-bush',
  stampB: 'fol-rocks',
  fern: 'fol-fern',
  monstera: 'fol-monstera',
  banana: 'fol-banana-plant',
};

const TRAIL = { outline: 0x8a4f12, core: 0xffc93c, glowCore: 0xffe46b, highlight: 0xfff4c4, glow: 0xffe17a };
const CAST_ORDER: CharacterId[] = ['giganto', 'rocky', 'tiny', 'mazu', 'bill'];


export class GameScene extends Phaser.Scene {
  private ctrl: Controller;
  private ui: UiBridge;
  private dpr = 1;
  private shownScreen: string = 'loading';

  /** The place on screen now (worlds.ts). */
  private world: World = WORLDS.jungle;
  /** Its pictures, for the board's painter (the jungle's are read from its textures). */
  private worldArt: BoardImages | null = null;
  /** The world on screen was entered without some of its pictures: what it has, and the fuller set once that is here. */
  private short: { art: BoardImages; fuller: BoardImages | null } | null = null;
  /** The jungle's path. Only the board painter reads it (on the CPU), so it holds no GPU memory (6 MiB). */
  private ground: ArtImage | null = null;
  private life: WorldLife | null = null;
  /** The code only another world needs: it comes with the first journey, never with the first screen. */
  private kit: WorldKit | null = null;
  private bg!: Phaser.GameObjects.Image;
  /** The first screen's backdrop, in front of the mazes' ground. */
  private place!: FirstPlace;
  private placeHere: Promise<void> | null = null;
  private board: Phaser.GameObjects.Image | null = null;
  private boardKey: string | null = null;
  private boardSerial = 0;
  private repaintTimer: Phaser.Time.TimerEvent | null = null;
  private trailGfx!: Phaser.GameObjects.Graphics;
  private trailDirty = false;
  private ghostGfx!: Phaser.GameObjects.Graphics;
  private marker!: Phaser.GameObjects.Graphics;
  private markerGlow!: Phaser.GameObjects.Image;
  private ring!: Phaser.GameObjects.Image;
  private treasure: Phaser.GameObjects.Image | null = null;
  private treasureGlow: Phaser.GameObjects.Image | null = null;
  private treasureRig: PartRig | null = null;
  /** Rigs that follow other stand-ins: butterflies, plants, the flying treasure. */
  private rigs!: RigFollowers;
  private visitors!: Visitors;
  private treasureFlown = false;
  private companion: CharacterActor | null = null;
  private companionPlants: Phaser.GameObjects.Image[] = [];
  /** True while the friend is ducked behind her bush, moving between places. */
  private companionMoving = false;
  /** When the stage is free again after the previous friend ducked away. */
  private stageFreeAt = 0;
  /** Mazes started since the welcome screen: from the second one on, passages run a little quicker. */
  private visitMazes = 0;
  /** Until then the maze is still growing in: the entrance marker and the demo hand wait. */
  private revealUntil = 0;
  private cast: CharacterActor[] = [];
  /** The next welcome cast rises through its bushes (home from a maze). */
  private castRise = false;
  /** The welcome cast while it sinks away (its atlases stay until it is gone). */
  private castLeaving: CharacterActor[] = [];
  /** When the leaving cast is gone, and how to drop it at once (a resize). */
  private castGoneAt = 0;
  /** The curtains have parted on a new world and nobody is there yet: the friend waits below the edge. */
  private stageEmpty = false;
  /** On a quick way: when whoever comes has arrived (scene time). */
  private arriveBy = 0;
  /** The friends of the next screen are made. */
  private coming: Promise<void> = Promise.resolve();
  /** Cuts that moment short. */
  private skipHold: (() => void) | null = null;
  /** Giganto walking to the next place, while he is on screen, and the moment his pictures are gone. */
  private film: PassageScene | null = null;
  private filmOver: Promise<void> | null = null;
  private dropLeavingCast: (() => void) | null = null;
  private ambientPlants: Phaser.GameObjects.Image[] = [];
  private castPlants: Phaser.GameObjects.Image[] = [];
  /** The friends' gestures on the welcome screen. */
  private gestures: Gestures | null = null;
  private hand!: Phaser.GameObjects.Image;
  /** Frames of the painted hand (up, pressing) and its height in still pixels. */
  private handFrames: { up: string; press: string; height: number } | null = null;
  private handTween: Phaser.Tweens.Tween | null = null;
  private hintFly: Phaser.GameObjects.Image | null = null;
  /** Pollen dots the hint butterfly leaves along the next two moves. */
  private hintDots!: Phaser.GameObjects.Graphics;
  private ambient!: AmbientWorld;
  /** Paw prints the host leaves along the solved path (reward screen). */
  private prints: Phaser.GameObjects.Image[] = [];
  private sand!: Phaser.GameObjects.Particles.ParticleEmitter;
  private lastPuff = { t: 0, x: 0, y: 0 };
  private nextFootsteps = 0;
  private lastHopSound = -Infinity;
  /** Last time the child did anything on the maze screen (for the sleepy friend). */
  private lastActivity = 0;
  private zTimer: Phaser.Time.TimerEvent | null = null;
  private sparkle!: Phaser.GameObjects.Particles.ParticleEmitter;
  /** The glow behind the friend at the gift (destroyed when it fades or the ceremony is cut). */
  private friendGlowImg: Phaser.GameObjects.Image | null = null;
  private celebration: Celebration | null = null;
  /** Stops the solve light's run (a resize or a new maze). */
  private stopRun: (() => void) | null = null;
  /** The chest on the reward stage (painted layers at 512 px, A5). */
  private chest: Phaser.GameObjects.Container | null = null;
  /** The solved line in screen points, kept for its retreat when the next maze comes. */
  private solvedTrail: Point[] = [];
  /** The friend ducked while the collection is open over the reward screen. */
  private friendAwayForCollection = false;
  private unsubscribe: (() => void) | null = null;
  private chars!: CharacterTextures;
  private opening: FadeOpening | HillOpening | null = null;
  /** Bumped per maze so a slow atlas load never installs a stale companion. */
  private companionSerial = 0;
  private castSerial = 0;
  private releaseTimer: Phaser.Time.TimerEvent | null = null;
  /** Treasure art (stills, painted parts) requested and still on its way (loadTreasure). */
  private readonly artLoading = new Set<string>();

  constructor(ctrl: Controller, ui: UiBridge) {
    super({ key: 'game' });
    this.ctrl = ctrl;
    this.ui = ui;
  }

  // ---------------------------------------------------------------------------
  // Loading

  preload(): void {
    this.load.on('loaderror', (file: Phaser.Loader.File) => {
      // A treasure's art that fails mid-game never stops the game: without its still the clearing is
      // empty (the maze still plays and rewards), without its parts the still stands there. Nor does
      // the opening's close-up of the eye: the hill itself is there without it.
      const key = file.multiFile?.key ?? file.key;
      if (!isTreasureArt(key) && key !== CLOSE) this.ctrl.failLoading();
    });
    this.load.on('complete', () => {
      // Whatever is still awaited has failed (the download or the picture itself): its waiting
      // callbacks go, and the next maze with that treasure asks for it again.
      for (const key of this.artLoading) this.textures.off(`addtexture-${key}`);
      this.artLoading.clear();
    });
    this.load.image('bg-jungle', assetUrl(ASSETS.backgrounds.jungle.image));
    this.load.image('ground', assetUrl(ASSETS.backgrounds.ground.image));
    for (const [name, item] of Object.entries(ASSETS.foliage)) this.load.image(`fol-${name}`, assetUrl(item.image));
    // A treasure's still and painted parts are fetched per maze (loadTreasure), not at boot: all of
    // them would slow the first screen and fill the GPU (docs/TRAILER_POLISH.md decision 15).
    this.loadRigAtlas(RIG_ATLAS_KEY);
    this.load.image('amb-leaf', assetUrl(ASSETS.ui['panel-leaf']?.image ?? ''));
    // Only what the first screen shows: every friend's corner idle frames
    // (other atlases load on demand; see characterTextures.ts).
    this.chars = new CharacterTextures(this);
    this.chars.preload(CAST_ORDER.map((id) => [id, 'idle'] as const));
    // The first screen has its own place; the mazes' ground waits off the GPU for the first of them.
    this.place = new FirstPlace({
      scene: this,
      vw: () => this.vw,
      vh: () => this.vh,
      ground: () => this.bg,
      branch: (y) => this.ui.setBranch(y),
      seen: (picture) => this.ui.curtainView(picture),
      reduced: () => this.reduced,
      keepClear: () => {
        const play = this.ui.rectOf('play');
        return [...this.castRects().map((c) => faceRect(c.id, c.rect)), ...(play ? [{ x: play.x, y: play.y, w: play.width, h: play.height }] : [])];
      },
      busy: () => {
        const st = this.ctrl.state;
        return st.screen !== 'welcome' || !!st.opening || !!st.overlay || !!st.travel || !!this.gestures?.busy;
      },
      sip: () => this.ui.sip(),
    }, D.bg + 0.1);
    this.placeHere = this.place.load();
    this.load.once('filecomplete-image-bg-jungle', () => toGpu(this, this.textures.get('bg-jungle'), false));
    const plan = this.ctrl.state.openingPlan;
    if (plan === 'hill' || plan === 'hill-return') preloadHill(this, plan);
  }

  create(): void {
    addPicture(this.textures, 'spark', sparkTexture());
    addPicture(this.textures, 'star', starTexture());
    addPicture(this.textures, 'ring', ringTexture());
    addPicture(this.textures, 'hand', handTexture());
    if (this.textures.exists('ground')) {
      this.ground = this.textures.get('ground').getSourceImage() as ArtImage;
      this.textures.remove('ground');
    }

    // Off the GPU until its place comes up (firstPlace.ts): drawn before that, on a slow network, it stops the game.
    this.bg = this.add.image(0, 0, 'bg-jungle').setOrigin(0.5).setDepth(D.bg).setVisible(false);
    this.trailGfx = this.add.graphics().setDepth(D.trail);
    this.ghostGfx = this.add.graphics().setDepth(D.hand - 1);
    this.hintDots = this.add.graphics().setDepth(D.trail + 1);
    this.markerGlow = this.add.image(0, 0, 'spark').setDepth(D.marker).setBlendMode(Phaser.BlendModes.ADD).setTint(TRAIL.glow).setVisible(false);
    this.marker = this.add.graphics().setDepth(D.marker + 1);
    this.ring = this.add.image(0, 0, 'ring').setDepth(D.marker).setTint(0xffe9a0).setVisible(false);
    // The painted demo hand (two poses, origin at the fingertip) or the drawn one.
    const pointer = rigFor('pointer');
    const tip = pointer?.landmarks?.['fingertip'];
    if (pointer?.master && pointer.poses?.['press'] && tip && this.textures.exists(RIG_ATLAS_KEY)) {
      this.hand = this.add.image(0, 0, RIG_ATLAS_KEY, pointer.master).setOrigin(tip[0] / pointer.canvas[0], tip[1] / pointer.canvas[1]);
      this.handFrames = { up: pointer.master, press: pointer.poses['press'], height: pointer.size[1] };
    } else this.hand = this.add.image(0, 0, 'hand').setOrigin(0.46, 0.04);
    this.hand.setDepth(D.hand).setVisible(false);

    this.sparkle = this.add.particles(0, 0, 'star', {
      speed: { min: 20, max: 90 },
      lifespan: { min: 500, max: 900 },
      scale: { start: 0.45, end: 0 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.ADD,
      tint: 0xfff2b0,
      emitting: false,
    }).setDepth(D.fx + 1);

    this.cameras.main.setOrigin(0, 0);
    this.handleResize(true);
    addPicture(this.textures, 'paw', pawTexture(footprint));
    addPicture(this.textures, 'grain', grainTexture());
    this.sand = this.add.particles(0, 0, 'grain', {
      speed: { min: 14, max: 46 },
      angle: { min: 200, max: 340 },
      lifespan: { min: 380, max: 620 },
      scale: { start: 0.8, end: 0.2 },
      alpha: { start: 0.85, end: 0 },
      gravityY: 70,
      tint: [0xb88a4a, 0xa77a3c, 0xc99a55],
      emitting: false,
    }).setDepth(D.marker - 1);
    this.ambient = new AmbientWorld({
      scene: this,
      vw: () => this.vw,
      vh: () => this.vh,
      reduced: () => this.reduced,
      mode: () => {
        const st = this.ctrl.state;
        return { screen: st.screen, drawing: st.drawing, celebrating: st.celebrating, overlay: !!st.overlay };
      },
      board: () => {
        const st = this.ctrl.state;
        return (st.screen === 'play' || st.screen === 'reward') && st.layout ? st.layout.board : null;
      },
      plants: () => {
        if (this.companionPlants.length === 0) return this.castPlants;
        if (this.castPlants.length === 0) return this.companionPlants;
        this.ambientPlants.length = 0;
        for (let i = 0; i < this.castPlants.length; i++) this.ambientPlants.push(this.castPlants[i]!);
        for (let i = 0; i < this.companionPlants.length; i++) this.ambientPlants.push(this.companionPlants[i]!);
        return this.ambientPlants;
      },
      treasure: () => (this.treasure && !this.treasureFlown ? this.treasure : null),
      depth: { light: D.ambient - 1, flies: D.ambient, leaves: D.ambient, twinkle: D.treasure + 1 },
      backdrop: this.bg,
    }, this.world);
    this.rigs = new RigFollowers(this, rigFor);
    this.followAmbient();
    this.visitors = new Visitors({
      scene: this,
      rigFor,
      // In the jungle at the screen's edges, with the butterflies; plants in front hide them.
      depth: D.ambient + 1,
      reduced: () => this.reduced,
      sound: (kind, pan) => this.ctrl.sfx(`visitor-${kind}`, 0.45, pan),
      layout: () => {
        const st = this.ctrl.state;
        return this.world.life.visitors && st.screen === 'play' && !st.celebrating && !st.overlay ? st.layout : null;
      },
    });
    this.nextFootsteps = this.time.now + 40000;
    this.unsubscribe = this.ctrl.on((e) => this.onEvent(e));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsubscribe?.());
    this.gestures = new Gestures(this, this.ctrl, () => this.cast);
    void this.placeHere?.then(() => {
      this.putPlace();
      this.ctrl.ready();
    });
  }

  // ---------------------------------------------------------------------------
  // Events from the controller

  private onEvent(e: GameEvent): void {
    if (e.type === 'trail' || e.type === 'drawing-start' || e.type === 'talk' || e.type === 'hint' || e.type === 'trail-reset' || e.type === 'maze' || e.type === 'reveal' || e.type === 'solved') {
      this.lastActivity = this.time.now;
      if (this.companion?.isSleeping) this.wakeCompanion();
    }
    switch (e.type) {
      case 'state': {
        this.applyScreen();
        // The collection closed over the reward screen: she pops up again in her corner.
        // Decided on the next tick: "Kolejna przygoda" closes the collection and starts the
        // next quest in one go, and then she stays down (the next quest ducks her away).
        if (this.friendAwayForCollection && !this.ctrl.state.overlay && this.companion) {
          this.friendAwayForCollection = false;
          const friend = this.companion;
          this.time.delayedCall(0, () => {
            if (this.companion !== friend || this.ctrl.state.screen !== 'reward' || this.ctrl.state.overlay) return;
            // The collection's copy of her sinks first (collectionLife.close): never two of her.
            this.riseCompanion(friend, this.companionPlants, SINK_SETTLE.ms + passageOf(friend.id).sinkMs);
          });
        }
        // Reduced motion switched: the treasure goes back to its still (or to its rig).
        const id = this.ctrl.state.session?.treasureId;
        if (this.treasure && id && (!this.reduced && !!rigFor(id)) !== !!this.treasureRig) this.refreshTreasureRig();
        // Reduced motion: every rig goes back to its still; otherwise rigs return.
        if (this.reduced) this.rigs.release();
        else this.followAmbient();
        this.companion?.setReduced(this.reduced);
        for (const a of this.cast) a.setReduced(this.reduced);
        this.updateHandDemo();
        break;
      }
      case 'maze':
        this.buildMaze();
        break;
      case 'travel':
        this.travel();
        break;
      case 'trail':
        this.trailDirty = true;
        this.sandPuff();
        this.life?.line(this.ctrl.engine?.endpoint ?? null, true);
        break;
      case 'trail-reset':
        if (!this.companion?.sympathise()) this.companion?.react('encouragement');
        this.clearHint();
        this.drawTrail();
        this.life?.line(null, false);
        break;
      case 'drawing-start':
        this.companion?.react('drawing');
        break;
      case 'drawing-stop':
        this.drawMarker();
        break;
      case 'solved':
        this.life?.line(null, false);
        this.celebrate(e.reward);
        break;
      case 'skip-celebration':
        this.finishCelebration(true);
        break;
      case 'hint':
        this.showHint(e.hint);
        break;
      case 'hint-ready':
        this.butterflyArrives();
        break;
      case 'talk':
        this.boop(this.companion?.sprite);
        this.companion?.talk(e.ms, e.lips);
        break;
      case 'wave': {
        const actor = this.cast.find((a) => a.id === e.characterId) ?? (this.companion?.id === e.characterId ? this.companion : null);
        // Giganto answers with one slow raised hand (decision 12): no boop, and his
        // neighbours keep still; the small friends' neighbours notice with a little hop.
        const giant = !!actor && !!temperOf(actor.id).greet;
        if (!giant) this.boop(actor?.sprite);
        actor?.react('encouragement', true);
        const i = actor ? this.cast.indexOf(actor) : -1;
        if (i >= 0 && !giant && !this.reduced) {
          [this.cast[i - 1], this.cast[i + 1]].forEach((n, k) => n && this.time.delayedCall(140 + k * 90, () => this.hop(n.sprite, 0.025)));
        }
        // The wave atlas is loaded for this tap only; let it go again afterwards.
        this.scheduleRelease(6000);
        break;
      }
      case 'arrival-skip':
        this.skipHold?.();
        break;
      case 'opening-skip':
        this.opening?.skip();
        break;
      case 'layout':
        // A turned maze (rotated screen) keeps the friend; only the board changes.
        if (e.turned) {
          this.clearHint();
          this.clearPrints();
        }
        this.handleResize(false, e.turned === true);
        break;
      default:
        break;
    }
  }

  private get reduced(): boolean {
    return this.ctrl.state.reducedMotion;
  }

  private get vw(): number {
    return window.innerWidth;
  }

  private get vh(): number {
    return window.innerHeight;
  }

  // ---------------------------------------------------------------------------
  // Sizing

  private handleResize(initial: boolean, turned = false): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.vw;
    const h = this.vh;
    if (dpr !== this.dpr || initial) {
      this.dpr = dpr;
      this.scale.setZoom(1 / dpr);
    }
    this.scale.resize(Math.round(w * dpr), Math.round(h * dpr));
    this.cameras.resize(Math.round(w * dpr), Math.round(h * dpr));
    this.cameras.main.setOrigin(0, 0).setZoom(dpr).setScroll(0, 0);
    const s = Math.max(w / this.bg.width, h / this.bg.height);
    this.bg.setPosition(w / 2, h / 2).setScale(s);
    this.place.fit();
    if (initial) return;
    void this.place.load();
    this.opening?.skip();
    this.film?.finish();
    // A resize cancels flights cleanly; rewards are already saved.
    if (this.celebration && !this.celebration.done) this.finishCelebration(true, true);
    this.repaintTimer?.remove();
    // A turned maze has a new shape: paint it now, never stretch the old one.
    if (turned) this.paintBoardTexture();
    this.placeEverything();
    if (!turned) this.repaintTimer = this.time.delayedCall(160, () => this.paintBoardTexture());
  }

  private placeEverything(): void {
    // A new screen size: a cast still sinking toward the old edge goes at once.
    this.dropLeavingCast?.();
    this.placeBoard();
    this.placeTreasure();
    this.placeCompanion(false);
    this.placeCast();
    this.drawTrail();
    this.updateHandDemo();
  }

  // ---------------------------------------------------------------------------
  // Maze objects

  private buildMaze(): void {
    const { maze, session } = this.ctrl.state;
    if (!maze || !session) return;
    if (this.kit && this.short) {
      if (this.short.fuller) this.enterWorld(this.kit, this.world, this.short.fuller);
      this.fetchMissing(this.kit);
    }
    this.clearHint();
    this.cancelCelebration();
    this.sinkPrints();
    this.retractTrail();
    this.friendAwayForCollection = false;
    this.visitMazes++;
    this.zTimer?.remove();
    this.zTimer = null;
    // Old objects drift away gently.
    const oldBoard = this.board;
    const oldKey = this.boardKey;
    if (oldBoard) {
      // The old board sinks toward its clearing (exit ≈ half the entrance, ease-in).
      const shrink = this.reduced ? 1 : 0.94;
      const cx = oldBoard.x + oldBoard.displayWidth / 2;
      const cy = oldBoard.y + oldBoard.displayHeight / 2;
      this.tweens.add({
        targets: oldBoard,
        alpha: 0,
        x: cx - (cx - oldBoard.x) * shrink,
        y: cy - (cy - oldBoard.y) * shrink,
        displayWidth: oldBoard.displayWidth * shrink,
        displayHeight: oldBoard.displayHeight * shrink,
        ease: 'Cubic.easeIn',
        delay: this.reduced ? 0 : 120,
        duration: this.reduced ? 120 : 300,
        onComplete: () => {
          oldBoard.destroy();
          if (oldKey && this.textures.exists(oldKey)) this.textures.remove(oldKey);
        },
      });
      this.board = null;
      this.boardKey = null;
    }
    this.treasure?.destroy();
    this.treasureGlow?.destroy();
    this.treasureRig?.destroy();
    this.treasureRig = null;
    this.treasure = null;
    this.treasureGlow = null;
    this.treasureFlown = this.ctrl.state.screen === 'reward';

    // The friend leaves by ducking into her bush; the next one (or she again)
    // pops up only after an empty beat, so there are never two of her.
    const oldCompanion = this.companion;
    const oldPlants = this.companionPlants;
    this.companionPlants = [];
    if (oldCompanion) {
      this.companionMoving = false;
      this.duckPlants(oldPlants);
      this.duckCompanion(oldCompanion, () => this.leaveStage(oldCompanion));
      // The next bush parts a beat after she is down: never two of her. (From the
      // collection she is already down; its copy of her sinks over the same time.)
      this.stageFreeAt = this.time.now + (this.reduced ? 0 : this.sinkMs(oldCompanion) + 90 * this.pace());
    }
    this.time.delayedCall(this.reduced ? 0 : this.plantsOutMs() + 40, () => oldPlants.forEach((p) => this.destroyPlant(p)));
    this.companion = null;
    this.createCompanionPlants();
    for (const p of this.companionPlants) p.setVisible(false);
    this.loadCompanion(session.characterId);

    this.paintBoardTexture();
    const tr = TREASURES[session.treasureId];
    // Added light shows on the jungle's sand; the paler paths of the other worlds would only turn white.
    const light = this.world.id === 'jungle' ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL;
    this.treasureGlow = this.add.image(0, 0, 'spark').setDepth(D.treasureGlow).setBlendMode(light).setTint(this.world.id === 'jungle' ? Phaser.Display.Color.HexStringToColor(tr.glow).color : 0xffe08e).setAlpha(0.75);
    const stand = this.add.image(0, 0, this.stillKey(session.treasureId)).setDepth(D.treasure);
    this.treasure = stand;
    this.releaseTreasures(session.treasureId);
    this.refreshTreasureRig();
    this.placeTreasure();
    // Its still arrives in a moment (until then the clearing is empty), its parts with it or just after.
    this.loadTreasure(session.treasureId, () => {
      if (this.treasure !== stand || !stand.active) return;
      if (stand.texture.key !== '__DEFAULT') {
        this.refreshTreasureRig(true);
        return;
      }
      // A still too late for this maze's find (the celebration has the empty clearing) is kept for the next.
      if (this.celebration || this.stillKey(session.treasureId) === '__DEFAULT') return;
      stand.setTexture(this.stillKey(session.treasureId));
      this.refreshTreasureRig();
      this.placeTreasure();
    });
    this.drawTrail();
    this.life?.line(this.ctrl.engine?.solved ? null : (this.ctrl.engine?.endpoint ?? null), false);
    this.shownScreen = 'rebuilding';
    this.applyScreen();
  }

  // ---------------------------------------------------------------------------
  // Worlds

  /**
   * To another place behind the leaf curtains (.plan DIRECTION, Progression): another world, or
   * between the first screen and a maze.
   * Giganto is the doorman: after his maze the curtains shut and part on him
   * walking there (`roll`). Between the welcome screen and a world, or when his
   * pictures are late, it is the same door without him: they part on the new
   * place, where the next friend rises from its bush once the view is open.
   */
  private travel(): void {
    const t = this.ctrl.state.travel;
    if (!t) return;
    const from = this.world.id;
    // Between the first screen and the jungle's mazes the world stays.
    const pictures = t.to === from ? null : this.loadKit().then((kit) => kit?.loadWorldArt(t.to));
    const film = t.giant && this.kit ? this.kit.loadPassage(from, t.to) : null;
    const quick = t.quick && !this.reduced;
    const [shut, openAfter, part, hold, gap] = this.reduced ? [200, 260, 300, 500, 200] : quick ? [QUICK.shut, 0, QUICK.part, 0, 0] : t.giant ? [450, 620, 700, 500, 400] : [QUICK.shut, 460, QUICK.part, 400, 280];
    // On the real clock, like the curtains (CSS): the scene's own falls behind in the frame that paints the board.
    const later = (ms: number, fn: () => void): number => window.setTimeout(fn, ms);
    const wait = (ms: number): Promise<void> => new Promise((resolve) => later(ms, resolve));
    void Promise.race([this.ui.prepareCurtains(), wait(400)]).then(async () => {
      const closing = performance.now();
      const dark = this.ui.travelCurtains('close', shut, quick);
      this.ctrl.sfx('curtains', t.giant ? 1 : 0.6);
      // On a wide screen they have a longer way until they meet.
      const covered = Math.min(COVERED, Math.max(0.62, 0.35 + (0.2 * this.vw) / this.vh));
      // (With a slow first frame they set out late.)
      const moving = Promise.race([new Promise(requestAnimationFrame), wait(250)]);
      const slow = later(1500, () => this.ui.travelCurtains('wait', 0));
      // A film that is late is left out; one that is here and only not unpacked yet is worth a moment more. Behind the shut leaves painting the board may take a frame or three.
      const [art, passage] = await Promise.all([pictures, film && Promise.race([film, wait(shut + 120).then(() => (this.kit?.passageHere() ? wait(1500 - shut - 120) : undefined))]), quick ? moving.then(() => Promise.all([wait(shut * covered), Promise.race([dark, wait(shut)])])) : wait(this.reduced ? shut + 30 : shut * COVERED)]);
      if (!t.quick) window.clearTimeout(slow);
      // From here on only the film itself holds its pictures, and one that is not played none.
      this.kit?.releasePassages(passage || null);
      const open = Math.max(openAfter - (performance.now() - closing), 120);
      // Without the code (offline before it was cached) the maze is played here: a child never waits for ever.
      try {
        if (t.to === from) this.clearStage(true);
        else if (this.kit && art) this.enterWorld(this.kit, WORLDS[t.to], art);
      } catch (err) {
        console.error(err);
      }
      const there = this.world.id === t.to;
      if (passage && there && this.kit && this.roll(this.kit, passage, gap, closing + shut + 40)) return;
      // Whoever comes on stage waits until the view is open.
      const paintedAt = performance.now();
      this.stageFreeAt = this.time.now + open + part;
      this.castGoneAt = this.time.now + open + (this.reduced ? 0 : 100);
      if (t.quick) {
        this.stageEmpty = true;
        this.ctrl.arrive(there);
        // Nobody of the last screen is on this one: their room is needed.
        this.chars.releaseExcept(this.wantedAtlases());
        // At hand they are up at once; with a slow network the leaves stay shut a while rather than show an empty place.
        await Promise.race([this.coming.catch(() => undefined), wait(2500)]);
        window.clearTimeout(slow);
        const away = this.ui.travelCurtains('open', part, quick);
        this.curtainCall();
        this.ctrl.unveil();
        await away;
        this.ctrl.endTravel();
        return;
      }
      this.ctrl.arrive(there);
      const quest = this.ctrl.state.screen === 'intro';
      this.stageEmpty = quest;
      later(open - (performance.now() - paintedAt), () => {
        this.ui.travelCurtains('open', part);
        // (Another world is looked at before anybody comes; the jungle is where the child is at home.)
        if (quest) this.holdStage(part, there && t.to !== from ? hold : 0, gap);
        else this.ctrl.endTravel();
      });
    }).catch((err: unknown) => {
      // Whatever went wrong behind them, the curtains open and the buttons work.
      console.error(err);
      this.ui.travelCurtains('open', part);
      this.ctrl.arrive(this.world.id === t.to);
      this.ctrl.endTravel();
    });
  }

  /**
   * Behind the shut leaves the new place is ready. In front of it goes the film of him walking there
   * (giantPassage.ts), and the leaves part on that. What he steps into (water, grass, dust, leaves)
   * covers the picture and opens on the place itself, which is empty for a moment: `holdStage`. A tap
   * brings that at once, a turned screen the place. The GPU holds one of them at a time: Giganto's
   * own sheets go before his film comes, and the next friend's wait until its pictures are gone.
   * The leaves have come to rest at `shutAt` (performance.now): never parted before.
   * False: it could not be put up, and the short door is as good as ever.
   */
  private roll(kit: WorldKit, art: PassageArt, gap: number, shutAt: number): boolean {
    const still = this.reduced;
    const part = still ? 200 : 620;
    // The corner buttons are away while he walks: nothing is asked of the child.
    const filming = (on: boolean): void => void document.getElementById('ui')?.classList.toggle('filming', on);
    let landed = (): void => {};
    let quest = false;
    const film = new kit.PassageScene(art, {
      // His far foot sounds from behind the near one.
      step: (k) => {
        const [sound, gain] = k === kit.STEPS - 1 ? LAST_STEP[art.route.into] : k % 2 ? (['bum-far', 0.8] as const) : (['bum', k ? 0.62 : 0.5] as const);
        this.ctrl.sfx(sound, gain);
      },
      landing: (ms) => {
        this.skipHold = null;
        filming(false);
        this.scene.setVisible(true);
        this.stageFreeAt = this.castGoneAt = this.time.now + ms;
        if (!still) landed();
        if (quest) this.holdStage(ms, 300, gap);
        else this.ctrl.endTravel();
      },
      end: () => {
        this.film = null;
        this.scene.remove('passage');
      },
    }, still, this.bg.tintTopLeft);
    // `clearStage` has taken everybody off the stage: no sheet is in use.
    this.chars.releaseExcept([]);
    try {
      this.scene.add('passage', film, true);
    } catch (err) {
      console.error(err);
      this.scene.remove('passage');
      return false;
    }
    this.film = film;
    this.filmOver = new Promise((resolve) => {
      landed = resolve;
      // The still fades with all its pictures, and they go with it: a frame after `end`.
      film.events.once('destroy', () => resolve());
    });
    filming(true);
    try {
      this.ctrl.arrive(true);
    } catch (err) {
      // No maze: no film either, or the next friend would wait for its end for ever. `travel` does the rest.
      film.finish();
      throw err;
    }
    quest = this.ctrl.state.screen === 'intro';
    this.stageEmpty = quest;
    this.scene.setVisible(false);
    // One frame of it lies under the leaves before they move.
    this.game.events.once(Phaser.Core.Events.POST_RENDER, () => window.setTimeout(() => {
      this.ui.travelCurtains('open', part);
      // (A screen turned in between has ended it.)
      if (this.film !== film) return;
      film.start();
      this.skipHold = () => film.skip();
    }, Math.max(34, shutAt - performance.now())));
    return true;
  }

  /** The leaves part, and whoever is behind them is on the last of the way up: there as the place comes into sight. */
  private curtainCall(): void {
    this.stageEmpty = false;
    this.stageFreeAt = this.castGoneAt = this.time.now;
    this.arriveBy = this.time.now + QUICK.arrive;
    this.life?.greet();
    if (this.companion) this.introEntrance(this.companion);
    else if (!this.reduced) this.castEntrance();
  }

  /**
   * The curtains part on the new place with nobody in it: `hold` ms to look at
   * it, then the friend rises, and `gap` ms later the quest card comes. A tap
   * brings both at once (never under the parting leaves).
   */
  private holdStage(part: number, hold: number, gap: number): void {
    const clearAt = performance.now() + part;
    this.life?.greet();
    const friend = (): void => {
      if (!this.stageEmpty) return;
      this.stageEmpty = false;
      if (this.companion) this.introEntrance(this.companion);
    };
    const card = (): void => {
      this.skipHold = null;
      friend();
      this.ctrl.endTravel();
    };
    const timers = [window.setTimeout(friend, part + hold), window.setTimeout(card, part + hold + gap)];
    this.skipHold = () => {
      this.skipHold = null;
      timers.forEach((t) => window.clearTimeout(t));
      window.setTimeout(card, Math.max(0, clearAt - performance.now()));
    };
  }

  private async loadKit(): Promise<WorldKit | null> {
    return (this.kit ??= await importKit());
  }

  /** Pictures that were too slow at the door are asked for again; they come in with the next maze. */
  private fetchMissing(kit: WorldKit): void {
    const { short, world } = this;
    if (!short) return;
    void kit.loadWorldArt(world.id).then((art) => {
      if (this.short === short && kit.picturesIn(art) > kit.picturesIn(short.art)) short.fuller = art;
    });
  }

  /** Swap the place: everything of the last one goes at once (the curtains are shut), pictures and life included. */
  private enterWorld(kit: WorldKit, world: World, art: BoardImages): void {
    this.clearStage();
    const old = this.world;
    this.world = world;
    this.worldArt = world.id === 'jungle' ? null : art;
    // Before the new ones: the same world with more of its pictures keeps their names.
    const gone = old.id === 'jungle' ? [...this.textures.getTextureKeys().filter((k) => Object.values(JUNGLE_KEYS).some((j) => k.startsWith(`${j}-`))), ...Object.values(JUNGLE_KEYS), 'bg-jungle-hd'] : this.textures.getTextureKeys().filter((k) => k.startsWith(`w-${old.id}-`));
    for (const key of gone) if (this.textures.exists(key)) this.textures.remove(key);
    const drawn: ArtRole[] = ['backdrop', 'fern', 'monstera', 'banana'];
    // Only what the scene draws itself goes to the GPU (the jungle's board pictures are read back from there).
    for (const role of world.id === 'jungle' ? (Object.keys(JUNGLE_KEYS) as ArtRole[]) : drawn) {
      const key = this.artKey(role);
      const img = art[role];
      if (this.textures.exists(key)) continue;
      if (img) addPicture(this.textures, key, img);
      else if (drawn.includes(role)) addPicture(this.textures, key, role === 'backdrop' ? flatTexture(world.palette.path) : kit.tuftTexture(world));
    }
    this.bg.setTexture(this.artKey('backdrop'));
    this.bg.setScale(Math.max(this.vw / this.bg.width, this.vh / this.bg.height));
    this.short = kit.picturesIn(art) < Object.keys(world.files).length ? { art, fuller: null } : null;
    kit.releaseWorldArt([world.id]);
    this.sand.setParticleTint(world.dust);
    this.ambient.setWorld(world, this.flierKey(kit, world));
    this.rigs.release();
    this.followAmbient();
    this.life = this.liven(kit, world, art);
  }

  /** What lives in this world, and answers the child's line. */
  private liven(kit: WorldKit, world: World, art: BoardImages): WorldLife {
    return new kit.WorldLife({
      scene: this,
      vw: () => this.vw,
      vh: () => this.vh,
      reduced: () => this.reduced,
      layout: () => {
        const st = this.ctrl.state;
        return st.screen === 'play' || st.screen === 'reward' ? st.layout : null;
      },
      texture: (role, px) => {
        const key = `${this.artKey(role)}-${kit.stampPx(px)}`;
        if (!this.textures.exists(key)) addPicture(this.textures, key, kit.stampPicture(world, art[role], kit.stampPx(px)));
        return key;
      },
      depth: { wall: D.board + 1, glow: D.trail + 2, air: D.ambient },
    }, world);
  }

  /** The butterflies' picture in this world. */
  private flierKey(kit: WorldKit, world: World): string {
    if (!world.life.butterflies.moth) return 'fol-butterfly';
    const key = `w-${world.id}-moth`;
    if (!this.textures.exists(key)) addPicture(this.textures, key, kit.mothPicture(this.textures.get('fol-butterfly').getSourceImage() as ArtImage));
    return key;
  }

  /** Texture key of a picture of this world. */
  private artKey(role: ArtRole): string {
    return this.world.id === 'jungle' ? (JUNGLE_KEYS[role] ?? '__DEFAULT') : `w-${this.world.id}-${role}`;
  }

  /** Everything that belongs to the last maze or the welcome cast, gone at once; what lives in the world only when that goes too. */
  private clearStage(sameWorld = false): void {
    this.clearHint();
    this.cancelCelebration();
    this.clearPrints();
    this.solvedTrail = [];
    this.trailGfx.clear();
    this.friendAwayForCollection = false;
    this.zTimer?.remove();
    this.zTimer = null;
    this.repaintTimer?.remove();
    this.dropLeavingCast?.();
    this.castSerial++;
    for (const a of this.cast) a.destroy();
    for (const p of [...this.castPlants, ...this.companionPlants]) this.destroyPlant(p);
    this.cast = [];
    this.castPlants = [];
    this.companionPlants = [];
    this.ui.setCastRects([]);
    this.companionSerial++;
    this.companion?.destroy();
    this.companion = null;
    this.companionMoving = false;
    if (!sameWorld) {
      this.life?.destroy();
      this.life = null;
    }
    // The sharp backdrop is up already: nobody waits for the soft one to fade.
    const soft = this.sharpening?.texture.key;
    for (const o of [this.board, this.treasure, this.treasureGlow, this.sharpening]) {
      if (!o) continue;
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    this.treasureRig?.destroy();
    for (const key of [this.boardKey, soft]) if (key && key !== this.bg.texture.key && this.textures.exists(key)) this.textures.remove(key);
    this.board = this.treasure = this.treasureGlow = this.sharpening = null;
    this.treasureRig = null;
    this.boardKey = null;
  }

  private paintBoardTexture(): void {
    const { maze, layout } = this.ctrl.state;
    if (!maze || !layout) return;
    const painted = paintBoard(maze, this.world.board, this.boardImages(), layout.transform.pitch, this.dpr);
    const key = `board-${++this.boardSerial}`;
    addPicture(this.textures, key, painted.canvas);
    const prevKey = this.boardKey;
    const alpha = this.board ? this.board.alpha : 0;
    this.board?.destroy();
    if (prevKey && this.textures.exists(prevKey)) this.textures.remove(prevKey);
    this.board = this.add.image(0, 0, key).setOrigin(0, 0).setDepth(D.board).setAlpha(alpha);
    this.boardKey = key;
    this.board.setData('painted', painted);
    this.placeBoard();
    if (this.life) return this.life.addBoard(this.board, painted, maze);
    // The first maze of a visit: the code of what lives here comes while the quest is read.
    const { board, world } = this;
    void this.loadKit().then((kit) => {
      if (!kit || this.life || this.world !== world || this.board !== board) return;
      this.life = this.liven(kit, world, this.boardImages());
      this.life.addBoard(board, painted, maze);
    });
  }

  /** The pictures the board is painted from. */
  private boardImages(): BoardImages {
    if (this.worldArt) return this.worldArt;
    const out: BoardImages = {};
    if (this.ground) out.ground = this.ground;
    for (const role of Object.keys(JUNGLE_KEYS) as ArtRole[]) {
      const key = JUNGLE_KEYS[role] as string;
      if (this.textures.exists(key)) out[role] = this.textures.get(key).getSourceImage() as ArtImage;
    }
    return out;
  }

  private placeBoard(): void {
    const { layout } = this.ctrl.state;
    if (!this.board || !layout) return;
    const painted = this.board.getData('painted') as PaintedBoard;
    const p = toScreen(layout.transform, painted.origin);
    this.board.setPosition(p.x, p.y);
    this.board.setDisplaySize(painted.size.w * layout.transform.pitch, painted.size.h * layout.transform.pitch);
  }

  /**
   * Draw `stand` from its painted parts (rig.ts) for as long as it lives: the
   * camera stops drawing the still, the rig follows it. Not with reduced motion.
   */
  private follow(stand: Phaser.GameObjects.Image, id: string, kind: 'treasure' | 'flier' | 'plant'): void {
    if (!this.reduced) this.rigs.follow(stand, id, kind);
  }

  /** Butterflies and the framing plants (welcome cast, maze corner) follow their rigs. */
  private followAmbient(): void {
    // (A moth has no parts: its still flies itself.)
    if (!this.world.life.butterflies.moth) for (const img of this.ambient.flierImages()) this.follow(img, 'butterfly', 'flier');
    for (const p of [...this.castPlants, ...this.companionPlants]) this.follow(p, p.texture.key.replace(/^fol-/, ''), 'plant');
  }

  /**
   * Draw the treasure from its painted parts when it has them (and motion is
   * not reduced). The still image stays as the invisible stand-in that every
   * treasure motion animates; the rig follows it (rig.ts). `takeOver`: the still
   * has been on show, so the parts come in over it and the change is not seen.
   */
  private refreshTreasureRig(takeOver = false): void {
    this.treasureRig?.destroy();
    this.treasureRig = null;
    const stand = this.treasure;
    const session = this.ctrl.state.session;
    if (!stand || !session) return;
    stand.cameraFilter = 0;
    const asset = rigFor(session.treasureId);
    // No rig until the still (its stand-in's size) and the parts are here. A find that began on
    // the still ends on it: parts that land in the middle would start the show again.
    if (!asset || this.reduced || !this.textures.exists(asset.atlas) || stand.texture.key === '__DEFAULT' || this.celebration?.found) return;
    const rig = new PartRig(this, session.treasureId, asset, stand.depth);
    this.treasureRig = rig;
    const hideStill = (): void => {
      if (this.treasureRig === rig) this.cameras.main.ignore(stand);
    };
    if (takeOver) {
      rig.shown = 0;
      this.tweens.add({ targets: rig, shown: 1, duration: 200, onComplete: hideStill });
    } else hideStill();
    rig.sync(stand, this.time.now);
  }

  /** The treasure's still texture, or Phaser's empty one while it is still on its way. */
  private stillKey(id: TreasureId): string {
    return this.textures.exists(`tr-${id}`) ? `tr-${id}` : '__DEFAULT';
  }

  /**
   * Free the stills and parts of earlier mazes' treasures (GPU memory, PRD §9): this maze's
   * treasure stays, and so does whatever a live object still draws (a flight to the collection).
   */
  private releaseTreasures(keep: TreasureId): void {
    // A flight that was cut short: its rig goes now, not on the next frame.
    this.rigs.sync(this.time.now);
    const kept = [`tr-${keep}`, rigFor(keep)?.atlas];
    const drawn = new Set(this.children.list.flatMap((o) => (o instanceof Phaser.GameObjects.Container ? o.list : [o])).map((o) => (o as Phaser.GameObjects.Image).texture?.key));
    for (const key of this.textures.getTextureKeys()) {
      if (isTreasureArt(key) && !kept.includes(key) && !drawn.has(key)) this.textures.remove(key);
    }
  }

  /** Fetch a treasure's still and its painted parts, whatever is not here yet; `arrived` is called for each. */
  private loadTreasure(id: TreasureId, arrived: () => void): void {
    const fetch = (key: string, add: () => void): void => {
      if (this.textures.exists(key)) return;
      this.textures.once(`addtexture-${key}`, arrived);
      // A second request for the same picture while it loads only waits for it.
      if (this.artLoading.has(key)) return;
      this.artLoading.add(key);
      this.textures.once(`addtexture-${key}`, () => this.artLoading.delete(key));
      add();
    };
    const still = ASSETS.treasures[id];
    const parts = rigFor(id)?.atlas;
    const ready = this.nextTreasure?.id === id ? this.nextTreasure.img : null;
    if (still) fetch(`tr-${id}`, () => (ready ? addPicture(this.textures, `tr-${id}`, ready) : this.load.image(`tr-${id}`, assetUrl(still.image))));
    if (parts) fetch(parts, () => this.loadRigAtlas(parts));
    if (this.load.list.size && !this.load.isLoading()) this.load.start();
  }

  private loadRigAtlas(key: string): void {
    const json = ASSETS.rigs?.atlases[key]?.atlas;
    if (json) this.load.multiatlas(key, assetUrl(json), assetUrl(json.slice(0, json.lastIndexOf('/') + 1)));
  }

  private placeTreasure(): void {
    const { maze, layout } = this.ctrl.state;
    if (!this.treasure || !this.treasureGlow || !maze || !layout) return;
    const waiting = this.treasure.texture.key === '__DEFAULT';
    this.tweens.killTweensOf(this.treasure);
    const c = toScreen(layout.transform, maze.goal.center);
    // Slightly narrower than a corridor so the treasure sits inside its clearing.
    const size = layout.transform.pitch * 0.62;
    const img = this.treasure;
    img.setPosition(c.x, c.y).setAngle(0);
    img.setScale(size / Math.max(img.width, img.height));
    img.setData('baseScale', img.scaleX).setData('baseY', c.y);
    this.treasureGlow.setPosition(c.x, c.y).setDisplaySize(size * 1.9, size * 1.9);
    img.setVisible(!this.treasureFlown && !waiting);
    this.treasureGlow.setVisible(!this.treasureFlown && !waiting);
    if (!this.reduced && !this.treasureFlown && !waiting) {
      this.tweens.add({ targets: img, y: c.y - layout.transform.pitch * 0.035, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
  }

  private createCompanionPlants(): void {
    for (const p of this.companionPlants) this.destroyPlant(p);
    this.companionPlants = [
      this.add.image(0, 0, this.artKey('fern')).setOrigin(0.5, 1).setDepth(D.foreground),
      // Outside the jungle every other bush shows the world's third plant (there it is the welcome cast's).
      this.add.image(0, 0, this.artKey(this.world.id !== 'jungle' && this.visitMazes % 2 ? 'banana' : 'monstera')).setOrigin(0.5, 1).setDepth(D.foreground),
    ];
    this.followAmbient();
  }

  /** Place the companion in its reserved corner (or the intro pose). */
  private placeCompanion(animate: boolean): void {
    const actor = this.companion;
    const { layout, session } = this.ctrl.state;
    if (!actor || !layout || !session) return;
    const screen = this.ctrl.state.screen;
    const intro = screen === 'intro';
    let x: number;
    let scale: number;
    if (intro) {
      // Intro pose: the exact frame rect, laid out by the painted area.
      const box = introCharacterRect(this.vw, this.vh, friendFrame(actor.id));
      scale = box.h / actor.frameHeight;
      x = box.x;
      this.setOriginKeepingPlace(actor.sprite, 0);
    } else {
      // Corner: the layout gives the exact frame rect (size, Giganto's bleed).
      const r = layout.character;
      scale = r.h / actor.frameHeight;
      x = r.x;
      this.setOriginKeepingPlace(actor.sprite, 0);
    }
    const box = intro ? introCharacterRect(this.vw, this.vh, friendFrame(actor.id)) : layout.character;
    // The faded waist cut rests below the screen edge; in the big quest pose
    // deeper (8 % of her height), so no stretch or toolbar can show it.
    const y = this.vh + baseHidden(actor.id, box.h) + (intro ? Math.round(box.h * 0.05) : 0);
    this.ui.setCompanionRect(intro || screen === 'welcome' ? null : layout.character);
    actor.sprite.setData('baseScale', scale).setData('restY', y);
    this.tweens.killTweensOf(actor.sprite);
    // While she is ducked behind her bush (a move between places), she stays
    // hidden below the edge: whoever calls this only updates where she will pop up.
    const hiddenY = y + actor.frameHeight * scale;
    if (animate && !this.reduced) {
      this.tweens.add({ targets: actor.sprite, x, y, scale, alpha: 1, duration: 650, ease: 'Cubic.easeInOut' });
    } else {
      actor.sprite.setPosition(x, this.companionMoving ? hiddenY : y).setScale(scale).setAlpha(1);
    }
    // Her bush: the fern and the monstera go wherever she goes, scaled to her,
    // and hide the bust's cut line, outside the face area.
    const [fern, leaf] = this.companionPlants;
    if (fern && leaf) {
      const inward = layout.corner === 'right' ? -1 : 1;
      const fw = Math.max(70, box.w * 0.5);
      const outer = intro ? box.x + box.w * 0.12 : layout.corner === 'right' ? this.vw : 0;
      fern.setScale(fw / fern.width).setPosition(outer + inward * fw * 0.32, this.vh + fw * 0.12).setFlipX(layout.corner === 'right');
      leaf.setScale((box.w * 0.42) / leaf.width).setPosition(box.x + box.w / 2 + inward * box.w * 0.42, this.vh + box.w * 0.14).setFlipX(layout.corner === 'left').setAngle(inward * -8);
      // Never over her face: a little to the side first, then lower (plantClearOfFace).
      const face = faceRect(actor.id, { x: box.x, y: y - box.h, w: box.w, h: box.h });
      for (const p of [fern, leaf]) {
        const { dx, dy } = plantClearOfFace({ x: p.x, bottom: p.y, w: Math.abs(p.displayWidth), h: Math.abs(p.displayHeight) }, face, box.w * 0.12);
        p.setPosition(p.x + dx, p.y + dy);
      }
      // The breeze (ambient.ts) moves them around their resting angles.
      fern.setData('baseAngle', 0).setData('restAngle', 0).setData('flex', 1.1).setData('restScale', fern.scaleY);
      leaf.setData('baseAngle', inward * -8).setData('restAngle', inward * -8).setData('flex', 1.4).setData('restScale', leaf.scaleY);
      for (const p of this.companionPlants) {
        if (!p.getData('growing')) p.setVisible(!this.companionMoving);
      }
    }
  }

  /** A friend who has sunk out of sight is gone; her atlases can go now (none is released while in use). */
  private leaveStage(actor: CharacterActor): void {
    actor.destroy();
    this.scheduleRelease(100);
  }

  /** From the second maze of a visit on, every passage runs at PASSAGE_PACE (shorter). */
  private pace(): number {
    return this.visitMazes > 1 ? PASSAGE_PACE : 1;
  }

  /** How long a friend takes to sink out of sight (settle squash + descent). */
  private sinkMs(actor: CharacterActor): number {
    return (SINK_SETTLE.ms + passageOf(actor.id).sinkMs) * this.pace();
  }

  /** When a bush that leaves with her is gone (it follows 90 ms after her descent starts). */
  private plantsOutMs(): number {
    return (SINK_SETTLE.ms + 90 + 260) * this.pace();
  }

  /** A plant's own motion tween (growing, swaying), stopped when another takes over. */
  private stopPlant(p: Phaser.GameObjects.Image): void {
    this.tweens.killTweensOf(p);
    for (const k of ['motion', 'swayTween']) {
      (p.getData(k) as Phaser.Tweens.Tween | undefined)?.remove();
      p.setData(k, undefined);
    }
    p.setData('sway', 0);
  }

  private destroyPlant(p: Phaser.GameObjects.Image): void {
    this.stopPlant(p);
    p.destroy();
  }

  /**
   * Her bush parts: it grows up from the root on a spring (ζ 0.65, 2 Hz) with
   * a ±4° swing that hands over to the breeze (decision 11: the bush leads,
   * she follows BUSH_LEAD later).
   */
  private growPlants(plants: Phaser.GameObjects.Image[], delay = 0): void {
    const pace = this.pace();
    plants.forEach((p, i) => {
      const s = (p.getData('restScale') as number | undefined) ?? Math.abs(p.scaleY);
      const sign = Math.sign(p.scaleX) || 1;
      const rest = (p.getData('restAngle') as number | undefined) ?? (p.getData('baseAngle') as number | undefined) ?? 0;
      p.setData('restAngle', rest);
      this.stopPlant(p);
      if (this.reduced) {
        p.setScale(sign * s, s).setVisible(true).setData('baseAngle', rest).setData('growing', false);
        return;
      }
      p.setData('growing', true).setVisible(true).setScale(sign * s * 0.7, s * 0.2);
      const k = { t: 0 };
      const duration = 700 * pace;
      p.setData(
        'motion',
        this.tweens.add({
          targets: k,
          t: 1,
          delay: delay + i * 90 * pace,
          duration,
          onUpdate: () => {
            const ms = k.t * duration;
            const g = spring(ms / 1000, 0.65, 2 / pace);
            p.setScale(sign * s * (0.7 + 0.3 * g), s * (0.2 + 0.8 * g));
            const sway = (p.getData('sway') as number | undefined) ?? 0;
            p.setData('baseAngle', rest + sway + 4 * Math.sin(ms / (70 * pace)) * Math.exp(-ms / (170 * pace)) * (i % 2 ? -1 : 1));
          },
          onComplete: () => {
            p.setScale(sign * s, s).setData('baseAngle', rest + ((p.getData('sway') as number | undefined) ?? 0)).setData('growing', false).setData('motion', undefined);
          },
        }),
      );
    });
  }

  /** Follow-through: as she arrives, her bush sways once away from her (3°) and settles into the breeze. */
  private swayPlants(plants: Phaser.GameObjects.Image[], sprite: Phaser.GameObjects.Sprite): void {
    if (this.reduced || !sprite.active) return;
    const b = sprite.getBounds();
    for (const p of plants) {
      // Only the bush at her own feet, and only one sway at a time.
      if (!p.active || !p.visible || p.getData('swayTween')) continue;
      if (p.x < b.left - b.width * 0.3 || p.x > b.right + b.width * 0.3) continue;
      const rest = (p.getData('restAngle') as number | undefined) ?? 0;
      const away = p.x < b.centerX ? -1 : 1;
      const k = { t: 0 };
      // While the bush is still growing, its growth adds this sway to its own swing.
      const apply = (v: number): void => {
        p.setData('sway', v);
        if (!p.getData('growing')) p.setData('baseAngle', rest + v);
      };
      p.setData(
        'swayTween',
        this.tweens.add({
          targets: k,
          t: 1,
          duration: 450 * this.pace(),
          onUpdate: () => apply(away * 3 * Math.sin(Math.PI * k.t) * (1 - k.t)),
          onComplete: () => {
            apply(0);
            p.setData('swayTween', undefined);
          },
        }),
      );
    }
  }

  /** The bush closes over her: it starts 90 ms after her descent and goes down to 35 % (260 ms, ease-in). */
  private duckPlants(plants: Phaser.GameObjects.Image[], delay = (SINK_SETTLE.ms + 90) * this.pace()): void {
    for (const p of plants) {
      const s = (p.getData('restScale') as number | undefined) ?? Math.abs(p.scaleY);
      this.stopPlant(p);
      if (this.reduced) {
        p.setVisible(false);
        continue;
      }
      p.setData('growing', true);
      this.tweens.add({ targets: p, scaleY: s * 0.35, delay, duration: 260 * this.pace(), ease: 'Quad.easeIn', onComplete: () => p.setVisible(false).setData('growing', false) });
    }
  }

  /**
   * A friend never fades, cross-fades or changes size on screen: she sinks
   * below the edge (a 2.5 % settle squash, then down, ease-in, slower for the
   * bigger, calmer friends: passageOf), and `then` runs once she is hidden.
   */
  private duckCompanion(actor: CharacterActor, then: () => void): void {
    const s = actor.sprite;
    // A pop still waiting for its beat is called off (e.g. the collection closed
    // into the next quest: she must not rise for a moment and vanish again).
    (s.getData('popTimer') as Phaser.Time.TimerEvent | undefined)?.remove();
    this.tweens.killTweensOf(s);
    if (this.reduced) {
      s.setY(this.vh + s.displayHeight + 4);
      then();
      return;
    }
    const base = (s.getData('baseScale') as number | undefined) ?? s.scaleY;
    const sign = Math.sign(s.scaleX) || 1;
    const pace = this.pace();
    const d = SINK_SETTLE.depth;
    this.tweens.chain({
      targets: s,
      tweens: [
        { scaleX: sign * base * (1 + d * 0.6), scaleY: base * (1 - d), duration: SINK_SETTLE.ms * pace, ease: 'Sine.easeOut' },
        { y: this.vh + base * actor.frameHeight + 4, scaleX: sign * base, scaleY: base, duration: passageOf(actor.id).sinkMs * pace, ease: 'Quad.easeIn' },
      ],
      onComplete: then,
    });
  }

  private arrivalOf(actor: CharacterActor): { pass: Passage; freq: number; ms: number } {
    const pass = passageOf(actor.id);
    const freq = (actor.currentTier === 'stage' ? pass.stageHz : pass.cornerHz) / this.pace();
    return { pass, freq, ms: pinnedPopUp(pass.zeta, freq, pass.amount).arrival };
  }

  /**
   * She rises where `placeCompanion` put her, base pinned (motion.ts), on her
   * own spring (passageOf: tier and temperament). Returns when she arrives
   * (ms from now); her bush then sways once (`plants`).
   */
  private popCompanion(actor: CharacterActor, delay = 0, plants?: Phaser.GameObjects.Image[]): number {
    const s = actor.sprite;
    const restY = (s.getData('restY') as number | undefined) ?? s.y;
    const scale = (s.getData('baseScale') as number | undefined) ?? s.scaleY;
    this.tweens.killTweensOf(s);
    (s.getData('popTimer') as Phaser.Time.TimerEvent | undefined)?.remove();
    s.setAlpha(1);
    if (this.reduced) {
      s.setY(restY).setScale(scale);
      return 0;
    }
    const { pass, freq, ms: arrival } = this.arrivalOf(actor);
    const ahead = Math.max(0, -delay);
    // Fully below the edge until she goes (the pop starts from where she is).
    s.setScale(scale).setY(restY + scale * actor.frameHeight + 4);
    s.setData(
      'popTimer',
      this.time.delayedCall(Math.max(0, delay), () => {
        if (!s.active) return;
        popUp(this, s, { restY, scale, zeta: pass.zeta, freq, amount: pass.amount, ahead });
        if (plants) this.time.delayedCall(arrival - ahead, () => this.swayPlants(plants, s));
      }),
    );
    return delay + arrival;
  }

  /** Her bush parts, and BUSH_LEAD later she rises through it. Returns when she arrives (ms from now). */
  private riseCompanion(actor: CharacterActor, plants: Phaser.GameObjects.Image[], delay = 0): number {
    this.growPlants(plants, delay);
    return this.popCompanion(actor, delay + (this.reduced ? 0 : BUSH_LEAD * this.pace()), plants);
  }

  /** She stands at her resting place (not rising, sinking or waiting below the edge). */
  private atRest(sprite: Phaser.GameObjects.Sprite): boolean {
    const restY = sprite.getData('restY') as number | undefined;
    const timer = sprite.getData('popTimer') as Phaser.Time.TimerEvent | undefined;
    if (timer && timer.getProgress() < 1) return false;
    // Below her place means rising, sinking or hidden (a hop goes above it and has its own guard).
    return restY === undefined || sprite.y <= restY + 2;
  }

  /** Immediate tactile answer to a tap on the friend: a tiny squash and stretch. */
  private boop(sprite: Phaser.GameObjects.Sprite | undefined): void {
    if (!sprite || this.reduced || !this.atRest(sprite)) return;
    const base = (sprite.getData('baseScale') as number | undefined) ?? sprite.scaleX;
    const restY = sprite.getData('restY') as number | undefined;
    this.tweens.killTweensOf(sprite);
    sprite.setScale(base);
    if (restY !== undefined) sprite.setY(restY);
    this.tweens.chain({
      targets: sprite,
      tweens: [
        { scaleX: base * 1.04, scaleY: base * 0.96, duration: 90, ease: 'Sine.easeOut' },
        { scaleX: base * 0.98, scaleY: base * 1.05, duration: 120, ease: 'Sine.easeInOut' },
        { scaleX: base, scaleY: base, duration: 160, ease: 'Back.easeOut' },
      ],
    });
  }

  // ---------------------------------------------------------------------------
  // Screens

  /** The first screen's place or the mazes' ground: they change behind shut leaves. */
  private putPlace(): void {
    const { screen, opening, openingPlan } = this.ctrl.state;
    if (screen !== 'welcome' && screen !== 'loading') this.place.put('ground');
    // Behind the opening's own jungle there is nothing, until its last leaves bring the place in.
    else this.place.put((opening ?? (screen === 'loading' ? openingPlan : null)) === 'hill' ? 'nothing' : 'falls');
  }

  private applyScreen(): void {
    const screen = this.ctrl.state.screen;
    const from = this.shownScreen;
    if (screen === from) return;
    this.shownScreen = screen;
    this.putPlace();
    const boardVisible = screen === 'play' || screen === 'reward';
    // Home from a maze: the cast rises again (the first welcome has the opening instead).
    this.castRise = screen === 'welcome' && (from === 'intro' || from === 'play' || from === 'reward');
    if (screen === 'welcome') this.visitMazes = 0;
    this.setCastVisible(screen === 'welcome');
    this.scheduleRelease(900);

    if (screen === 'welcome' || screen === 'loading') {
      this.ui.setCompanionRect(null);
      this.fade(this.board, 0);
      for (const o of [this.treasure, this.treasureGlow]) this.fade(o, 0);
      // The host leaves the stage; "Graj dalej" rebuilds it, so its atlases can go.
      this.companionSerial++;
      const host = this.companion;
      this.companion = null;
      if (host) this.duckCompanion(host, () => this.leaveStage(host));
      this.companionMoving = false;
      this.duckPlants(this.companionPlants);
      this.trailGfx.setVisible(false);
      this.marker.setVisible(false);
      this.markerGlow.setVisible(false);
      this.ring.setVisible(false);
      // A way fetched during Giganto's maze is not walked from here.
      this.kit?.releasePassages();
      if (screen === 'welcome') this.time.delayedCall(1000, () => this.fetchAhead());
      return;
    }

    if (screen === 'intro') {
      this.board?.setAlpha(0);
      this.treasure?.setAlpha(0);
      this.treasureGlow?.setAlpha(0);
      this.trailGfx.setVisible(false);
      this.marker.setVisible(false);
      this.markerGlow.setVisible(false);
      this.ring.setVisible(false);
      if (this.companion) this.introEntrance(this.companion);
      this.time.delayedCall(1200, () => this.keepAtHand());
      return;
    }

    if (boardVisible) {
      const revealing = from === 'intro';
      this.ensureCompanionCorner();
      if (revealing && this.companion && !this.reduced) this.moveToCorner(this.companion);
      else {
        if (this.companion) this.toCornerTier(this.companion);
        this.companionMoving = false;
        this.placeCompanion(false);
        for (const p of this.companionPlants) p.setVisible(true);
      }
      this.trailGfx.setVisible(true);
      // (Behind the leaves of a quick way it simply stands there.)
      const dur = this.ctrl.state.travel?.quick ? 0 : this.reduced ? 150 : revealing ? 520 : 300;
      // The stage chest loads once a maze is up (never before first play).
      this.time.delayedCall(1500, () => this.loadStageChest());
      if (revealing && !this.reduced && this.board) {
        this.revealFromTreasure();
        this.drawTrail();
        this.updateHandDemo();
        return;
      }
      this.fade(this.board, 1, dur);
      if (!this.treasureFlown && this.treasure?.texture.key !== '__DEFAULT') {
        for (const o of [this.treasure, this.treasureGlow]) {
          if (!o) continue;
          o.setVisible(true);
          if (revealing && !this.reduced && o === this.treasure) {
            const base = o.getData('baseScale') as number;
            o.setAlpha(1).setScale(base * 0.2);
            this.tweens.add({ targets: o, scale: base, duration: 520, delay: 320, ease: 'Back.easeOut' });
          } else this.fade(o, o === this.treasureGlow ? 0.75 : 1, dur);
        }
      }
      this.drawTrail();
      this.updateHandDemo();
    }
  }

  /**
   * "Szukajmy!" (TRAILER_POLISH.md §2.7): the quest card's treasure hops off
   * the card into its clearing, and the maze grows outward from where it lands
   * (a soft disc masks the board for about half a second, then the filter goes).
   */
  private revealFromTreasure(): void {
    const { maze, layout } = this.ctrl.state;
    const board = this.board;
    const img = this.treasure;
    if (!board || !maze || !layout) return;
    const c = toScreen(layout.transform, maze.goal.center);
    const card = this.ui.rectOf('quest-treasure');
    const serial = this.boardSerial;
    const FLY = 440;
    const land = card ? 120 + FLY : 0;
    // The treasure: from the card (where the child saw it) to the clearing. A still that has not
    // arrived yet skips the flight; it appears in its clearing when it comes (placeTreasure).
    if (img && this.treasureGlow && !this.treasureFlown && img.texture.key !== '__DEFAULT') {
      const base = img.getData('baseScale') as number;
      this.tweens.killTweensOf(img);
      this.treasureGlow.setVisible(true).setAlpha(0);
      img.setVisible(true).setAlpha(1);
      if (card) {
        const from = { x: card.x + card.width / 2, y: card.y + card.height / 2 };
        const startScale = (Math.max(card.width, card.height) / Math.max(img.width, img.height)) * 1.08;
        img.setPosition(from.x, from.y - 8).setScale(startScale).setAngle(0);
        const k = { t: 0 };
        const peak = Math.min(from.y, c.y) - layout.transform.pitch * 1.2;
        this.tweens.add({
          targets: k,
          t: 1,
          delay: 120,
          duration: FLY,
          ease: 'Sine.easeInOut',
          onUpdate: () => {
            const t = k.t;
            const x = Phaser.Math.Linear(from.x, c.x, t);
            // One arc: a quadratic through a point above both ends.
            const y = (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * peak + t * t * c.y;
            img.setPosition(x, y).setScale(Phaser.Math.Linear(startScale, base, t));
          },
          onComplete: () => {
            if (img !== this.treasure) return;
            img.setPosition(c.x, c.y);
            this.sand.explode(4, c.x, c.y + layout.transform.pitch * 0.2);
            // Lands: a squash and a spring back (no bounce on opacity).
            const q = { t: 0 };
            this.tweens.add({
              targets: q,
              t: 1,
              duration: 420,
              onUpdate: () => {
                const g = spring(q.t * 0.42, 0.5, 3);
                const sq = 0.12 * (1 - g);
                img.setScale(base * (1 + sq), base * (1 - sq));
              },
              onComplete: () => {
                if (img === this.treasure) this.placeTreasure();
              },
            });
          },
        });
      } else {
        img.setScale(base * 0.2);
        this.tweens.add({ targets: img, scale: base, duration: 520, delay: 320, ease: 'Back.easeOut', onComplete: () => img === this.treasure && this.placeTreasure() });
      }
      this.tweens.add({ targets: this.treasureGlow, alpha: 0.75, delay: land, duration: 300 });
    }
    // The board grows out of the clearing where the treasure lands: a spring
    // scale about that point (ζ 0.62), with only a short opacity helper.
    // (A soft-disc mask filter showed nothing on the board in Phaser 4.2.1.)
    board.setAlpha(0);
    // The golden entrance and the demo hand arrive once the maze has grown.
    this.revealUntil = this.time.now + land + 520;
    this.time.delayedCall(land + 540, () => {
      if (serial !== this.boardSerial) return;
      this.drawTrail();
      this.updateHandDemo();
    });
    const painted = board.getData('painted') as PaintedBoard;
    const o = toScreen(layout.transform, painted.origin);
    const fullW = painted.size.w * layout.transform.pitch;
    const fullH = painted.size.h * layout.transform.pitch;
    const at = (k: number): void => {
      board.setDisplaySize(fullW * k, fullH * k).setPosition(c.x + (o.x - c.x) * k, c.y + (o.y - c.y) * k);
    };
    at(0.7);
    const g = { t: 0 };
    this.tweens.add({ targets: board, alpha: 1, delay: Math.max(0, land - 60), duration: 180, ease: 'Sine.easeOut' });
    this.tweens.add({
      targets: g,
      t: 1,
      delay: Math.max(0, land - 60),
      duration: 640,
      onUpdate: () => {
        if (serial !== this.boardSerial || board !== this.board) return;
        at(0.7 + 0.3 * spring(g.t * 0.64, 0.62, 2.1));
      },
      onComplete: () => {
        if (serial === this.boardSerial && board === this.board) this.placeBoard();
      },
    });
  }

  private fade(o: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite | null | undefined, alpha: number, duration = 260): void {
    if (!o) return;
    this.tweens.killTweensOf(o);
    if (this.reduced || duration <= 0) {
      o.setAlpha(alpha);
      return;
    }
    this.tweens.add({ targets: o, alpha, duration, ease: 'Sine.easeInOut' });
  }

  // ---------------------------------------------------------------------------
  // Welcome cast

  /**
   * The welcome cast exists only on the welcome screen: elsewhere it is
   * destroyed so its atlases can be released (GPU budget).
   */
  private setCastVisible(visible: boolean): void {
    if (!visible) {
      this.castSerial++;
      const leaving = this.cast;
      const plants = this.castPlants;
      this.cast = [];
      this.castPlants = [];
      this.ui.setCastRects([]);
      if (!leaving.length) return;
      if (this.reduced || this.opening) {
        for (const a of leaving) a.destroy();
        for (const p of plants) this.destroyPlant(p);
        return;
      }
      // Decision 11: the cast sinks back into its bushes from the middle outward,
      // 50 ms apart (Giganto, the slowest, with the outermost); the quest's host
      // parts her bush as the last of them goes down, and rises once they are gone.
      this.castLeaving = leaving;
      const mid = (leaving.length - 1) / 2;
      let end = 0;
      leaving.forEach((a, i) => {
        const at = Math.ceil(Math.abs(i - mid)) * 50;
        end = Math.max(end, at + this.sinkMs(a));
        this.time.delayedCall(at, () => a.sprite.active && this.duckCompanion(a, () => a.destroy()));
      });
      this.duckPlants(plants, SINK_SETTLE.ms + 90);
      const gone = Math.max(end, this.plantsOutMs()) + 40;
      this.castGoneAt = this.time.now + gone;
      let dropped = false;
      const drop = (): void => {
        if (dropped) return;
        dropped = true;
        for (const a of leaving) a.destroy();
        for (const p of plants) this.destroyPlant(p);
        if (this.castLeaving === leaving) this.castLeaving = [];
        if (this.dropLeavingCast === drop) this.dropLeavingCast = null;
        this.scheduleRelease(100);
      };
      this.dropLeavingCast = drop;
      this.time.delayedCall(gone, drop);
      this.stageFreeAt = Math.max(this.stageFreeAt, this.time.now + end - BUSH_LEAD);
      return;
    }
    if (this.cast.length) {
      this.placeCast();
      return;
    }
    const serial = ++this.castSerial;
    this.coming = this.chars.ensure(CAST_ORDER.map((id) => [id, 'idle'] as const)).then(() => {
      if (serial !== this.castSerial || this.ctrl.state.screen !== 'welcome') return;
      this.createCast();
      this.placeCast();
      if (this.ctrl.state.opening && !this.opening) this.startOpening();
      else if (this.castRise && !this.reduced) this.castEntrance();
      this.castRise = false;
    });
  }

  /**
   * Home again (decision 11): the seam plants part from left to right, 60 ms
   * apart, and the friends rise through them 110 ms apart on their corner
   * springs; Giganto, flush left, starts first and, slowest, arrives last.
   */
  private castEntrance(): void {
    if (this.stageEmpty) return;
    // Behind parting leaves: from the middle outward, as they are uncovered.
    if (this.arriveBy > this.time.now) {
      const mid = (this.cast.length - 1) / 2;
      this.cast.forEach((a, i) => this.popCompanion(a, this.arriveBy + Math.abs(i - mid) * QUICK.beat - this.time.now - this.arrivalOf(a).ms, this.castPlants));
      return;
    }
    // Home again before the last cast had sunk: they go down first (never two of a friend).
    const wait = Math.max(0, this.castGoneAt - this.time.now);
    this.castPlants.forEach((p, i) => this.growPlants([p], wait + 300 + i * 60));
    this.cast.forEach((a, i) => this.popCompanion(a, wait + 420 + i * 110, this.castPlants));
  }

  private createCast(): void {
    for (const id of CAST_ORDER) {
      const a = new CharacterActor(this, id, this.reduced, this.chars, 'corner', 'idle');
      a.sprite.setDepth(D.companion);
      a.onPuff = (share) => !this.reduced && stir(this, this.castPlants, a.sprite, share);
      a.leaves = () => leavesBeside(a.sprite, this.castPlants);
      this.cast.push(a);
    }
    const plants = ['fern', 'banana-plant', 'monstera', 'fern', 'banana-plant', 'monstera'];
    this.castPlants = plants.map((n) => this.add.image(0, 0, `fol-${n}`).setOrigin(0.5, 1).setDepth(D.foreground));
    this.followAmbient();
  }

  private castSlots(): Rect[] {
    return castSlots(
      this.vw,
      this.vh,
      this.cast.map((a) => ({ aspect: a.frameWidth / a.frameHeight, scale: CAST_SCALE[a.id], flushLeft: a.id === 'giganto' })),
    );
  }

  private castRects(): Array<{ id: CharacterId; rect: Rect }> {
    const slots = this.castSlots();
    return this.cast.map((a, i) => ({ id: a.id, rect: slots[i] as Rect }));
  }

  private placeCast(): void {
    if (this.cast.length === 0) return;
    const slots = this.castSlots();
    this.cast.forEach((a, i) => {
      const box = slots[i] as Rect;
      const scale = box.h / a.frameHeight;
      const y = this.vh + baseHidden(a.id, box.h);
      a.sprite.setOrigin(0, 1);
      a.sprite.setPosition(box.x, y).setScale(scale).setAlpha(1);
      a.sprite.setData('baseScale', scale).setData('restY', y);
    });
    // Plants stand in the seams between friends and at the ends, sized to the
    // friends (not to Giganto) and low enough to cover bodies, never faces.
    const friendH = slots.slice(1).reduce((a, r) => a + r.h, 0) / Math.max(1, slots.length - 1);
    const seams = [slots[0] ? slots[0].x + slots[0].w * 0.55 : 0];
    for (let i = 1; i < slots.length; i++) {
      const a = slots[i - 1] as Rect;
      const b = slots[i] as Rect;
      seams.push((a.x + a.w + b.x) / 2);
    }
    const lastSlot = slots[slots.length - 1];
    seams.push(lastSlot ? Math.min(this.vw, lastSlot.x + lastSlot.w) : this.vw);
    this.castPlants.forEach((p, i) => {
      const w = Math.max(80, friendH * 0.5);
      p.setScale(w / p.width);
      p.setPosition(seams[i % seams.length] as number, this.vh + w * 0.32);
      p.setFlipX(i % 2 === 1);
      p.setData('baseAngle', 0).setData('restAngle', 0).setData('flex', 0.9 + (i % 3) * 0.25);
      // Never over a face: a seam plant goes lower where it would reach one.
      let dy = 0;
      this.cast.forEach((a, k) => {
        const r = slots[k] as Rect;
        const face = faceRect(a.id, { x: r.x, y: this.vh + baseHidden(a.id, r.h) - r.h, w: r.w, h: r.h });
        dy = Math.max(dy, plantClearOfFace({ x: p.x, bottom: p.y, w: Math.abs(p.displayWidth), h: Math.abs(p.displayHeight) }, face, 0).dy);
      });
      p.setY(p.y + dy);
    });
    this.ui.setCastRects(this.castRects());
  }

  // ---------------------------------------------------------------------------
  // Opening animation

  private startOpening(): void {
    const mode = this.ctrl.state.opening;
    if (!mode || this.opening) return;
    const host: OpeningHost = {
      scene: this,
      vw: () => this.vw,
      vh: () => this.vh,
      cast: () => this.cast,
      castSlots: () => this.castSlots(),
      step: (step, ms) => this.ui.openingStep(step, ms),
      plants: () => this.castPlants,
      depth: { popup: D.companion - 1, shafts: D.foreground + 2 },
      done: () => {
        this.opening = null;
        this.ctrl.finishOpening();
        void this.ui.prepareCurtains();
        this.time.delayedCall(1000, () => this.fetchAhead());
      },
    };
    if (mode === 'hill' || mode === 'hill-return') {
      const greeter = this.ctrl.prepareOpening();
      this.opening = new HillOpening(
        {
          ...host,
          backdrop: () => this.place.backdrop,
          rest: () => this.place.rest,
          bring: () => this.place.put('falls'),
          leaves: (poses, held) => this.ui.openingLeaves(poses, held),
          ambience: (level, ms) => this.ctrl.audio.setAmbience(level, ms),
          // A frame carries the time it began at; its code runs a little later, and sound keeps the real time.
          music: (t) => this.ctrl.hillMusic(mode, t + performance.now() - this.time.now),
          bed: (ms, cut) => this.ctrl.welcomeBed(ms, cut),
          rustle: (gain) => this.ctrl.rustle(gain),
          rumble: (gain) => this.ctrl.rumble(gain),
          hello: () => this.ctrl.openingHello(greeter),
        },
        mode,
      );
    } else this.opening = new FadeOpening(host);
    this.opening.start();
  }

  // ---------------------------------------------------------------------------
  // Character atlases and the companion

  /** Atlases the current screen needs; everything else may be released. */
  private wantedAtlases(): AtlasRef[] {
    const { screen, session } = this.ctrl.state;
    if (screen === 'welcome' || screen === 'loading') return CAST_ORDER.map((id) => [id, 'idle'] as const);
    const leaving = this.castLeaving.flatMap((a) => [[a.id, 'idle'], [a.id, 'wave']] as AtlasRef[]);
    if (!session) return leaving;
    const id = session.characterId;
    if (screen === 'intro') return [[id, 'stage'], [id, 'more'], ...leaving];
    return [[id, 'more'], ...leaving];
  }

  private scheduleRelease(ms: number): void {
    this.releaseTimer?.remove();
    this.releaseTimer = this.time.delayedCall(ms, () => this.chars.releaseExcept(this.wantedAtlases()));
  }

  /** Load the host's atlases for the current screen, then put the friend on stage. */
  private loadCompanion(id: CharacterId): void {
    const serial = ++this.companionSerial;
    const refs = this.wantedAtlases().filter(([cid, g]) => cid === id && (g === 'stage' || g === 'more'));
    this.coming = (this.filmOver ?? Promise.resolve()).then(() => this.chars.ensure(refs.length ? refs : [[id, 'more']])).then(() => {
      if (serial !== this.companionSerial || this.companion) return;
      const screen = this.ctrl.state.screen;
      const tier = screen === 'intro' && this.chars.has(id, 'stage') ? 'stage' : 'corner';
      const actor = new CharacterActor(this, id, this.reduced, this.chars, tier);
      actor.sprite.setDepth(D.companion);
      actor.onAccent = (kind, t) => this.friendSparkle(actor, kind, t);
      actor.onPuff = (share) => !this.reduced && stir(this, this.companionPlants, actor.sprite, share);
      this.companion = actor;
      if (screen === 'intro') this.introEntrance(actor);
      else if (screen === 'play' || screen === 'reward') {
        this.introEntrance(actor);
        this.ensureCompanionCorner();
      } else actor.sprite.setAlpha(0);
      this.scheduleRelease(900);
    });
  }

  /**
   * The quest-intro pose: her bush springs up first, then she pops up through
   * it (base pinned below the edge, no fade) and waves.
   */
  private introEntrance(actor: CharacterActor): void {
    const wait = Math.max(0, this.stageFreeAt - this.time.now);
    this.companionMoving = true;
    this.placeCompanion(false);
    // Below the edge until holdStage calls her.
    if (this.stageEmpty) return;
    this.companionMoving = false;
    const hurry = this.arriveBy - this.time.now;
    if (hurry > 0) for (const p of this.companionPlants) p.setVisible(true);
    const arrival = hurry > 0 ? this.popCompanion(actor, hurry - this.arrivalOf(actor).ms, this.companionPlants) : this.riseCompanion(actor, this.companionPlants, wait);
    // Not forced: a solve in the meantime (a cheer, Giganto's stomp) outranks the hello wave.
    // It waits until she has settled (never during the arrival).
    this.time.delayedCall(this.reduced ? 0 : arrival + WAVE_AFTER_ARRIVAL * this.pace(), () => actor.react('encouragement'));
  }

  /**
   * "Szukajmy!": she ducks into her bush, moves and changes size while hidden,
   * a rustle runs to the corner, and she pops up there (TRAILER_POLISH.md §2.2).
   */
  private moveToCorner(actor: CharacterActor): void {
    const plants = this.companionPlants;
    const from = { x: actor.sprite.x + actor.sprite.displayWidth * 0.5, y: this.vh };
    this.companionMoving = true;
    this.duckPlants(plants);
    this.duckCompanion(actor, () => this.time.delayedCall(Math.max(0, this.plantsOutMs() - this.sinkMs(actor)), () => {
      // (The bush closes a little after her: it moves only once it is down too.)
      if (actor !== this.companion) return;
      this.toCornerTier(actor);
      this.placeCompanion(false);
      // A rustle where she went down…
      confettiBurst(this, rigFor('confetti'), from.x, from.y - 10, 26, D.foreground + 1, 3);
      this.time.delayedCall(90 * this.pace(), () => {
        if (actor !== this.companion) return;
        this.companionMoving = false;
        this.riseCompanion(actor, plants);
      });
    }));
  }

  /** Swap the large intro pose for corner frames without a visible jump. */
  private toCornerTier(actor: CharacterActor): void {
    if (actor.currentTier === 'corner') return;
    const h = actor.frameHeight;
    const s = actor.sprite;
    const left = s.x - s.originX * s.displayWidth;
    actor.setTier('corner');
    s.setScale(s.scaleX * (h / actor.frameHeight));
    s.setX(left + s.originX * s.displayWidth);
  }

  /** What the friend plays from in the maze (reactions.ts). */
  private ensureCompanionCorner(): void {
    const id = this.ctrl.state.session?.characterId;
    if (!id) return;
    void this.chars.ensure([[id, 'more']]).then(() => {
      this.scheduleRelease(900);
      this.sendFriendFrames(id);
    });
  }

  /** The host for the treasure board (ui/figureView.ts): what she bends from; without WebGL her plate, still. */
  private friendFramesFor: CharacterId | null = null;
  private sendFriendFrames(id: CharacterId): void {
    // (Asked once more when she is on the stage.)
    if (this.friendFramesFor === id || this.companion?.id !== id) return;
    const sheet = this.textures.get(atlasKey(id, 'more'));
    // It did not come: asked for again with the next maze.
    if (!this.textures.exists(atlasKey(id, 'more')) || !sheet.has('idle-00')) return;
    // Numbers and the picture itself, nothing of the game's: at home she is still by the board, and this sheet is gone.
    const plain = (name: string): Part & { realHeight: number } => {
      const { x, y, cutX, cutY, cutWidth, cutHeight, realWidth, realHeight } = sheet.get(name);
      return { x, y, cutX, cutY, cutWidth, cutHeight, realWidth, realHeight };
    };
    const { width, height, image } = sheet.source[0] as Phaser.Textures.TextureSource;
    const f = plain('idle-00');
    // The whole untrimmed frame, for the same proportions in the HTML.
    const plate = (): string => {
      const canvas = Object.assign(document.createElement('canvas'), { width: f.realWidth, height: f.realHeight });
      const g = canvas.getContext('2d');
      // A sheet unpacked for the GPU lies upside down (worldKit.ts): it is turned back here.
      const turned = typeof ImageBitmap === 'function' && (image as unknown) instanceof ImageBitmap;
      if (turned) g?.setTransform(1, 0, 0, -1, 0, f.realHeight);
      const [from, to] = turned ? [height - f.cutY - f.cutHeight, f.realHeight - f.y - f.cutHeight] : [f.cutY, f.y];
      g?.drawImage(image as CanvasImageSource, f.cutX, from, f.cutWidth, f.cutHeight, f.x, to, f.cutWidth, f.cutHeight);
      return canvas.toDataURL('image/webp', 0.9);
    };
    this.friendFramesFor = id;
    const { rig } = this.companion;
    if (!rig) {
      const still = plate();
      return this.ui.setFriendFrames({ id, idle: still, blink: still, cheer: still, cheer2: still, content: still });
    }
    this.ui.setFriendFrames({ id, rig, image: image as HTMLImageElement, size: [width, height], parts: new Map(sheet.getFrameNames().map((name) => [name, plain(name)])), plate });
  }

  private setOriginKeepingPlace(sprite: Phaser.GameObjects.Sprite, originX: number): void {
    if (sprite.originX === originX) return;
    const left = sprite.x - sprite.originX * sprite.displayWidth;
    sprite.setOrigin(originX, 1);
    sprite.setX(left + originX * sprite.displayWidth);
  }

  // ---------------------------------------------------------------------------
  // Trail, endpoint marker, entrance invitation

  private trailPointsOnScreen(): Point[] {
    const { layout } = this.ctrl.state;
    const engine = this.ctrl.engine;
    if (!layout || !engine) return [];
    const out: Point[] = [];
    const min = 0.06;
    let last: Point | null = null;
    const pts = engine.points;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i] as Point;
      if (last && i < pts.length - 1 && Math.hypot(p.x - last.x, p.y - last.y) < min) continue;
      out.push(toScreen(layout.transform, p));
      last = p;
    }
    return thin(out);
  }

  private strokeTrail(g: Phaser.GameObjects.Graphics, pts: Point[], width: number, color: number, alpha = 1, joints = true): void {
    if (pts.length === 0) return;
    g.fillStyle(color, alpha);
    const r = width / 2;
    if (pts.length === 1) {
      const p = pts[0] as Point;
      g.fillCircle(p.x, p.y, r);
      return;
    }
    g.lineStyle(width, color, alpha);
    g.beginPath();
    g.moveTo((pts[0] as Point).x, (pts[0] as Point).y);
    for (let i = 1; i < pts.length; i++) g.lineTo((pts[i] as Point).x, (pts[i] as Point).y);
    g.strokePath();
    if (!joints) return;
    // Round at both ends and on the outside of every bend.
    for (const p of [pts[0] as Point, pts[pts.length - 1] as Point]) g.fillCircle(p.x, p.y, r);
    const round = corners(pts, r);
    for (let i = 0; i < round.length; i += 3) {
      const [a, b, c] = [round[i] as Point, round[i + 1] as Point, round[i + 2] as Point];
      g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
    }
  }

  private inkWidth(): number {
    const pitch = this.ctrl.state.layout?.transform.pitch ?? 80;
    const engine = this.ctrl.engine;
    return Math.max(8, Math.min(14, 2 * (engine?.opts.inkRadius ?? 0.065) * pitch));
  }

  /** `glow`: true/false, or 0..1 while the solved line's glow eases off. */
  private drawTrail(glow: boolean | number = false): void {
    this.trailDirty = false;
    const g = this.trailGfx;
    g.clear();
    const pts = this.trailPointsOnScreen();
    const w = this.inkWidth();
    if (pts.length > 0) {
      const mix = glow === true ? 1 : glow === false ? 0 : glow;
      const core = mix <= 0 ? TRAIL.core : mix >= 1 ? TRAIL.glowCore : mixColor(TRAIL.core, TRAIL.glowCore, mix);
      this.strokeTrail(g, pts, w + 4, TRAIL.outline);
      this.strokeTrail(g, pts, w, core);
      const hl = pts.map((p) => ({ x: p.x - w * 0.12, y: p.y - w * 0.14 }));
      this.strokeTrail(g, hl, Math.max(2, w * 0.3), TRAIL.highlight, 1, true);
    }
    this.drawMarker();
  }

  private drawMarker(): void {
    const { layout, maze, screen } = this.ctrl.state;
    const engine = this.ctrl.engine;
    const m = this.marker;
    m.clear();
    const show = !!layout && !!maze && !!engine && (screen === 'play') && !engine.solved && (this.time.now >= this.revealUntil || engine.started);
    m.setVisible(show);
    this.markerGlow.setVisible(show);
    this.ring.setVisible(show && !this.ctrl.state.drawing);
    if (!show || !layout || !maze || !engine) return;
    const w = this.inkWidth();
    const at = toScreen(layout.transform, engine.endpoint ?? maze.entrance.outside);
    m.fillStyle(TRAIL.outline, 1);
    m.fillCircle(at.x, at.y, w * 0.95 + 2);
    m.fillStyle(0xffde5a, 1);
    m.fillCircle(at.x, at.y, w * 0.95);
    m.fillStyle(0xffffff, 0.9);
    m.fillCircle(at.x - w * 0.25, at.y - w * 0.28, w * 0.3);
    this.markerGlow.setPosition(at.x, at.y).setDisplaySize(w * 6, w * 6);
    const ringSize = engine.started ? w * 4.2 : layout.transform.pitch * 0.9;
    this.ring.setPosition(at.x, at.y).setData('size', ringSize);
  }

  // ---------------------------------------------------------------------------
  // First-puzzle hand demonstration (stops permanently on first input)

  private updateHandDemo(): void {
    const { showHandDemo, screen, maze, layout } = this.ctrl.state;
    const on = showHandDemo && screen === 'play' && !!maze && !!layout && !this.ctrl.engine?.started && this.time.now >= this.revealUntil;
    if (!on) {
      this.handTween?.stop();
      this.handTween = null;
      this.hand.setVisible(false);
      this.ghostGfx.clear();
      return;
    }
    if (!maze || !layout) return;
    const nodes = [maze.entranceNode, ...maze.metrics.solution.slice(0, 2)];
    const pts = nodes.map((n) => toScreen(layout.transform, nodePos(maze, n)));
    const lens: number[] = [0];
    for (let i = 1; i < pts.length; i++) lens.push((lens[i - 1] as number) + Math.hypot((pts[i] as Point).x - (pts[i - 1] as Point).x, (pts[i] as Point).y - (pts[i - 1] as Point).y));
    const total = lens[lens.length - 1] as number;
    const at = (d: number): Point => {
      for (let i = 1; i < pts.length; i++) {
        if (d <= (lens[i] as number) || i === pts.length - 1) {
          const a = pts[i - 1] as Point;
          const b = pts[i] as Point;
          const t = Math.min(1, Math.max(0, (d - (lens[i - 1] as number)) / Math.max(1e-6, (lens[i] as number) - (lens[i - 1] as number))));
          return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        }
      }
      return pts[pts.length - 1] as Point;
    };
    // The drawn hand was 120 px tall at scale 1; the painted one matches its size.
    const handScale = Math.max(0.5, Math.min(0.9, layout.transform.pitch / 120)) * (this.handFrames ? 120 / this.handFrames.height : 1);
    this.hand.setScale(handScale).setVisible(true);
    this.setHandPose('up');
    const w = this.inkWidth();
    if (this.reduced) {
      this.handTween?.stop();
      this.handTween = null;
      const start = at(0);
      this.hand.setPosition(start.x, start.y).setAlpha(0.95);
      this.ghostGfx.clear();
      this.strokeTrail(this.ghostGfx, pts, w, TRAIL.core, 0.45, false);
      return;
    }
    if (this.handTween) return;
    this.handTween = this.tweens.addCounter({
      from: 0,
      to: 1.35,
      duration: 2600,
      repeat: -1,
      onUpdate: (tw) => {
        const v = tw.getValue() ?? 0;
        const t = Math.min(1, v);
        const p = at(t * total);
        this.hand.setPosition(p.x, p.y);
        // Fingertip down while it draws, up as it arrives and leaves (no crossfade).
        this.setHandPose(v >= 0.1 && v <= 1.02 ? 'press' : 'up');
        this.hand.setAlpha(v < 0.08 ? v / 0.08 : v > 1.05 ? Math.max(0, 1 - (v - 1.05) / 0.25) : 1);
        this.ghostGfx.clear();
        const trace: Point[] = [];
        for (let d = 0; d <= t * total; d += 6) trace.push(at(d));
        trace.push(p);
        this.strokeTrail(this.ghostGfx, trace, w, TRAIL.core, Math.min(0.5, this.hand.alpha * 0.5), false);
      },
    });
  }

  private setHandPose(pose: 'up' | 'press'): void {
    const f = this.handFrames;
    if (f && this.hand.frame.name !== f[pose]) this.hand.setFrame(f[pose], false, false);
  }

  // ---------------------------------------------------------------------------
  // Hint butterfly

  private clearHint(): void {
    this.tweens.killTweensOf(this.hintDots);
    this.hintDots.clear().setAlpha(1);
    if (this.hintFly) {
      this.tweens.killTweensOf(this.hintFly);
      this.hintFly.destroy();
      this.hintFly = null;
    }
  }

  /**
   * Fly a butterfly along a smooth spline through `points`: constant speed by
   * arc length, gentle banking into turns, wing beats that follow the speed and
   * slow down when it lands, and a faint sparkle trail. Returns the image; the
   * caller owns what happens after `onArrive`.
   */
  private flyButterfly(
    points: Point[],
    o: { size: number; speed: number; depth: number; land?: boolean; onArrive?: (fly: Phaser.GameObjects.Image) => void; onProgress?: (t: number) => void },
  ): Phaser.GameObjects.Image {
    const first = points[0] as Point;
    const fly = this.add.image(first.x, first.y, 'fol-butterfly').setDepth(o.depth);
    const base = o.size / fly.width;
    fly.setScale(base);
    this.follow(fly, 'butterfly', 'flier');
    const pts = points.length >= 2 ? points : [first, first];
    const curve = new Phaser.Curves.Spline(pts.map((p) => new Phaser.Math.Vector2(p.x, p.y)));
    const length = Math.max(1, curve.getLength());
    const duration = Math.max(500, (length / o.speed) * 1000);
    fly.setData('duration', duration);
    let phase = 0;
    let last = this.time.now;
    let sinceSpark = 0;
    let prev = new Phaser.Math.Vector2(first.x, first.y);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration,
      ease: o.land ? 'Sine.easeOut' : 'Sine.easeInOut',
      onUpdate: (tw) => {
        if (!fly.active) return;
        const t = Math.min(1, tw.getValue() ?? 0);
        const now = this.time.now;
        const dt = Math.min(50, now - last);
        last = now;
        const p = curve.getPointAt(t);
        const moved = Phaser.Math.Distance.Between(prev.x, prev.y, p.x, p.y);
        prev = p;
        // Wing beats: faster while travelling, slowing to a glide on landing.
        const settle = o.land ? Math.max(0, (t - 0.82) / 0.18) : 0;
        phase += dt * (0.034 - 0.022 * settle) + moved * 0.01;
        const open = 0.3 + 0.7 * Math.abs(Math.cos(phase));
        fly.setScale(base * (open + (1 - open) * settle), base * (0.96 + 0.04 * open));
        // Bank into the direction of travel, levelling out on landing.
        const tan = curve.getTangentAt(t);
        fly.setAngle(Phaser.Math.Clamp(tan.x * 24, -24, 24) * (1 - settle));
        fly.setFlipX(tan.x < -0.15);
        fly.setPosition(p.x, p.y + Math.sin(phase * 0.5) * 2.5 * (1 - settle));
        o.onProgress?.(t);
        sinceSpark += moved;
        if (sinceSpark > 46) {
          sinceSpark = 0;
          this.sparkle.emitParticleAt(p.x, p.y + 6, 1);
        }
      },
      onComplete: () => {
        if (!fly.active) return;
        fly.setScale(base).setAngle(0);
        o.onArrive?.(fly);
      },
    });
    return fly;
  }

  /**
   * After three fresh starts a butterfly flutters in past the friend, loops
   * once around its head (the friend waves hello), then flies up to the
   * top-left corner and lands where the hint button appears.
   */
  private butterflyArrives(): void {
    const { layout } = this.ctrl.state;
    const btn = this.ui.rectOf('hint');
    if (!layout || !btn || this.reduced) {
      this.ui.hintLanded();
      return;
    }
    this.ctrl.sfx('flutter');
    const v = layout.friendVisible;
    const to = { x: btn.x + btn.width / 2, y: btn.y + btn.height / 2 };
    const left = layout.corner === 'left';
    const inX = (x: number): number => Phaser.Math.Clamp(x, 24, this.vw - 24);
    const inY = (y: number): number => Phaser.Math.Clamp(y, 24, this.vh - 24);
    const headY = v.y + v.h * 0.12;
    const over = { x: inX(v.x + v.w * 0.5), y: inY(headY - v.h * 0.15) };
    const path: Point[] = [
      { x: left ? -50 : this.vw + 50, y: inY(headY - v.h * 0.45) },
      { x: inX(v.x + v.w * 0.5), y: inY(headY - v.h * 0.4) },
      { x: inX(left ? v.x + v.w * 0.95 : v.x + v.w * 0.05), y: inY(headY) },
      over,
      { x: inX((over.x + to.x) / 2), y: inY(Math.min(over.y, to.y) + Math.abs(over.y - to.y) * 0.35) },
      { x: to.x + btn.width * 0.7, y: to.y + btn.height * 0.9 },
      to,
    ];
    let waved = false;
    this.flyButterfly(path, {
      size: Math.max(48, btn.width * 0.8),
      speed: Math.max(420, this.vh * 0.6),
      depth: D.fly,
      land: true,
      onProgress: (t) => {
        if (!waved && t > 0.3) {
          waved = true;
          this.companion?.react('encouragement', true);
        }
      },
      onArrive: (fly) => {
        this.sparkle.explode(8, to.x, to.y);
        this.ui.hintLanded();
        this.tweens.add({ targets: fly, alpha: 0, duration: 220, onComplete: () => fly.destroy() });
      },
    });
  }

  /** Golden pollen dots along a route, revealed as the butterfly passes over them. */
  private pollenDots(route: Point[], spacing: number): Array<{ p: Point; at: number }> {
    const out: Array<{ p: Point; at: number }> = [];
    let total = 0;
    for (let i = 1; i < route.length; i++) total += Phaser.Math.Distance.BetweenPoints(route[i - 1] as Point, route[i] as Point);
    let walked = 0;
    let next = spacing * 0.5;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1] as Point;
      const b = route[i] as Point;
      const seg = Phaser.Math.Distance.BetweenPoints(a, b);
      while (next <= walked + seg) {
        const k = (next - walked) / Math.max(1e-6, seg);
        out.push({ p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, at: total > 0 ? next / total : 1 });
        next += spacing;
      }
      walked += seg;
    }
    return out;
  }

  private drawPollen(dots: Array<{ p: Point; at: number }>, upTo: number, r: number): void {
    const g = this.hintDots;
    g.clear();
    for (const d of dots) {
      if (d.at > upTo) break;
      g.fillStyle(0x8a4f12, 0.55);
      g.fillCircle(d.p.x, d.p.y, r + 1.5);
      g.fillStyle(0xffe17a, 1);
      g.fillCircle(d.p.x, d.p.y, r);
    }
  }

  private showHint(hint: Hint): void {
    const { layout } = this.ctrl.state;
    if (!layout || hint.kind === 'none') return;
    this.clearHint();
    this.ctrl.sfx('flutter');
    this.time.delayedCall(700, () => this.ctrl.sfx('hint-pollen'));
    const size = Math.max(58, layout.transform.pitch * 0.72);
    const btn = this.ui.rectOf('hint');
    const start = btn ? { x: btn.x + btn.width / 2, y: btn.y + btn.height / 2 } : { x: layout.friendVisible.x, y: layout.friendVisible.y };
    let path: Point[];
    if (hint.kind === 'reset') {
      const r = this.ui.rectOf('reset');
      path = r ? [{ x: r.x + r.width / 2, y: r.y - size * 0.2 }] : [start];
      this.ui.pulse('reset');
    } else {
      path = hint.points.map((p) => toScreen(layout.transform, p));
    }
    if (this.reduced) {
      const fly = this.add.image(0, 0, 'fol-butterfly').setDepth(D.hint);
      fly.setScale(size / fly.width);
      this.hintFly = fly;
      const end = path[path.length - 1] as Point;
      fly.setPosition(end.x, end.y).setAlpha(0);
      if (hint.kind === 'path') this.drawPollen(this.pollenDots(path, Math.max(14, layout.transform.pitch * 0.26)), 1, Math.max(3, this.inkWidth() * 0.32));
      this.tweens.add({ targets: fly, alpha: 1, duration: 200, hold: 1800, yoyo: true, onComplete: () => this.clearHint() });
      return;
    }
    // Lift off from the corner, then follow the next two moves of the route,
    // dropping golden pollen on them that lingers a moment after landing.
    const lift = { x: start.x + size * 0.6, y: start.y + size * 0.4 };
    const routeDots = hint.kind === 'path' ? this.pollenDots(path, Math.max(14, layout.transform.pitch * 0.26)) : [];
    const dotR = Math.max(3, this.inkWidth() * 0.32);
    // Fraction of the flight spent before reaching the route.
    const lead = Phaser.Math.Distance.BetweenPoints(start, lift) + Phaser.Math.Distance.BetweenPoints(lift, path[0] as Point);
    let routeLen = 0;
    for (let i = 1; i < path.length; i++) routeLen += Phaser.Math.Distance.BetweenPoints(path[i - 1] as Point, path[i] as Point);
    const leadShare = lead / Math.max(1, lead + routeLen);
    this.hintFly = this.flyButterfly([start, lift, ...path], {
      size,
      speed: Math.max(260, layout.transform.pitch * 3.2),
      depth: D.hint,
      land: true,
      onProgress: (t) => {
        if (routeDots.length) this.drawPollen(routeDots, (t - leadShare) / Math.max(0.01, 1 - leadShare), dotR);
      },
      onArrive: (fly) => {
        if (this.hintFly !== fly) return;
        if (routeDots.length) this.drawPollen(routeDots, 1, dotR);
        const y = fly.y;
        this.tweens.chain({
          targets: fly,
          tweens: [
            { y: y - 8, duration: 420, yoyo: true, repeat: 1, ease: 'Sine.easeInOut' },
            { alpha: 0, duration: 420, onComplete: () => this.clearHint() },
          ],
        });
        this.tweens.add({ targets: this.hintDots, alpha: 0, delay: 1400, duration: 900 });
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Celebration (reward is already saved before this starts)

  // ---------------------------------------------------------------------------
  // The reward journey, act 1 (docs/TRAILER_POLISH.md, addendum §2–3): the
  // line glows, a light runs it and stamps the friend's prints, the treasure
  // is found with the whole clearing joining in, rises as a gift (new
  // treasures), and the chest comes to the treasure. Act 2 (into the
  // collection) is the UI's (`rewardJourney`).

  private celebrate(reward: Reward): void {
    const { layout, maze } = this.ctrl.state;
    this.clearHint();
    this.updateHandDemo();
    this.ring.setVisible(false);
    this.marker.setVisible(false);
    this.markerGlow.setVisible(false);
    this.clearPrints();
    this.solvedTrail = this.trailPointsOnScreen();
    this.celebration = { timers: [], flyer: null, done: false, reward, found: false, journey: false };
    const c = this.celebration;
    const later = (ms: number, fn: () => void): void => {
      c.timers.push(this.time.delayedCall(ms, fn));
    };
    const first = reward.firstFind;
    const friend = this.companion;
    // One cheer, at the solve (owner, 6 December 2026): she holds her happy face through the
    // ceremony and never cheers again for the same treasure.
    friend?.cheer((first ? 3900 : 2600) + 800);
    this.ctrl.sfx('maze-arrive');
    later(300, () => this.ctrl.audio.jingle('jingle-success'));
    if (!layout || !maze || !this.treasure) {
      this.ui.celebrationBanner(reward, 2000);
      later(400, () => this.finishCelebration(false));
      return;
    }
    if (this.reduced) {
      this.drawTrail(true);
      later(450, () => {
        this.ctrl.sfx(`treasure-${reward.treasureId}`);
        this.ui.celebrationBanner(reward, 2000);
      });
      later(900, () => {
        this.fade(this.treasure, 0, 150);
        this.fade(this.treasureGlow, 0, 150);
        this.ctrl.sfx('chest');
        this.ui.pulse('collection');
      });
      later(1300, () => this.finishCelebration(false));
      return;
    }
    this.drawTrail(true);
    // 1. A light runs the line from the entrance and the friend's prints appear
    // in its wake.
    later(300, () => this.runLight(750));
    // 2. Found (peak 1): the treasure performs, and the clearing answers outward.
    const FOUND = 1200;
    later(FOUND + 16, () => this.ctrl.sfx(`treasure-${reward.treasureId}`));
    later(FOUND, () => {
      this.treasureFound(reward, first);
      // Giganto does not hop: his stomp has already shaken the ground (decision 10).
      if (friend && !temperOf(friend.id).stomp) this.hop(friend.sprite, 0.05);
    });
    const staged = this.chestReady();
    if (!staged) {
      // No stage chest (still loading): the earlier flight to the button.
      later(first ? 2200 : 1300, () => this.ui.celebrationBanner(reward, first ? 1500 : 2000));
      later(1750, () => this.flyToCollection(reward));
      later(2700, () => this.finishCelebration(false));
      return;
    }
    if (first) {
      later(1700, () => {
        this.revealTreasure();
        // The gift: she holds her breath with the child until the chest has it and the treasure board
        // takes over (awe, A6; others hold the content smile).
        friend?.awe(3200);
        if (friend) this.friendGlow(friend, 2100);
      });
      later(2200, () => this.ui.celebrationBanner(reward, 1500));
      later(2500, () => this.chestToStage());
      later(3050, () => this.treasureIntoChest());
      later(3700, () => this.chestCatch(false));
      later(3900, () => this.startJourney());
    } else {
      later(1300, () => this.ui.celebrationBanner(reward, 2000));
      later(1500, () => this.chestToStage());
      later(1750, () => this.treasureIntoChest());
      later(2300, () => this.chestCatch(true));
      later(2400, () => this.chestHome(false));
      later(2600, () => this.finishCelebration(false));
    }
  }

  /** Where the gift floats and where the chest stands (inside the board, clear of the corners' buttons). */
  private stageSpots(): { hero: { x: number; y: number; size: number }; chest: { x: number; bottom: number; w: number; h: number } } | null {
    const { layout } = this.ctrl.state;
    const stage = ASSETS.chest?.stage;
    if (!layout || !stage) return null;
    const b = layout.board;
    const aspect = stage.height / stage.width;
    const size = Math.min(this.vw * 0.3, this.vh * 0.24, b.w * 0.5);
    let cw = Math.min(this.vw * 0.26, this.vh * 0.22, b.w * 0.46);
    // Never on the child's route if the screen has free sand: below the board
    // (portrait) or beside it, on the side away from the friend (landscape).
    const fr = layout.friendVisible;
    const nextBtn = layout.next;
    const below = this.vh - (b.y + b.h);
    const rightFree = this.vw - (b.x + b.w);
    let chest: { x: number; bottom: number; w: number; h: number };
    if (below >= Math.min(cw * aspect, 150) + 16) {
      cw = Math.min(cw, (below - 16) / aspect);
      const left = fr ? fr.x + fr.w + 8 : 12;
      const right = nextBtn.y < b.y + b.h + cw * aspect ? nextBtn.x - 8 : this.vw - 12;
      const x = Phaser.Math.Clamp(b.x + b.w / 2, left + cw / 2, right - cw / 2);
      chest = { x, bottom: this.vh - Math.max(8, (below - cw * aspect) / 2), w: cw, h: cw * aspect };
    } else if (rightFree >= 120) {
      cw = Math.min(cw, rightFree - 24);
      const bottom = Math.min(this.vh - 8, nextBtn.y - 10);
      chest = { x: b.x + b.w + rightFree / 2, bottom, w: cw, h: cw * aspect };
    } else {
      const bottom = Math.min(b.y + b.h * 0.94, this.vh - 10);
      chest = { x: b.x + b.w / 2, bottom, w: cw, h: cw * aspect };
    }
    // The gift floats over the middle of the board, the chest's way when it stands below.
    const x = chest.x < b.x + b.w ? chest.x : b.x + b.w / 2;
    const y = chest.bottom > b.y + b.h ? b.y + b.h / 2 : Math.max(b.y + size * 0.55, chest.bottom - chest.h - size * 0.62);
    return { hero: { x: Phaser.Math.Clamp(x, b.x + size / 2, b.x + b.w - size / 2), y, size }, chest };
  }

  private chestReady(): boolean {
    return !!ASSETS.chest?.stage && this.textures.exists('chest-stage-base') && this.textures.exists('chest-stage-lid') && this.textures.exists('chest-stage-open');
  }

  /**
   * Art for the reward and the sharper backdrop load once a maze is drawable
   * (never before first play): the stage chest, the painted paw print, the
   * HD jungle.
   */
  private loadStageChest(): void {
    // Asked for on the reward screen before: nothing of it is needed under the film, and the next maze asks again.
    if (this.film) return;
    // Nor behind the leaves; on a slow network they may stay shut past this maze's timer, so it asks again.
    if (this.ctrl.state.travel || this.load.isLoading()) {
      this.time.delayedCall(500, () => {
        if (this.ctrl.state.screen === 'play') this.loadStageChest();
      });
      return;
    }
    const want = (key: string, url: string | undefined): void => {
      if (url && !this.textures.exists(key)) this.load.image(key, assetUrl(url));
    };
    const st = ASSETS.chest?.stage;
    want('chest-stage-base', st?.base);
    want('chest-stage-lid', st?.lid);
    want('chest-stage-open', st?.open);
    want('paw-painted', TRAILER().paw?.image);
    this.fetchAhead();
    const hd = this.world.id === 'jungle' ? HD_BACKDROP() : undefined;
    if (hd && !this.textures.exists('bg-jungle-hd')) void this.sharpen(assetUrl(hd.image));
    if (this.load.list.size) this.load.start();
  }

  /** The sharp backdrop is on its way. */
  private sharper = false;
  /** The soft backdrop while it blends into the sharp one. */
  private sharpening: Phaser.GameObjects.Image | null = null;

  /** The curtains, and the pictures of another world if one may be next, are fetched now: the door opens at once. */
  /** The other side of the door between the first screen and the mazes, unpacked: nobody waits for it behind the leaves. */
  private keepAtHand(): void {
    if (this.film || this.ctrl.state.travel) return;
    const cast = CAST_ORDER.map((id) => [id, 'idle'] as const);
    if (this.ctrl.state.screen !== 'welcome') return this.chars.keepAtHand(cast);
    const { characterId: id, treasureId, resumes } = this.ctrl.questAhead();
    this.chars.keepAtHand([...(resumes ? [] : [[id, 'stage'] as const]), [id, 'more'], ...cast]);
    const still = ASSETS.treasures[treasureId];
    if (still && this.nextTreasure?.id !== treasureId) void loadImage(assetUrl(still.image)).then((img) => img && (this.nextTreasure = { id: treasureId, img }));
    void this.place.unpackGround();
  }

  private nextTreasure: { id: TreasureId; img: HTMLImageElement } | null = null;

  private fetchAhead(): void {
    // (An opening has them on screen, and no room for what is behind them.)
    if (!this.ctrl.state.opening) {
      void this.ui.prepareCurtains();
      this.keepAtHand();
    }
    const next = this.ctrl.worldAhead();
    if (!next) return;
    void this.loadKit().then((kit) => {
      void kit?.loadWorldArt(next);
      // Giganto walks only on from his own maze, never from the welcome screen ("Graj").
      const { screen, session } = this.ctrl.state;
      if (session?.special && screen !== 'welcome') void kit?.loadPassage(this.world.id, next);
    });
  }

  /**
   * The sharp backdrop replaces the soft one with a 600 ms blend (a static picture getting sharper).
   * It comes apart from the loader, which would put it on the GPU wherever the child is by then:
   * in another world, or under the film to it, there is no room for the largest picture of all.
   */
  private async sharpen(src: string): Promise<void> {
    if (this.sharper) return;
    this.sharper = true;
    const img = await loadImage(src);
    this.sharper = false;
    // (Home already, or on the way: the next maze asks again.)
    if (!img || this.ctrl.state.travel || this.world.id !== 'jungle' || this.textures.exists('bg-jungle-hd') || !this.bg.visible) return;
    this.textures.addImage('bg-jungle-hd', img);
    const old = this.add.image(this.bg.x, this.bg.y, this.bg.texture.key).setOrigin(0.5).setDepth(D.bg + 0.5).setScale(this.bg.scaleX);
    this.bg.setTexture('bg-jungle-hd');
    const s = Math.max(this.vw / this.bg.width, this.vh / this.bg.height);
    this.bg.setScale(s);
    const oldKey = old.texture.key;
    this.sharpening = old;
    this.tweens.add({
      targets: old,
      alpha: 0,
      duration: this.reduced ? 0 : 600,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        old.destroy();
        this.sharpening = null;
        if (oldKey !== 'bg-jungle-hd' && this.textures.exists(oldKey)) this.textures.remove(oldKey);
      },
    });
  }

  /** The light runs the solved line; prints are pressed into the sand in its wake. */
  private runLight(ms: number): void {
    const pts = this.solvedTrail;
    const { layout, session } = this.ctrl.state;
    if (pts.length < 2 || !layout) return;
    const runner = this.add.image(0, 0, 'spark').setDepth(D.fx).setBlendMode(Phaser.BlendModes.ADD).setTint(0xfff3b0);
    runner.setDisplaySize(this.inkWidth() * 5, this.inkWidth() * 5);
    const lens = [0];
    for (let i = 1; i < pts.length; i++) lens.push((lens[i - 1] as number) + Math.hypot((pts[i] as Point).x - (pts[i - 1] as Point).x, (pts[i] as Point).y - (pts[i - 1] as Point).y));
    const total = lens[lens.length - 1] ?? 0;
    const stamps = printStamps(pts, layout.transform.pitch, session?.characterId === 'giganto');
    let next = 0;
    let idx = 1;
    this.stopRun = (): void => {
      tw.remove();
      runner.destroy();
    };
    const tw = this.tweens.addCounter({
      from: 0,
      to: total,
      duration: ms,
      ease: 'Sine.easeIn',
      onUpdate: (tw) => {
        const d = tw.getValue() ?? 0;
        while (idx < pts.length - 1 && (lens[idx] as number) < d) idx++;
        const a = pts[idx - 1] ?? pts[0];
        const b = pts[idx] ?? a;
        if (!a || !b) return;
        const seg = Math.max(1e-6, (lens[idx] as number) - (lens[idx - 1] as number));
        const t = Math.min(1, Math.max(0, (d - (lens[idx - 1] as number)) / seg));
        runner.setPosition(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        if (Math.random() < 0.35) this.sparkle.emitParticleAt(runner.x, runner.y, 1);
        while (next < stamps.length && (stamps[next] as PrintStamp).d <= d) {
          this.pressPrint(stamps[next] as PrintStamp);
          next++;
        }
      },
      onComplete: () => {
        this.stopRun = null;
        while (next < stamps.length) this.pressPrint(stamps[next++] as PrintStamp);
        this.tweens.add({ targets: runner, alpha: 0, scale: runner.scale * 2, duration: 300, onComplete: () => runner.destroy() });
      },
    });
  }

  /** One print pressed into the sand: no fade-in, a 25 % press that settles, two grains (silent). */
  private pressPrint(st: PrintStamp): void {
    const painted = this.textures.exists('paw-painted');
    // Under the golden line, pressed into the sand: never louder than the line.
    const img = this.add.image(st.x, st.y, painted ? 'paw-painted' : 'paw').setDepth(D.trail - 1).setRotation(st.a + Math.PI / 2).setAlpha(painted ? 0.8 : 0.7);
    // The painted impression carries its own sand rim, so it is drawn a little larger.
    const scale = (st.size * (painted ? 1.25 : 1)) / img.width;
    img.setScale(scale * 1.25);
    this.prints.push(img);
    this.tweens.add({ targets: img, scale, duration: 110, ease: 'Back.easeOut' });
    this.sand.explode(2, st.x, st.y);
  }

  /** Found: the treasure's own motion, a burst in two sizes, a ripple through the hedge, a canopy shower. */
  private treasureFound(reward: Reward, first: boolean): void {
    const { layout } = this.ctrl.state;
    const treasure = this.treasure;
    if (!layout || !treasure) return;
    const pitch = layout.transform.pitch;
    if (this.celebration) this.celebration.found = true;
    this.tweens.killTweensOf(treasure);
    if (this.treasureRig) {
      // A rigged treasure performs with its parts, held a little larger;
      // a hopper jumps as a whole (its parts squash on landing).
      const s = treasure.getData('baseScale') as number;
      const id = reward.treasureId;
      this.treasureRig.celebrate(this.time.now);
      if (TURNERS.has(id)) {
        const y = treasure.getData('baseY') as number;
        this.tweens.chain({
          targets: treasure,
          tweens: [
            { scaleX: -s * 1.15, scaleY: s * 1.15, y: y - pitch * 0.06, duration: 380, ease: 'Sine.easeInOut' },
            { scaleX: s, scaleY: s, y, duration: 420, ease: 'Sine.easeInOut' },
          ],
        });
      } else this.tweens.add({ targets: treasure, scale: s * 1.3, duration: 320, hold: 520, yoyo: true, ease: 'Sine.easeInOut' });
      if (STAR_FLARE.has(id)) this.starFlare(treasure);
      if (HOPPERS.has(id)) {
        const y = treasure.getData('baseY') as number;
        this.tweens.chain({
          targets: treasure,
          tweens: [
            { y: y - pitch * 0.26, duration: 190, ease: 'Quad.easeOut' },
            { y, duration: 170, ease: 'Quad.easeIn' },
            { y: y - pitch * 0.07, duration: 120, ease: 'Quad.easeOut' },
            { y, duration: 120, ease: 'Quad.easeIn' },
          ],
        });
      }
    } else this.signatureMotion(reward.treasureId, treasure, pitch);
    // 1. The burst at the treasure: big pieces leave a beat after the small ones.
    const confetti = rigFor('confetti');
    confettiBurst(this, confetti, treasure.x, treasure.y, pitch * 0.26, D.fx, 10);
    this.time.delayedCall(60, () => confettiBurst(this, confetti, treasure.x, treasure.y, pitch * 0.42, D.fx, 14));
    this.sparkle.explode(12, treasure.x, treasure.y);
    // 2. A ring of gold sparkles travels out through the hedge.
    this.time.delayedCall(120, () => this.hedgeRipple(treasure.x, treasure.y));
    // 3. Leaves and petals shaken loose from the canopy drift over the whole screen.
    this.time.delayedCall(250, () => canopyShower(this, confetti, this.vw, [pitch * 0.5, pitch * 0.8], D.fx - 1, first ? 16 : 8));
  }

  private hedgeRipple(x: number, y: number): void {
    const { layout } = this.ctrl.state;
    if (!layout) return;
    const b = layout.board;
    const far = Math.max(...[b.x, b.x + b.w].flatMap((bx) => [b.y, b.y + b.h].map((by) => Math.hypot(bx - x, by - y))));
    let lastR = 0;
    this.tweens.addCounter({
      from: 0,
      to: far,
      duration: 700,
      ease: 'Sine.easeOut',
      onUpdate: (tw) => {
        const r = tw.getValue() ?? 0;
        if (r - lastR < 26) return;
        lastR = r;
        const n = Math.max(6, Math.round((Math.PI * 2 * r) / 40));
        const off = Math.random() * Math.PI * 2;
        for (let i = 0; i < n; i++) {
          const a = off + (i / n) * Math.PI * 2;
          const px = x + Math.cos(a) * r;
          const py = y + Math.sin(a) * r;
          if (px < b.x || px > b.x + b.w || py < b.y || py > b.y + b.h) continue;
          if (Math.random() < 0.45) this.sparkle.emitParticleAt(px, py, 1);
        }
      },
    });
  }

  /** The gift: the treasure rises out of the maze to hero size and holds still; the board dims a little under it. */
  private revealTreasure(): void {
    const spots = this.stageSpots();
    const t = this.treasure;
    if (!spots || !t) return;
    this.tweens.killTweensOf(t);
    t.setDepth(D.fly);
    this.treasureRig?.container.setDepth(D.fly);
    this.fade(this.treasureGlow, 0, 200);
    const scale = spots.hero.size / Math.max(t.width, t.height);
    this.tweens.add({ targets: t, x: spots.hero.x, y: spots.hero.y, scaleX: Math.sign(t.scaleX || 1) * scale, scaleY: scale, angle: 0, duration: 480, ease: 'Cubic.easeOut' });
    // The 700 ms pause is the gift: one slow turn, nothing else moves.
    this.tweens.add({ targets: t, angle: { from: -6, to: 6 }, delay: 480, duration: 350, yoyo: true, ease: 'Sine.easeInOut' });
    this.dimBoard(0.82, 300);
  }

  private dimTween: Phaser.Tweens.Tween | null = null;

  private dimBoard(to: number, ms: number): void {
    const board = this.board;
    if (!board) return;
    this.dimTween?.stop();
    const from = (board.getData('dim') as number | undefined) ?? 1;
    const k = { v: from };
    this.dimTween = this.tweens.add({
      targets: k,
      v: to,
      duration: ms,
      onUpdate: () => {
        const c = Math.round(255 * k.v);
        board.setTint(Phaser.Display.Color.GetColor(c, c, c)).setData('dim', k.v);
      },
    });
  }

  private undim(): void {
    this.dimTween?.stop();
    this.dimTween = null;
    this.board?.clearTint().setData('dim', 1);
  }

  /** The chest hops down from its button to the stage and opens on landing. */
  private chestToStage(): void {
    const spots = this.stageSpots();
    const stage = ASSETS.chest?.stage;
    if (!spots || !stage) return;
    this.chest?.destroy();
    const pivot = ASSETS.chest?.lidPivot ?? [0.92, 0.42];
    const base = this.add.image(0, 0, 'chest-stage-base').setOrigin(0.5, 1);
    const lid = this.add.image((pivot[0] - 0.5) * stage.width, (pivot[1] - 1) * stage.height, 'chest-stage-lid').setOrigin(pivot[0], pivot[1]);
    const open = this.add.image(0, 0, 'chest-stage-open').setOrigin(0.5, 1).setVisible(false);
    const chest = this.add.container(0, 0, [base, lid, open]).setDepth(D.fly - 1);
    chest.setData('open', open).setData('lid', lid).setData('base', base);
    this.chest = chest;
    const s1 = spots.chest.w / stage.width;
    // From the chest's own box in the button (painted margins: 0.9 of its width).
    const btn = this.ui.rectOf('chest');
    const from = btn ? { x: btn.x + btn.width / 2, y: btn.bottom, s: (btn.width * 0.9) / stage.width } : { x: this.vw - 40, y: 60, s: s1 * 0.3 };
    const to = { x: spots.chest.x, y: spots.chest.bottom };
    chest.setPosition(from.x, from.y).setScale(from.s);
    this.ui.setChestAway(true);
    this.ctrl.sfx('pop');
    const k = { t: 0 };
    const peak = Math.min(from.y, to.y) - spots.chest.h * 0.6;
    this.tweens.add({
      targets: k,
      t: 1,
      duration: 420,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        const t = k.t;
        chest.setPosition(Phaser.Math.Linear(from.x, to.x, t), (1 - t) * (1 - t) * from.y + 2 * (1 - t) * t * peak + t * t * to.y);
        chest.setScale(Phaser.Math.Linear(from.s, s1, t));
      },
      onComplete: () => {
        if (chest !== this.chest) return;
        this.ctrl.sfx('ui-wood');
        this.sand.explode(5, to.x, to.y);
        this.chestOpen(true);
        this.squash(chest, s1, 0.08);
      },
    });
  }

  /** Open and closed swap at once (no see-through blend), as on the button. */
  private chestOpen(open: boolean): void {
    const chest = this.chest;
    if (!chest) return;
    (chest.getData('open') as Phaser.GameObjects.Image).setVisible(open);
    (chest.getData('base') as Phaser.GameObjects.Image).setVisible(!open);
    (chest.getData('lid') as Phaser.GameObjects.Image).setVisible(!open);
  }

  /** A landing squash that springs back (scale only; ζ 0.5). */
  private squash(o: Phaser.GameObjects.Container | Phaser.GameObjects.Image, s: number, amount: number): void {
    const q = { t: 0 };
    this.tweens.add({
      targets: q,
      t: 1,
      duration: 420,
      onUpdate: () => {
        const sq = amount * (1 - spring(q.t * 0.42, 0.5, 3));
        o.setScale(s * (1 + sq), s * (1 - sq));
      },
      onComplete: () => o.setScale(s),
    });
  }

  /** The treasure lifts a little, then one arc into the open chest (no spin), and slips behind its front. */
  private treasureIntoChest(): void {
    const spots = this.stageSpots();
    const t = this.treasure;
    const { layout } = this.ctrl.state;
    if (!spots || !t || !layout) return;
    this.tweens.killTweensOf(t);
    this.fade(this.treasureGlow, 0, 160);
    t.setDepth(D.fly);
    this.treasureRig?.container.setDepth(D.fly);
    const lift = layout.transform.pitch * 0.4;
    const from = { x: t.x, y: t.y - lift };
    const mouth = { x: spots.chest.x, y: spots.chest.bottom - spots.chest.h * 0.62 };
    const s0 = Math.abs(t.scaleY);
    const s1 = (spots.chest.w * 0.36) / Math.max(t.width, t.height);
    this.tweens.add({ targets: t, y: from.y, duration: 140, ease: 'Sine.easeOut' });
    const k = { t: 0 };
    const peak = Math.min(from.y, mouth.y) - Math.max(40, Math.abs(mouth.x - from.x) * 0.25);
    this.time.delayedCall(140, () => this.ctrl.sfx('reward-fly'));
    this.tweens.add({
      targets: k,
      t: 1,
      delay: 140,
      duration: 520,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        const u = k.t;
        const x = Phaser.Math.Linear(from.x, mouth.x, u);
        const y = (1 - u) * (1 - u) * from.y + 2 * (1 - u) * u * peak + u * u * mouth.y;
        const dx = mouth.x - from.x;
        const dy = 2 * (1 - u) * (peak - from.y) + 2 * u * (mouth.y - peak);
        const tilt = Phaser.Math.Clamp(Phaser.Math.RadToDeg(Math.atan2(dy, Math.abs(dx) + 1e-6)) * 0.25, -25, 25);
        const s = Phaser.Math.Linear(s0, s1, u);
        t.setPosition(x, y).setScale(Math.sign(t.scaleX || 1) * s, s).setAngle(tilt);
        // Over the rim it slips behind the chest's front wall.
        if (u > 0.82) {
          t.setDepth(D.fly - 2);
          this.treasureRig?.container.setDepth(D.fly - 2);
        }
      },
    });
  }

  /** Caught: the chest squashes and bounces, sparkles from its mouth; shut = the lid snaps closed too. */
  private chestCatch(shut: boolean): void {
    const chest = this.chest;
    const spots = this.stageSpots();
    if (!chest || !spots) return;
    const s = (ASSETS.chest?.stage?.width ?? 512) > 0 ? spots.chest.w / (ASSETS.chest?.stage?.width ?? 512) : chest.scaleX;
    this.squash(chest, s, 0.1);
    this.sparkle.explode(6, spots.chest.x, spots.chest.bottom - spots.chest.h * 0.7);
    this.ctrl.sfx('chest');
    this.dimBoard(1, 300);
    if (!shut) return;
    this.treasure?.setVisible(false);
    this.treasureFlown = true;
    this.chestOpen(false);
    const lid = chest.getData('lid') as Phaser.GameObjects.Image;
    this.tweens.chain({
      targets: lid,
      tweens: [
        { angle: 2, duration: 60 },
        { angle: -3, duration: 90 },
        { angle: 0.8, duration: 90 },
        { angle: 0, duration: 120 },
      ],
    });
  }

  /** The chest hops home to its button and the button takes it back. */
  private chestHome(instant: boolean): void {
    const chest = this.chest;
    if (!chest) {
      this.ui.setChestAway(false);
      return;
    }
    const done = (): void => {
      if (this.chest === chest) this.chest = null;
      chest.destroy();
      this.ui.setChestAway(false);
      this.ui.pulse('collection');
    };
    const btn = this.ui.rectOf('chest');
    if (instant || !btn || this.reduced) {
      done();
      return;
    }
    this.chestOpen(false);
    const stage = ASSETS.chest?.stage;
    const from = { x: chest.x, y: chest.y, s: chest.scaleX };
    const to = { x: btn.x + btn.width / 2, y: btn.bottom, s: (btn.width * 0.9) / (stage?.width ?? 512) };
    const peak = Math.min(from.y, to.y) - 60;
    const k = { t: 0 };
    this.tweens.add({
      targets: k,
      t: 1,
      duration: 380,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        const u = k.t;
        chest.setPosition(Phaser.Math.Linear(from.x, to.x, u), (1 - u) * (1 - u) * from.y + 2 * (1 - u) * u * peak + u * u * to.y).setScale(Phaser.Math.Linear(from.s, to.s, u));
      },
      onComplete: done,
    });
  }

  /**
   * Act 2 begins: the reward is the UI's from here. The collection opens out
   * of the chest's mouth; the treasure crosses into it (the HTML copy takes
   * over one frame later); behind the overlay the chest goes home and the
   * friend ducks (she pops up again when the collection closes).
   */
  private startJourney(): void {
    const c = this.celebration;
    const t = this.treasure;
    if (!c || c.done) return;
    c.journey = true;
    const reward = c.reward;
    const from = t ? { x: t.x, y: t.y, size: Math.max(t.displayWidth, t.displayHeight) } : null;
    if (!from) {
      // No act 2 available: shut the lid on it and take it home.
      this.chestCatch(true);
      this.time.delayedCall(200, () => this.chestHome(false));
      this.time.delayedCall(500, () => this.finishCelebration(false));
      return;
    }
    this.finishCelebration(false);
    this.ui.rewardJourney({ treasureId: reward.treasureId, from });
    this.time.delayedCall(16, () => {
      this.treasure?.setVisible(false);
      this.treasureGlow?.setVisible(false);
      this.treasureFlown = true;
    });
    this.time.delayedCall(500, () => this.chestHome(true));
    const friend = this.companion;
    if (friend && !this.reduced) {
      this.time.delayedCall(150, () => {
        if (friend !== this.companion || !this.ctrl.state.overlay) return;
        this.friendAwayForCollection = true;
        this.duckPlants(this.companionPlants);
        this.duckCompanion(friend, () => undefined);
      });
    }
  }

  private signatureMotion(id: TreasureId, img: Phaser.GameObjects.Image, pitch: number): void {
    const s = img.getData('baseScale') as number;
    const y = img.getData('baseY') as number;
    switch (TREASURES[id].motion) {
      case 'roll':
        this.tweens.chain({
          targets: img,
          tweens: [
            { angle: -14, duration: 140, ease: 'Sine.easeInOut' },
            { angle: 14, duration: 180, ease: 'Sine.easeInOut' },
            { angle: 100, x: img.x + pitch * 0.18, duration: 380, ease: 'Sine.easeInOut' },
            { angle: 0, x: img.x, duration: 380, ease: 'Sine.easeInOut' },
          ],
        });
        break;
      case 'hop':
        this.tweens.chain({
          targets: img,
          tweens: [
            { scaleY: s * 0.82, scaleX: s * 1.12, duration: 110 },
            { y: y - pitch * 0.32, scaleY: s * 1.1, scaleX: s * 0.92, duration: 220, ease: 'Quad.easeOut' },
            { y, scaleY: s, scaleX: s, duration: 200, ease: 'Quad.easeIn' },
            { y: y - pitch * 0.16, duration: 160, ease: 'Quad.easeOut' },
            { y, duration: 160, ease: 'Bounce.easeOut' },
          ],
        });
        break;
      case 'sway':
        this.tweens.add({ targets: img, angle: { from: -12, to: 12 }, duration: 260, yoyo: true, repeat: 2, ease: 'Sine.easeInOut', onComplete: () => img.setAngle(0) });
        this.tweens.add({ targets: img, scale: s * 1.12, duration: 300, yoyo: true, ease: 'Sine.easeInOut' });
        break;
      case 'glint':
        this.starFlare(img);
        this.tweens.add({ targets: img, scale: s * 1.14, duration: 260, yoyo: true, repeat: 1, ease: 'Sine.easeInOut' });
        break;
      case 'spin':
        // A cartwheel (the starfish), then a little settle.
        this.tweens.chain({
          targets: img,
          tweens: [
            { angle: 360, scale: s * 1.1, duration: 760, ease: 'Sine.easeInOut' },
            { angle: 0, scale: s, duration: 0 },
            { angle: -6, duration: 120, yoyo: true, ease: 'Sine.easeOut' },
          ],
        });
        break;
      case 'rock':
        // A cradle (the banana): wide rocks that settle.
        this.tweens.chain({
          targets: img,
          tweens: [
            { angle: -14, duration: 220, ease: 'Sine.easeInOut' },
            { angle: 12, duration: 300, ease: 'Sine.easeInOut' },
            { angle: -7, duration: 260, ease: 'Sine.easeInOut' },
            { angle: 0, duration: 240, ease: 'Sine.easeOut' },
          ],
        });
        break;
      case 'turn':
        this.tweens.chain({
          targets: img,
          tweens: [
            { scaleX: -s, y: y - pitch * 0.06, duration: 380, ease: 'Sine.easeInOut' },
            { scaleX: s, y, duration: 380, ease: 'Sine.easeInOut' },
          ],
        });
        break;
      case 'jiggle':
        this.tweens.chain({
          targets: img,
          tweens: [
            { scaleX: s * 1.14, scaleY: s * 0.88, duration: 90 },
            { scaleX: s * 0.9, scaleY: s * 1.12, duration: 90 },
            { scaleX: s * 1.1, scaleY: s * 0.92, duration: 90 },
            { scaleX: s * 0.95, scaleY: s * 1.06, duration: 90 },
            { scaleX: s, scaleY: s, duration: 120 },
          ],
        });
        break;
    }
  }

  /** A four-point star flares on a treasure's highlight (upper left). */
  private starFlare(img: Phaser.GameObjects.Image): void {
    const star = this.add.image(img.x - img.displayWidth * 0.25, img.y - img.displayHeight * 0.2, 'star').setDepth(D.fx + 2).setBlendMode(Phaser.BlendModes.ADD).setScale(0.2);
    this.tweens.add({ targets: star, scale: 1.3, angle: 90, alpha: { from: 1, to: 0 }, duration: 700, delay: 120, ease: 'Sine.easeOut', onComplete: () => star.destroy() });
  }

  private flyToCollection(reward: Reward): void {
    this.ctrl.sfx('reward-fly');
    const c = this.celebration;
    if (!c || !this.treasure) return;
    const btn = this.ui.rectOf('collection');
    const from = { x: this.treasure.x, y: this.treasure.y };
    const to = btn ? { x: btn.x + btn.width / 2, y: btn.y + btn.height / 2 } : { x: this.vw - 40, y: 40 };
    const flyer = this.add.image(from.x, from.y, this.stillKey(reward.treasureId)).setDepth(D.fly);
    const s0 = this.treasure.scaleX;
    flyer.setScale(s0);
    // A rigged treasure keeps its parts in flight: no switch to the still image.
    if (this.treasureRig) this.follow(flyer, reward.treasureId, 'treasure');
    c.flyer = flyer;
    this.treasure.setVisible(false);
    this.treasureGlow?.setVisible(false);
    this.treasureFlown = true;
    const s1 = Math.min(s0, 44 / Math.max(flyer.width, flyer.height));
    const arc = Math.max(80, Math.abs(to.x - from.x) * 0.25);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 760,
      ease: 'Sine.easeInOut',
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        flyer.setPosition(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t - Math.sin(Math.PI * t) * arc);
        flyer.setScale(s0 + (s1 - s0) * t).setAngle(360 * t);
      },
      onComplete: () => {
        this.sparkle.explode(10, to.x, to.y);
        this.ctrl.sfx('chest');
        if (reward.firstFind) this.time.delayedCall(450, () => this.ctrl.sfx('badge'));
        this.ui.pulse('collection');
        flyer.destroy();
        if (c.flyer === flyer) c.flyer = null;
      },
    });
  }

  private cancelCelebration(): void {
    const c = this.celebration;
    if (!c) return;
    for (const t of c.timers) t.remove();
    c.flyer?.destroy();
    this.stopRun?.();
    this.stopRun = null;
    this.celebration = null;
    if (this.chest) this.chestHome(true);
    this.clearFriendGlow();
    this.undim();
  }

  /**
   * The ceremony ends (or is skipped: a tap, a resize). A tap during a new
   * treasure's act 1 goes straight to act 2; a resize ends in the solved maze.
   */
  private finishCelebration(skipped: boolean, resized = false): void {
    const c = this.celebration;
    if (!c || c.done) return;
    if (skipped && !resized && c.reward.firstFind && !c.journey && !this.reduced && this.chestReady()) {
      for (const t of c.timers) t.remove();
      c.timers = [];
      const spots = this.stageSpots();
      const t = this.treasure;
      if (t) this.tweens.killTweensOf(t);
      this.undim();
      if (spots && t) t.setPosition(spots.hero.x, spots.hero.y).setScale(spots.hero.size / Math.max(t.width, t.height)).setAngle(0);
      this.stampAllPrints();
      this.startJourney();
      return;
    }
    c.done = true;
    for (const t of c.timers) t.remove();
    if (skipped) {
      if (c.flyer) {
        this.tweens.killTweensOf(c.flyer);
        c.flyer.destroy();
        c.flyer = null;
      }
      this.treasureFlown = true;
      this.treasure?.setVisible(false);
      this.treasureGlow?.setVisible(false);
      this.undim();
      this.chestHome(true);
      if (!this.chest) this.ui.pulse('collection');
      if (resized) {
        // The board moved: prints and the line are read again in the new layout.
        this.stopRun?.();
        this.stopRun = null;
        this.clearPrints();
        this.solvedTrail = this.trailPointsOnScreen();
      }
      if (!this.reduced) this.stampAllPrints();
    }
    // The solved line's glow eases off instead of going out in one frame.
    if (this.reduced) this.drawTrail(false);
    else {
      const k = { v: 1 };
      this.tweens.add({ targets: k, v: 0, duration: 300, delay: c.journey ? 600 : 0, onUpdate: () => this.drawTrail(k.v), onComplete: () => this.drawTrail(false) });
    }
    this.ctrl.finishCelebration();
  }

  /** Prints for a skipped run: all at once, no patter. */
  private stampAllPrints(): void {
    const { layout, session } = this.ctrl.state;
    if (!layout || this.prints.length || this.solvedTrail.length < 2) return;
    printStamps(this.solvedTrail, layout.transform.pitch, session?.characterId === 'giganto').forEach((st) => this.pressPrint(st));
  }

  // ---------------------------------------------------------------------------
  // Small living details (owner request, 14 Oct 2026)

  /** Sand kicked up under the drawing tip (a few grains, rate-limited). */
  private sandPuff(): void {
    const { layout, drawing } = this.ctrl.state;
    const end = this.ctrl.engine?.endpoint;
    if (!drawing || !layout || !end || this.reduced) return;
    const p = toScreen(layout.transform, end);
    const now = this.time.now;
    if (now - this.lastPuff.t < 90 || Math.hypot(p.x - this.lastPuff.x, p.y - this.lastPuff.y) < 14) return;
    this.lastPuff = { t: now, x: p.x, y: p.y };
    this.sand.emitParticleAt(p.x, p.y, 3);
  }

  /**
   * A quick hop with squash and stretch (springy landing). The friends are
   * busts cut at the waist, so the base may lift only within its hidden band
   * below the screen; the rest of the hop's height comes from the stretch.
   * Always starts from the resting pose, and never stacks on a running hop.
   */
  /** Where a friend's head is on screen (the top of her painted content). */
  private friendHead(a: CharacterActor): { x: number; y: number; r: number } {
    const s = a.sprite;
    const c = ASSETS.characters[a.id].content;
    const dir = s.flipX ? -1 : 1;
    const x = s.x + dir * (c.x + c.w / 2 - s.originX) * s.displayWidth;
    const y = s.y - s.displayHeight * (1 - c.y) + s.displayHeight * 0.16;
    return { x, y, r: c.w * s.displayWidth * 0.5 };
  }

  /**
   * Sparkles around the friend's head when her cheer lands, and a few on each
   * later pump, in her temperament (count, spread, tint). Code-drawn star only.
   */
  private friendSparkle(a: CharacterActor, kind: 'land' | 'pump' | 'stomp', t: Temperament): void {
    if (kind === 'stomp') {
      this.friendStomp(a);
      return;
    }
    if (this.reduced || t.sparkles <= 0 || !a.sprite.visible || a.sprite.alpha < 0.5 || a !== this.companion) return;
    const head = this.friendHead(a);
    const n = kind === 'land' ? t.sparkles : Math.max(1, Math.round(t.sparkles / 5));
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
      const d = head.r * (0.55 + Math.random() * 0.6);
      this.sparkle.emitParticleAt(head.x + Math.cos(ang) * d, head.y + Math.sin(ang) * d * 0.8, 1);
    }
    if (kind === 'land') this.cheerRing(head.x, head.y, head.r * 1.1 * t.spark, t.tint);
  }

  /**
   * Giganto's stomp at the solve: the ground answers, like his footsteps on the
   * welcome screen but close by. A short shake, the near "bum", every plant
   * shivers, and a few leaves jump at his feet. No light, no sparkles.
   */
  private friendStomp(a: CharacterActor): void {
    if (this.reduced || a !== this.companion || !a.sprite.visible || a.sprite.alpha < 0.5) return;
    this.cameras.main.shake(200, 0.004);
    this.ctrl.sfx('bum');
    this.ambient.shiver(4.2);
    const b = a.sprite.getBounds();
    const y = this.vh - 10;
    for (const k of [-0.2, 0.2]) {
      const x = Math.min(this.vw - 24, Math.max(24, b.centerX + b.width * k));
      confettiBurst(this, rigFor('confetti'), x, y, 26, D.foreground + 1, 4);
    }
  }

  /** A soft, expanding light ring (the land of a cheer). */
  private cheerRing(x: number, y: number, r: number, tint: number): void {
    const img = this.add.image(x, y, 'spark').setDepth(D.companion - 1).setBlendMode(Phaser.BlendModes.ADD).setTint(tint).setAlpha(0.55);
    const size = (r * 2) / img.width;
    img.setScale(size * 0.6);
    this.tweens.add({ targets: img, scale: size * 1.25, alpha: 0, duration: 520, ease: 'Quad.easeOut', onComplete: () => img.destroy() });
  }

  /** The glow behind her while she takes in the gift: in over 400 ms, held, out over 500 ms. */
  private friendGlow(a: CharacterActor, holdMs: number): void {
    if (this.reduced || a.currentTier !== 'corner') return;
    const head = this.friendHead(a);
    const t = temperOf(a.id);
    const img = this.add.image(head.x, head.y + head.r * 0.4, 'spark').setDepth(D.companion - 1).setBlendMode(Phaser.BlendModes.ADD).setTint(t.tint).setAlpha(0);
    const size = (head.r * 3.2) / img.width;
    img.setScale(size * 0.8);
    this.clearFriendGlow();
    this.friendGlowImg = img;
    this.tweens.add({ targets: img, alpha: 0.42, scale: size, duration: 400, ease: 'Sine.easeOut' });
    // A slow swell while it holds (two breaths), then out; never longer than the hold.
    this.tweens.add({ targets: img, scale: size * 1.06, duration: 900, delay: 400, yoyo: true, repeat: 0, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: img, alpha: 0, duration: 500, delay: holdMs + 400, onComplete: () => this.clearFriendGlow(img) });
  }

  /** Remove the glow behind the friend (all of it, or only `img` if it is still the current one). */
  private clearFriendGlow(img: Phaser.GameObjects.Image | null = this.friendGlowImg): void {
    if (!img || img !== this.friendGlowImg) {
      if (img) {
        this.tweens.killTweensOf(img);
        img.destroy();
      }
      return;
    }
    this.tweens.killTweensOf(img);
    img.destroy();
    this.friendGlowImg = null;
  }

  private hop(sprite: Phaser.GameObjects.Sprite, height: number): void {
    // A friend rising through or sinking into her bush finishes that first.
    if (!this.atRest(sprite)) return;
    const now = this.time.now;
    if (now < ((sprite.getData('hopUntil') as number | undefined) ?? 0)) return;
    sprite.setData('hopUntil', now + 520);
    // One hop sound at a time: hops in a ceremony are seconds apart, never a rattle.
    if (now - this.lastHopSound > 1500) {
      this.lastHopSound = now;
      this.ctrl.sfx('hop', 0.6);
    }
    const y = (sprite.getData('restY') as number | undefined) ?? sprite.y;
    const base = (sprite.getData('baseScale') as number | undefined) ?? sprite.scaleY;
    const h = sprite.displayHeight * height;
    const lift = Math.min(h, Math.max(0, (y - this.vh) * 0.5));
    const stretch = (h - lift) / Math.max(1, sprite.displayHeight);
    sprite.setY(y).setScale(base);
    this.tweens.chain({
      targets: sprite,
      tweens: [
        { scaleX: base * 1.04, scaleY: base * 0.95, duration: 90, ease: 'Sine.easeOut' },
        { y: y - lift, scaleX: base * (0.97 - stretch * 0.4), scaleY: base * (1.04 + stretch), duration: 170, ease: 'Quad.easeOut' },
        { y, scaleX: base, scaleY: base, duration: 160, ease: 'Quad.easeIn' },
        { scaleX: base * 1.03, scaleY: base * 0.97, duration: 70, yoyo: true, ease: 'Sine.easeOut' },
      ],
    });
  }

  private clearPrints(): void {
    for (const p of this.prints) {
      this.tweens.killTweensOf(p);
      p.destroy();
    }
    this.prints = [];
  }

  /** Prints sink into the sand in walk order (≤ 600 ms in all) when the next maze comes. */
  private sinkPrints(): void {
    const prints = this.prints;
    this.prints = [];
    if (this.reduced) {
      for (const p of prints) p.destroy();
      return;
    }
    const gap = Math.min(30, 380 / Math.max(1, prints.length));
    prints.forEach((p, i) => {
      this.tweens.killTweensOf(p);
      this.tweens.add({ targets: p, scale: p.scale * 0.85, alpha: 0, duration: 220, delay: i * gap, ease: 'Sine.easeIn', onComplete: () => p.destroy() });
    });
  }

  /** The solved line draws itself back from the entrance into the clearing (320 ms, ease-in), shedding gold. */
  private retractTrail(): void {
    const pts = this.solvedTrail;
    this.solvedTrail = [];
    if (pts.length < 2 || this.reduced) return;
    const g = this.add.graphics().setDepth(D.trail);
    const w = this.inkWidth();
    const lens = [0];
    for (let i = 1; i < pts.length; i++) lens.push((lens[i - 1] as number) + Math.hypot((pts[i] as Point).x - (pts[i - 1] as Point).x, (pts[i] as Point).y - (pts[i - 1] as Point).y));
    const total = lens[lens.length - 1] as number;
    let shed = 0;
    this.tweens.addCounter({
      from: 0,
      to: total,
      duration: 320,
      ease: 'Cubic.easeIn',
      onUpdate: (tw) => {
        const d = tw.getValue() ?? 0;
        let i = 1;
        while (i < pts.length - 1 && (lens[i] as number) < d) i++;
        const a = pts[i - 1] as Point;
        const b = pts[i] as Point;
        const seg = Math.max(1e-6, (lens[i] as number) - (lens[i - 1] as number));
        const t = Math.min(1, Math.max(0, (d - (lens[i - 1] as number)) / seg));
        const head = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
        const rest = [head, ...pts.slice(i)];
        g.clear();
        this.strokeTrail(g, rest, w + 4, TRAIL.outline);
        this.strokeTrail(g, rest, w, TRAIL.core);
        if (shed < 8 && d / total > shed / 8) {
          shed++;
          this.sparkle.emitParticleAt(head.x, head.y, 1);
        }
      },
      onComplete: () => g.destroy(),
    });
  }

  /**
   * The sleepy friend: after a long quiet spell on the maze, the host closes its
   * eyes and little "z" letters float up; any tap or drawing wakes it with a wave.
   */
  private sleepyFriend(time: number): void {
    const st = this.ctrl.state;
    const c = this.companion;
    if (!c || c.currentTier !== 'corner' || c.isSleeping) return;
    if (st.screen !== 'play' || st.drawing || st.celebrating || st.overlay) {
      this.lastActivity = Math.max(this.lastActivity, time - 30000);
      return;
    }
    if (time - this.lastActivity < 50000) return;
    c.sleep();
    // A very quiet snore while it sleeps (stops with a yawn when it wakes).
    this.ctrl.audio.loop('snore', 0.5);
    if (this.reduced) return;
    this.zTimer = this.time.addEvent({ delay: 1500, loop: true, callback: () => this.floatZ(), callbackScope: this });
    this.floatZ();
  }

  private floatZ(): void {
    const L = this.ctrl.state.layout;
    if (!L || !this.companion?.isSleeping) return;
    const v = L.friendVisible;
    const x = v.x + v.w * (L.corner === 'left' ? 0.7 : 0.3);
    const y = v.y + v.h * 0.12;
    const z = this.add
      .text(x, y, 'z', { fontFamily: '"Baloo 2", sans-serif', fontStyle: '800', fontSize: `${Math.round(Math.max(18, v.h * 0.09))}px`, color: '#fff8e6', stroke: '#6a4a26', strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(D.companion + 1)
      .setAlpha(0)
      .setScale(0.6);
    const dir = L.corner === 'left' ? 1 : -1;
    this.tweens.add({ targets: z, alpha: { from: 0, to: 1 }, duration: 300 });
    this.tweens.add({
      targets: z,
      y: y - v.h * 0.35,
      x: x + dir * v.w * 0.18,
      scale: 1.15,
      angle: dir * 12,
      duration: 2400,
      ease: 'Sine.easeOut',
      onComplete: () => z.destroy(),
    });
    this.tweens.add({ targets: z, alpha: 0, delay: 1700, duration: 700 });
  }

  private wakeCompanion(): void {
    this.zTimer?.remove();
    this.zTimer = null;
    const c = this.companion;
    if (!c) return;
    c.wake();
    this.ctrl.audio.stopLoop('snore');
    this.ctrl.sfx('yawn', 0.8);
    if (!this.reduced) this.hop(c.sprite, 0.03);
  }

  /** Now and then on the welcome screen, Giganto stomps somewhere nearby. */
  private distantFootsteps(time: number): void {
    const st = this.ctrl.state;
    const idle = st.screen === 'welcome' && !st.opening && !st.overlay && !this.reduced && !this.gestures?.busy;
    if (!idle) {
      this.nextFootsteps = Math.max(this.nextFootsteps, time + 20000);
      return;
    }
    if (time < this.nextFootsteps) return;
    this.nextFootsteps = time + 45000 + Math.random() * 35000;
    const giganto = this.cast.find((a) => a.id === 'giganto');
    [0, 520].forEach((delay) =>
      this.time.delayedCall(delay, () => {
        if (this.ctrl.state.screen !== 'welcome') return;
        this.ctrl.sfx('bum-far');
        this.cameras.main.shake(140, 0.0018);
        this.ambient.shiver(2.6);
        if (giganto) this.hop(giganto.sprite, 0.02);
      }),
    );
  }

  // ---------------------------------------------------------------------------

  override update(time: number): void {
    // Coalesce multiple pointermove samples within one frame into a single trail rebuild.
    if (this.trailDirty) this.drawTrail();
    // Scene clock (not the loop's time): it is the clock the celebration starts on.
    if (this.treasureRig && this.treasure) this.treasureRig.sync(this.treasure, this.time.now);
    this.rigs.sync(this.time.now);
    this.visitors.update(this.time.now);
    this.ambient.update(time);
    this.place.update();
    this.life?.update(this.time.now);
    this.distantFootsteps(time);
    this.sleepyFriend(time);
    this.gestures?.update();
    this.companion?.watch(() => watchTrail(this.ctrl.engine, this.ctrl.state.layout, this.ctrl.state.screen));
    if (this.ring.visible) {
      const size = (this.ring.getData('size') as number) || 60;
      const phase = (time % 1600) / 1600;
      const k = this.reduced ? 1 : 0.75 + phase * 0.5;
      this.ring.setDisplaySize(size * k, size * k).setAlpha(this.reduced ? 0.8 : 1 - phase * 0.85);
    }
    if (this.markerGlow.visible && !this.reduced) {
      const w = this.inkWidth();
      const k = 1 + Math.sin(time / 260) * 0.12;
      this.markerGlow.setDisplaySize(w * 6 * k, w * 6 * k);
    }
  }
}

interface Celebration {
  timers: Phaser.Time.TimerEvent[];
  flyer: Phaser.GameObjects.Image | null;
  done: boolean;
  reward: Reward;
  /** The treasure has begun its performance (on its parts, or on the still when they are not here). */
  found: boolean;
  /** Act 2 (the collection) has started. */
  journey: boolean;
}

interface PrintStamp {
  x: number;
  y: number;
  a: number;
  /** Distance along the line where the light presses it. */
  d: number;
  size: number;
}

/** Prints on the sand just beside the solved line, alternating feet. */
function printStamps(pts: Point[], pitch: number, big: boolean): PrintStamp[] {
  const step = pitch * (big ? 0.66 : 0.58);
  const size = pitch * (big ? 0.27 : 0.21);
  const side = pitch * 0.1;
  const out: PrintStamp[] = [];
  let carry = step * 0.5;
  let walked = 0;
  let n = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as Point;
    const b = pts[i] as Point;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const dir = Math.atan2(b.y - a.y, b.x - a.x);
    let d = carry;
    while (d <= len) {
      const k = d / len;
      const s = n++ % 2 === 0 ? 1 : -1;
      // A real walk is never perfectly even: a little turn and size from print to print.
      const j = Math.sin(n * 12.9898) * 43758.5453;
      const r = j - Math.floor(j);
      out.push({ x: a.x + (b.x - a.x) * k - Math.sin(dir) * side * s, y: a.y + (b.y - a.y) * k + Math.cos(dir) * side * s, a: dir + (r - 0.5) * 0.3 + s * 0.12, d: walked + d, size: size * (0.92 + r * 0.16) });
      d += step;
    }
    carry = d - len;
    walked += len;
  }
  return out;
}

/** The texture of one treasure (its still, its painted parts): it comes and goes with its maze. */
const isTreasureArt = (key: string): boolean => key.startsWith('tr-') || (key.startsWith('rig-') && key !== RIG_ATLAS_KEY);

/** One plain colour (a backdrop whose picture is missing). */
function flatTexture(color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = color;
    g.fillRect(0, 0, 16, 16);
  }
  return c;
}

function mixColor(a: number, b: number, t: number): number {
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(a), Phaser.Display.Color.ValueToColor(b), 100, Math.round(t * 100));
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
}
