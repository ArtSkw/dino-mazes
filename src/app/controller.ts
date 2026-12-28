/**
 * The single owner of game state (DEVELOPMENT_PLAN.md §2, §4.3).
 *
 * UI and renderer send commands here and subscribe to the resulting state and
 * events; neither keeps its own copy of trail or completion state.
 *
 * Flow: loading → welcome → intro (character + treasure) → play (ready /
 * drawing / paused) → solved + celebrating → reward → next intro.
 * Collection and settings are overlays and never create sessions.
 */
import { CHARACTERS, GIGANTO_GENERIC, INTRO_PROMPT, TREASURE_OBJECT, TREASURES, VOICES, questById } from '../data/content';
import type { HillMusicMode } from '../data/hillMusic';
import { t, type StringKey } from '../data/i18n';
import { GENERATOR_VERSION, generateMaze, introMaze, profileFor, rebuildMaze, turnMaze, turnPoint } from '../domain/maze';
import { PHONE_LEVEL, award, capDifficulty, levelFor, selectNextQuest, specialDifficulty, type Selection } from '../domain/progress';
import { createRng, freshSeed } from '../domain/rng';
import { TrailEngine, computeHint, type Dir, type Hint } from '../domain/trail';
import type { CharacterId, Difficulty, Lang, Localized, Maze, Point, SaveV1, Session, Settings, TreasureId } from '../domain/types';
import { friendFrame } from '../game/assets';
import type { MusicId, SoundBoard, Sfx, Speaker } from '../game/audio';
import { GREETERS, greetingCuts, mouthOf, RUSTLE, type Greeter, type Hello } from '../game/openingVoices';
import { worldFor, type WorldId, type WorldPolicy } from '../game/worlds';
import { computeLayout, fitGrid, isPhone, type Layout } from '../platform/layout';
import { restartedSave, type LoadStatus, type SaveStore } from '../storage/save';

export type Screen = 'loading' | 'welcome' | 'intro' | 'play' | 'reward';
/**
 * Full story (first launch of the day), short greeting (later launches), or a plain fade (reduced
 * motion).
 */
export type OpeningMode = 'hill' | 'hill-return' | 'fade';
export type OpeningPolicy = 'auto' | 'off' | OpeningMode;

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Which opening plays (src/game/openingHill.ts): pure, so it can be tested. */
export function decideOpening(policy: OpeningPolicy, reducedMotion: boolean, shownOn: string | undefined, today: string): OpeningMode | null {
  if (policy === 'off') return null;
  if (reducedMotion) return 'fade';
  if (policy !== 'auto') return policy;
  return shownOn === today ? 'hill-return' : 'hill';
}
export type Overlay = 'collection' | 'settings' | null;

export interface Reward {
  sessionId: string;
  treasureId: TreasureId;
  firstFind: boolean;
  count: number;
}

export interface AppState {
  screen: Screen;
  overlay: Overlay;
  settings: Settings;
  reducedMotion: boolean;
  session: Session | null;
  maze: Maze | null;
  layout: Layout | null;
  celebrating: boolean;
  reward: Reward | null;
  canContinue: boolean;
  storage: LoadStatus;
  /** True until the first drawing input on the introductory maze (hand demo). */
  showHandDemo: boolean;
  /** Opening animation planned at boot (shown while loading as closed curtains). */
  openingPlan: OpeningMode | null;
  /** Opening animation currently playing on the welcome screen. */
  opening: OpeningMode | null;
  /**
   * Loaded, curtains closed, waiting for the first tap (owner request, 15 Oct
   * 2026): browsers allow sound only after a tap, and the opening's footsteps
   * and theme deserve to be heard.
   */
  awaitingTap: boolean;
  /** Drawing is connected right now (finger/mouse down and following). */
  drawing: boolean;
  loadError: boolean;
  /** The world on screen. The welcome screen is always the jungle; it changes only behind closed curtains. */
  world: WorldId;
  /**
   * On the way to another place: the leaf curtains are shut or closing, input rests. `giant`: Giganto's maze ended the last one.
   * `quick`: between the first screen and a place the child knows, everybody is there as the leaves part.
   */
  travel: { to: WorldId; giant: boolean; quick: boolean; arriving?: true } | null;
}

export type GameEvent =
  | { type: 'state' }
  | { type: 'maze' }
  /** Close the curtains on the way to `state.travel.to`; the renderer calls `arrive()` behind them. */
  | { type: 'travel' }
  /** A tap while the new place is still empty: the friend and the quest come at once. */
  | { type: 'arrival-skip' }
  | { type: 'trail' }
  | { type: 'trail-reset' }
  | { type: 'drawing-start' }
  | { type: 'drawing-stop'; lost: boolean }
  | { type: 'solved'; reward: Reward }
  | { type: 'skip-celebration' }
  | { type: 'hint'; hint: Hint }
  | { type: 'hint-ready' }
  | { type: 'talk'; characterId: string; ms: number; /** How far the voice opens the mouth now; absent when nothing is said aloud. */ lips?: (since: number, ahead?: number) => number | null }
  | { type: 'opening-skip' }
  | { type: 'wave'; characterId: string }
  | { type: 'treasure-tap'; treasureId: TreasureId }
  | { type: 'reveal' }
  /** `turned`: the maze was turned to fit a rotated screen (same maze, new board). */
  | { type: 'layout'; turned?: boolean }
  | { type: 'announce'; text: string }
  | { type: 'collection-pulse' };

type Listener = (e: GameEvent) => void;

export interface Viewport {
  width(): number;
  height(): number;
}

const HINT_COOLDOWN_MS = 2600;
/**
 * The butterfly hint stays away until the child has pressed "Wróć" this many
 * times in the same maze: first they try on their own (owner decision, 2026-10-13).
 */
export const HINT_AFTER_RESETS = 3;
const CELEBRATION_GUARD_MS = 6000;

export class Controller {
  readonly store: SaveStore;
  readonly sound: SoundBoard;
  private viewport: Viewport;
  private listeners = new Set<Listener>();
  private rng = createRng(freshSeed(), 'content');
  engine: TrailEngine | null = null;
  state: AppState;
  private lastHintAt = -Infinity;
  private celebrationGuard = 0;
  private systemReducedMotion = false;
  /** Taps on the companion in the current maze (drives which line it says). */
  private talks = 0;
  private musicNow: MusicId | null = null;
  /** Which world a maze is played in: progress decides, unless the dev switch holds one (main.ts). */
  worlds: WorldPolicy = 'auto';
  /** What waits for the curtains to close (see `enter`). */
  private onArrival: (() => void) | null = null;
  /** Length of the last spoken greeting / maze line (ms, 0 when silent), for bubble timing. */
  greetMs = 0;
  talkMs = 0;

  constructor(store: SaveStore, sound: SoundBoard, viewport: Viewport) {
    this.store = store;
    this.sound = sound;
    this.viewport = viewport;
    const save = store.get();
    sound.setChannels(channels(save.settings));
    this.state = {
      screen: 'loading',
      overlay: null,
      settings: save.settings,
      reducedMotion: save.settings.motion === 'reduced',
      session: null,
      maze: null,
      layout: null,
      celebrating: false,
      reward: null,
      canContinue: !!save.activeSession,
      storage: store.status,
      showHandDemo: false,
      openingPlan: null,
      opening: null,
      awaitingTap: false,
      drawing: false,
      loadError: false,
      world: 'jungle',
      travel: null,
    };
  }

  // ---------------------------------------------------------------------------
  // Subscription

  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: GameEvent): void {
    for (const fn of this.listeners) fn(e);
  }

  private set(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch };
    if ('screen' in patch || 'opening' in patch || 'overlay' in patch) this.music();
    this.emit({ type: 'state' });
  }

  get lang(): Lang {
    return this.state.settings.lang;
  }

  tr(key: StringKey, vars?: Record<string, string | number>): string {
    return t(this.lang, key, vars);
  }

  sfx(name: Sfx, gain?: number, pan?: number, rate?: number): void {
    this.sound.play(name, gain, pan, rate);
  }

  get audio(): SoundBoard {
    return this.sound;
  }

  /**
   * Say a line aloud in a friend's or the narrator's voice (when it has a
   * clip and voices are on). Returns the clip's length in ms (0 if silent).
   */
  speak(speaker: Speaker, text: string): number {
    return Math.round(this.sound.say(this.lang, speaker, text) * 1000);
  }

  /** The narrator reads the quest card (after the friend has arrived on stage). */
  narrateQuest(): void {
    const text = this.questPrompt();
    if (text) this.speak('narrator', text);
  }

  /** Background music follows the screen: a calm bed on the welcome screen, silence in mazes. */
  private music(): void {
    const { screen, opening, overlay } = this.state;
    // The hill leads its own sound (openingHill.ts score).
    if (opening === 'hill' || opening === 'hill-return') return;
    const want: MusicId | null = screen === 'welcome' && overlay !== 'settings' ? 'welcome-bed' : null;
    if (want === this.musicNow) return;
    if (want) this.sound.playMusic(want, true, 1.5);
    else this.sound.stopMusic(0.8);
    // The rainforest: full on the welcome screen, quieter but always there in the mazes.
    this.sound.setAmbience(screen === 'welcome' ? 1 : ['intro', 'play', 'reward'].includes(screen) ? 0.45 : 0);
    // The sleepy friend's snore never follows the child off the maze.
    if (screen !== 'play') this.sound.stopLoop('snore');
    this.musicNow = want;
  }

  /** It is time for the welcome screen's music; `cut`: the opening was cut short. */
  welcomeBed(ms: number, cut = false): void {
    this.musicNow = 'welcome-bed';
    this.sound.welcomeBed(ms, cut);
  }

  /** The hill's own music; `t`: ms since the tap. */
  hillMusic(mode: HillMusicMode, t: number): void {
    this.sound.playHill(mode, t / 1000);
  }

  /** What the opening is about to play, fetched while there is time; returns who will say hello. */
  prepareOpening(): Greeter {
    // Somebody else than last time.
    const others = GREETERS.filter((id) => id !== this.store.get().greetedBy);
    const who = others[Math.floor(Math.random() * others.length)] as Greeter;
    this.sound.prepareCuts(greetingCuts(who, this.lang));
    return who;
  }

  /** Giganto breathes out. */
  rumble(gain: number): void {
    this.sfx('giganto-rumble', gain);
    this.sound.stepBack();
  }

  /** The leaves part. */
  rustle(gain: number): void {
    this.sound.playCut(RUSTLE, gain);
  }

  /** One of the four small friends says hello as the opening lands: a word, now and then a laugh. */
  openingHello(who: Greeter): Hello {
    this.store.commit({ ...this.store.get(), greetedBy: who });
    const laugh = Math.random() < 0.35;
    const cut = greetingCuts(who, this.lang)[laugh ? 1 : 0];
    // A little over a line of speech: it is one word against the music.
    if (cut) this.sound.playCut(cut, 1.12);
    let says: ReturnType<typeof mouthOf> | null = null;
    const mouth = (since: number): number => {
      const voice = cut && this.sound.heard(cut);
      return voice ? (says ??= mouthOf(voice.getChannelData(0), voice.sampleRate))(since) : 0;
    };
    return { who, ms: (cut?.to ?? 0.8) * 1000, laugh, mouth };
  }

  private announce(text: string): void {
    this.emit({ type: 'announce', text });
  }

  setSystemReducedMotion(reduced: boolean): void {
    this.systemReducedMotion = reduced;
    this.set({ reducedMotion: this.state.settings.motion === 'reduced' || reduced });
  }

  // ---------------------------------------------------------------------------
  // Lifecycle

  /**
   * Decide the opening once at boot (after the system motion preference is
   * known), so the loader fetches only what that opening needs and the closed
   * curtains can stand in for the loading screen.
   */
  planOpening(policy: OpeningPolicy, today = localDate()): OpeningMode | null {
    const plan = decideOpening(policy, this.state.reducedMotion, this.store.get().openingShownOn, today);
    this.set({ openingPlan: plan });
    if (plan === 'hill') {
      const save = this.store.get();
      this.store.commit({ ...save, openingShownOn: today });
    }
    return plan;
  }

  ready(): void {
    // Art is missing: the loading screen stays, with its message and "try again" (ui.ts).
    if (this.state.loadError) return;
    // An opening with sound waits behind the closed curtains for the first tap.
    const plan = this.state.openingPlan;
    // Browsers that say sound may start on its own (Firefox's autoplay policy) skip the wait.
    if (plan && plan !== 'fade' && !this.sound.autoplayAllowed()) {
      this.set({ awaitingTap: true });
      return;
    }
    this.begin();
  }

  /** The first tap on the closed curtains: sound is allowed now, the opening plays. */
  start(): void {
    if (this.state.awaitingTap) this.begin();
  }

  private begin(): void {
    const save = this.store.get();
    this.set({ screen: 'welcome', canContinue: this.isResumable(save), opening: this.state.openingPlan, awaitingTap: false });
  }

  /** The renderer finished (or skipped) the opening: the welcome screen is live. */
  finishOpening(): void {
    if (this.state.opening) this.set({ opening: null, openingPlan: null });
  }

  /** Tap or key during the opening: jump straight to the welcome screen. */
  skipOpening(): void {
    if (this.state.opening) this.emit({ type: 'opening-skip' });
  }

  failLoading(): void {
    this.set({ loadError: true });
  }

  private isResumable(save: SaveV1): boolean {
    return !!save.activeSession && !!questById(save.activeSession.questId);
  }

  /** Any user gesture: unlock audio. */
  gesture(): void {
    this.sound.unlock();
  }

  /** Page hidden, blur, pagehide: pause input and persist. */
  pause(): void {
    if (this.engine?.connected) this.engine.end();
    if (this.state.drawing) this.set({ drawing: false });
    this.persistTrail(true);
  }

  // ---------------------------------------------------------------------------
  // Worlds

  /**
   * Run `go` in the world `to`: at once when that is the place on screen, otherwise behind the leaf
   * curtains. The first screen (`home`) is a place of its own, in the jungle's world.
   */
  private enter(to: WorldId, home: boolean, go: () => void, { giant = false, quick = home } = {}): void {
    if (to === this.state.world && home === (this.state.screen === 'welcome')) {
      go();
      return;
    }
    this.onArrival = go;
    // An overlay would also keep the renderer asleep (main.ts), and nobody would close the curtains.
    this.set({ travel: { to, giant, quick }, overlay: null });
    this.emit({ type: 'travel' });
  }

  /** The renderer has shut the curtains and set up the new world: the maze (or the welcome screen) goes in. Not `there`: it goes on where it was. */
  arrive(there = true): void {
    const { travel } = this.state;
    const go = this.onArrival;
    if (!travel || !go) return;
    this.onArrival = null;
    this.state = { ...this.state, world: there ? travel.to : this.state.world, travel: { ...travel, arriving: true } };
    go();
  }

  /** A quick way: the leaves part on it, and the quest card comes with them. Input is back once they are out of the way. */
  unveil(): void {
    if (!this.state.travel) return;
    const { to, giant, quick } = this.state.travel;
    this.set({ travel: { to, giant, quick } });
  }

  /** Arrived: input is back, and with it the quest card (it stays away while `travel.arriving`). */
  endTravel(): void {
    if (this.state.travel) this.set({ travel: null });
  }

  skipArrival(): void {
    if (this.state.travel?.arriving) this.emit({ type: 'arrival-skip' });
  }

  /** The world the child may walk into next from here, if it is another one (its pictures can be fetched ahead). */
  worldAhead(): WorldId | null {
    const { screen, session, world } = this.state;
    const save = this.store.get();
    let next: WorldId | null = null;
    if (screen === 'welcome') next = worldFor(this.worlds, save, save.activeSession);
    else if (session?.special) next = worldFor(this.worlds, session.status === 'solved' ? save : { gigantoCompleted: save.gigantoCompleted + 1 });
    return next === world ? null : next;
  }

  // ---------------------------------------------------------------------------
  // Welcome → session

  play(): void {
    if (this.state.screen !== 'welcome' || this.state.travel) return;
    const save = this.store.get();
    const active = save.activeSession;
    this.enter(worldFor(this.worlds, save, active), false, () => {
      if (active && this.restoreSession(active)) {
        this.announce(this.tr('srObjective'));
        return;
      }
      this.newSession();
      // (A new quest in another world: the child looks at the place first.)
    }, { quick: !!active || worldFor(this.worlds, save, active) === this.state.world });
  }

  /** Who waits in the maze behind "Graj", and with what: chosen before it is pressed, so that the pictures are at hand. */
  questAhead(): { characterId: CharacterId; treasureId: TreasureId; resumes: boolean } {
    const save = this.store.get();
    if (save.activeSession && this.isResumable(save)) return { ...save.activeSession, resumes: true };
    return { ...this.nextQuest(save).choice, resumes: false };
  }

  private chosen: { save: SaveV1; next: Selection } | null = null;

  /** Drawn once for a save, however often it is asked for (the settings do not count). */
  private nextQuest(save: SaveV1): Selection {
    const was = this.chosen?.save;
    if (!this.chosen || !(Object.keys(save) as Array<keyof SaveV1>).every((k) => k === 'settings' || was?.[k] === save[k])) this.chosen = { save, next: selectNextQuest(save, this.rng, save.questBag) };
    return this.chosen.next;
  }

  private restoreSession(s: Session): boolean {
    let maze: Maze;
    try {
      maze = rebuildMaze(s.seed, s.effectiveDifficulty, s.grid, s.intro, s.turned === true);
    } catch {
      return false;
    }
    if (s.layoutHash && maze.layoutHash !== s.layoutHash) return false;
    let session = s;
    // The screen may have been rotated since: the same maze, turned to fit.
    if (this.fitsBetterTurned(maze, s)) {
      maze = turnMaze(maze);
      session = { ...withTurned(s, !s.turned), trail: s.trail.map(turnPoint) };
    }
    const engine = new TrailEngine(maze);
    if (!engine.restore(session.trail)) {
      if (session.status === 'solved') return false;
      session = { ...session, trail: [], status: 'ready' };
    }
    if (session !== s) {
      const save = this.store.get();
      this.store.commit({ ...save, activeSession: session });
    }
    if (session.status === 'solved') {
      const count = this.store.get().collection[session.treasureId]?.count ?? 1;
      this.installMaze(maze, session, engine, {
        screen: 'reward',
        reward: { sessionId: session.id, treasureId: session.treasureId, firstFind: false, count },
      });
    } else {
      this.installMaze(maze, session, engine, { screen: 'play' });
    }
    return true;
  }

  /**
   * Install a maze and its session, then notify: 'maze' first (renderer rebuilds
   * board objects against the new state), then 'state'.
   */
  private installMaze(maze: Maze, session: Session, engine: TrailEngine, extra: Partial<AppState>): void {
    const layout = this.layoutFor(maze, session);
    this.engine = engine;
    this.talks = 0;
    this.applyTrailTolerances(layout);
    this.state = {
      ...this.state,
      maze,
      session,
      layout,
      celebrating: false,
      reward: null,
      drawing: false,
      overlay: null,
      showHandDemo: session.intro && session.trail.length === 0,
      ...extra,
    };
    this.emit({ type: 'maze' });
    this.emit({ type: 'state' });
  }

  private layoutFor(maze: Maze, session: Pick<Session, 'characterId'>): Layout {
    return computeLayout({
      vw: this.viewport.width(),
      vh: this.viewport.height(),
      grid: { cols: maze.width, rows: maze.height },
      entranceSide: maze.entrance.side,
      friend: friendFrame(session.characterId),
    });
  }

  private applyTrailTolerances(layout: Layout): void {
    const pitch = layout.transform.pitch;
    const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
    this.engine?.setOptions({
      resumeRadius: clamp(34 / pitch, 0.3, 0.45),
      entranceRadius: clamp(48 / pitch, 0.5, 0.8),
    });
  }

  /** Phones keep mazes simple (PHONE_LEVEL); the progress itself still counts. */
  private screenCap(d: Difficulty): Difficulty {
    return isPhone(this.viewport.width(), this.viewport.height()) ? capDifficulty(d, PHONE_LEVEL) : d;
  }

  private newSession(opts: { keepQuestOf?: Session; difficultyOverride?: Difficulty } = {}): void {
    let save = this.store.get();
    let session: Session;
    let maze: Maze;
    // No parent setting: the level grows with progress (every few mazes).
    const difficulty = levelFor(save);
    if (opts.keepQuestOf) {
      const prev = opts.keepQuestOf;
      const eff = this.screenCap(opts.difficultyOverride ?? prev.effectiveDifficulty);
      const fit = fitGrid(eff, this.viewport.width(), this.viewport.height(), friendFrame(prev.characterId));
      maze = this.freshMaze(eff, fit.grid, save);
      session = { ...withTurned(prev, false), id: freshSeed(), seed: maze.seed, effectiveDifficulty: eff, difficulty: prev.difficulty, grid: { cols: maze.width, rows: maze.height }, trail: [], status: 'ready', hintUsed: false, resets: 0, layoutHash: maze.layoutHash };
    } else {
      const sel = this.nextQuest(save);
      const choice = sel.choice;
      save = { ...save, questBag: sel.questBag };
      const eff = this.screenCap(choice.special ? specialDifficulty(difficulty) : difficulty);
      if (choice.intro) {
        maze = introMaze();
      } else {
        const fit = fitGrid(eff, this.viewport.width(), this.viewport.height(), friendFrame(choice.characterId));
        maze = this.freshMaze(eff, fit.grid, save);
      }
      session = {
        id: freshSeed(),
        questId: choice.quest.id,
        seed: maze.seed,
        generatorVersion: GENERATOR_VERSION,
        difficulty,
        effectiveDifficulty: choice.intro ? 'easy' : eff,
        grid: { cols: maze.width, rows: maze.height },
        intro: choice.intro,
        trail: [],
        status: 'ready',
        hintUsed: false,
        treasureId: choice.treasureId,
        characterId: choice.characterId,
        special: choice.special,
        ...(choice.promptKey ? { promptKey: choice.promptKey } : {}),
        layoutHash: maze.layoutHash,
      };
    }
    this.store.commit({ ...save, activeSession: session });
    this.installMaze(maze, session, new TrailEngine(maze), { screen: opts.keepQuestOf ? 'play' : 'intro', canContinue: true });
    if (opts.keepQuestOf) this.announce(this.tr('srObjective'));
  }

  /** New seeded maze that is not a repeat of the most recent layouts. */
  private freshMaze(eff: Difficulty, grid: { cols: number; rows: number }, save: SaveV1): Maze {
    const profile = profileFor(eff, grid);
    let maze = generateMaze(freshSeed(), profile);
    for (let i = 0; i < 5 && save.recentLayoutHashes.includes(maze.layoutHash); i++) {
      maze = generateMaze(freshSeed(), profile);
    }
    return maze;
  }

  /** "Szukajmy!" — reveal the maze. */
  reveal(): void {
    if (this.state.screen !== 'intro' || this.state.travel) return;
    this.set({ screen: 'play' });
    this.sfx('maze-reveal');
    this.emit({ type: 'reveal' });
    this.announce(this.tr('srObjective'));
  }

  // ---------------------------------------------------------------------------
  // Quest text

  questPrompt(session: Session | null = this.state.session): string {
    if (!session) return '';
    const quest = questById(session.questId);
    if (!quest) return '';
    let prompt: Localized = quest.prompt;
    if (session.intro) prompt = INTRO_PROMPT;
    if (session.promptKey === 'giganto-generic') prompt = GIGANTO_GENERIC.prompt;
    return prompt[this.lang];
  }

  characterName(session: Session | null = this.state.session): string {
    return session ? CHARACTERS[session.characterId].name[this.lang] : '';
  }

  // ---------------------------------------------------------------------------
  // Drawing input (logical board coordinates)

  private canDraw(): boolean {
    return this.state.screen === 'play' && !this.state.overlay && !this.state.travel && !this.state.celebrating && !!this.engine && !this.engine.solved;
  }

  pointerDown(p: Point): boolean {
    if (!this.canDraw()) return false;
    const engine = this.engine as TrailEngine;
    if (this.state.showHandDemo) this.set({ showHandDemo: false });
    const fresh = !engine.started;
    const r = engine.begin(p);
    if (!r) return false;
    // The first step on the path, not every touch that continues it.
    if (fresh) this.sfx('maze-start');
    this.afterMove(r, true);
    return true;
  }

  pointerMove(p: Point): void {
    if (!this.canDraw()) return;
    const engine = this.engine as TrailEngine;
    const wasConnected = engine.connected;
    if (!engine.started) {
      // Sliding into the entrance pad counts as starting inside it.
      if (!engine.canBegin(p)) return;
      const r = engine.begin(p);
      if (r) {
        this.sfx('maze-start');
        this.afterMove(r, true);
      }
      return;
    }
    const r = engine.move(p);
    this.afterMove(r, !wasConnected && engine.connected);
  }

  pointerUp(): void {
    if (!this.engine) return;
    const wasDrawing = this.engine.connected;
    this.engine.end();
    if (this.state.drawing) this.set({ drawing: false });
    if (wasDrawing) this.emit({ type: 'drawing-stop', lost: false });
    this.persistTrail(true);
  }

  private afterMove(r: { advanced: boolean; lost: boolean; solvedNow: boolean }, started: boolean): void {
    const engine = this.engine as TrailEngine;
    if (started) {
      if (!this.state.drawing) this.set({ drawing: true });
      this.emit({ type: 'drawing-start' });
    }
    if (r.advanced) {
      this.emit({ type: 'trail' });
      this.persistTrail(false);
    }
    if (r.lost) {
      this.set({ drawing: false });
      this.emit({ type: 'drawing-stop', lost: true });
    }
    if (r.solvedNow && engine.solved) this.onSolved();
  }

  key(dir: Dir): void {
    if (!this.canDraw()) return;
    const engine = this.engine as TrailEngine;
    if (this.state.showHandDemo) this.set({ showHandDemo: false });
    const first = !engine.started;
    const r = engine.keyStep(dir);
    if (!r) {
      const dirs = engine.availableDirections();
      this.announce(dirs.length ? this.tr('srCanGo', { dirs: dirs.map((d) => this.tr(d)).join(', ') }) : this.tr('srNoWay'));
      return;
    }
    if (first) this.emit({ type: 'drawing-start' });
    this.emit({ type: 'trail' });
    this.persistTrail(true);
    if (r.solvedNow) {
      this.onSolved();
      return;
    }
    const dirs = engine.availableDirections();
    this.announce(dirs.length ? this.tr('srCanGo', { dirs: dirs.map((d) => this.tr(d)).join(', ') }) : this.tr('srNoWay'));
  }

  /** "Wróć": clear the whole attempt in the same maze. No confirmation. */
  resetTrail(): void {
    if (this.state.screen !== 'play' || this.state.celebrating || !this.engine || this.engine.solved) return;
    // Only a reset that clears real drawing counts as a fresh start.
    const hadTrail = this.engine.started;
    this.engine.reset();
    const wasAvailable = this.hintAvailable();
    const resets = (this.state.session?.resets ?? 0) + (hadTrail ? 1 : 0);
    this.updateSession({ trail: [], status: 'ready', hintUsed: false, resets });
    this.store.flush();
    this.set({ drawing: false });
    this.emit({ type: 'trail-reset' });
    this.emit({ type: 'trail' });
    const ready = !wasAvailable && this.hintAvailable();
    this.announce(ready ? `${this.tr('srReset')} ${this.tr('hintReady')}` : this.tr('srReset'));
    if (ready) {
      this.emit({ type: 'hint-ready' });
      // Most players cannot read yet: the narrator says the butterfly is here.
      window.setTimeout(() => this.speak('narrator', this.tr('hintReady')), 900);
    }
  }

  /** The butterfly is offered only after a few fresh starts in this maze. */
  hintAvailable(): boolean {
    return (this.state.session?.resets ?? 0) >= HINT_AFTER_RESETS;
  }

  hint(): void {
    if (!this.canDraw() || !this.hintAvailable()) return;
    const now = performance.now();
    if (now - this.lastHintAt < HINT_COOLDOWN_MS) return;
    this.lastHintAt = now;
    const hint = computeHint(this.engine as TrailEngine);
    this.updateSession({ hintUsed: true });
    this.store.flush();
    this.emit({ type: 'hint', hint });
  }

  private updateSession(patch: Partial<Session>): void {
    const save = this.store.get();
    if (!save.activeSession || !this.state.session || save.activeSession.id !== this.state.session.id) return;
    const session = { ...save.activeSession, ...patch };
    this.store.commit({ ...save, activeSession: session });
    this.state = { ...this.state, session };
  }

  private persistTrail(immediate: boolean): void {
    const engine = this.engine;
    const active = this.state.session;
    if (!engine || !active || active.status === 'solved') return;
    const build = (): SaveV1 => {
      const save = this.store.get();
      if (!save.activeSession || save.activeSession.id !== active.id || save.activeSession.status === 'solved') return save;
      const session: Session = {
        ...save.activeSession,
        trail: engine.points.map((p) => ({ x: Math.round(p.x * 1e4) / 1e4, y: Math.round(p.y * 1e4) / 1e4 })),
        status: engine.started ? (engine.connected ? 'drawing' : 'paused') : 'ready',
      };
      if (this.state.session?.id === active.id) this.state = { ...this.state, session };
      return { ...save, activeSession: session };
    };
    if (immediate) this.store.commit(build());
    else this.store.stage(build);
  }

  // ---------------------------------------------------------------------------
  // Completion

  private onSolved(): void {
    const session = this.state.session;
    if (!session || this.state.celebrating) return;
    // Persist the final trail together with the award, atomically.
    const engine = this.engine as TrailEngine;
    const save0 = this.store.get();
    if (!save0.activeSession) return;
    const withTrail: SaveV1 = { ...save0, activeSession: { ...save0.activeSession, trail: engine.points.slice() } };
    const result = award(withTrail, {
      sessionId: session.id,
      questId: session.questId,
      treasureId: session.treasureId,
      special: session.special,
      intro: session.intro,
      layoutHash: session.layoutHash,
      now: new Date().toISOString(),
    });
    if (!result.awarded) return;
    this.store.commit(result.save);
    const count = result.save.collection[session.treasureId]?.count ?? 1;
    const reward: Reward = { sessionId: session.id, treasureId: session.treasureId, firstFind: result.firstFind, count };
    this.set({ celebrating: true, reward, drawing: false, session: result.save.activeSession ?? session });
    this.emit({ type: 'solved', reward });
    // Safety net: the reward is already saved; never let a stalled or hidden
    // renderer block the "Next adventure" button.
    window.clearTimeout(this.celebrationGuard);
    this.celebrationGuard = window.setTimeout(() => this.finishCelebration(), CELEBRATION_GUARD_MS);
    this.announce(this.tr('srSolved', { treasure: TREASURE_OBJECT[session.treasureId][this.lang] }));
  }

  /** Called by the renderer when the success performance ends (or is skipped). */
  finishCelebration(): void {
    window.clearTimeout(this.celebrationGuard);
    if (!this.state.celebrating) return;
    this.set({ celebrating: false, screen: 'reward' });
    this.emit({ type: 'collection-pulse' });
  }

  skipCelebration(): void {
    if (this.state.celebrating) this.emit({ type: 'skip-celebration' });
  }

  /** "Kolejna przygoda": exactly one new session per reward. */
  next(): void {
    const { screen, celebrating, travel, session } = this.state;
    if (screen !== 'reward' || celebrating || travel) return;
    this.enter(worldFor(this.worlds, this.store.get()), false, () => this.newSession(), { giant: session?.special === true });
  }

  // ---------------------------------------------------------------------------
  // Overlays and settings

  openOverlay(o: Exclude<Overlay, null>): void {
    if (this.state.travel) return;
    if (this.engine?.connected) this.pointerUp();
    // The parents' panel says whether saving works: find out now.
    if (o === 'settings') this.store.flush();
    this.set({ overlay: o });
  }

  closeOverlay(): void {
    if (this.state.overlay) this.set({ overlay: null });
  }

  private saveSettings(patch: Partial<Settings>, extra: Partial<SaveV1> = {}): void {
    const save = this.store.get();
    const settings = { ...save.settings, ...patch };
    this.store.commit({ ...save, ...extra, settings });
    this.sound.setChannels(channels(settings));
    this.set({ settings, reducedMotion: settings.motion === 'reduced' || this.systemReducedMotion });
  }

  setLang(lang: Lang): void {
    if (lang === this.lang && this.store.get().langChosen) return;
    this.saveSettings({ lang }, { langChosen: true });
  }

  toggleMute(): void {
    this.setMuted(!this.state.settings.muted);
  }

  setMuted(muted: boolean): void {
    if (muted === this.state.settings.muted) return;
    this.saveSettings({ muted });
    if (!muted) this.sfx('ui-wood', 0.7);
  }

  setMusic(music: boolean): void {
    if (music !== this.state.settings.music) this.saveSettings({ music });
  }

  setVoices(voices: boolean): void {
    if (voices !== this.state.settings.voices) this.saveSettings({ voices });
  }

  setMotion(motion: Settings['motion']): void {
    this.saveSettings({ motion });
  }

  /** Giganto's special quest may restart at the current normal level, no penalty: offered only where this screen's cap leaves that one easier. */
  canUseEasierMaze(): boolean {
    const s = this.state.session;
    return !!s && s.special && this.state.screen === 'play' && !this.state.travel && !this.state.celebrating && capDifficulty(s.effectiveDifficulty, this.screenCap(s.difficulty)) !== s.effectiveDifficulty;
  }

  easierMaze(): void {
    const s = this.state.session;
    if (!s || !this.canUseEasierMaze()) return;
    this.set({ overlay: null });
    this.newSession({ keepQuestOf: s, difficultyOverride: s.difficulty });
    this.emit({ type: 'trail-reset' });
  }

  /** There is something to start over from: a maze begun, one finished, or a treasure. */
  hasProgress(): boolean {
    const save = this.store.get();
    return !!this.state.session || !!save.activeSession || save.totalCompleted > 0 || Object.keys(save.collection).length > 0;
  }

  /**
   * "Zacznij grę od nowa" (parents' settings): treasures,
   * the current maze and all progress start over; settings stay. Back to the
   * welcome screen, where "Graj" begins with the tutorial maze again.
   */
  restartGame(): void {
    if (this.state.travel) return;
    if (this.engine?.connected) this.pointerUp();
    window.clearTimeout(this.celebrationGuard);
    this.store.commit(restartedSave(this.store.get()));
    this.store.flush();
    this.enter('jungle', true, () => {
      this.engine = null;
      this.set({ screen: 'welcome', overlay: null, session: null, maze: null, celebrating: false, reward: null, drawing: false, canContinue: false, showHandDemo: false });
    });
  }

  wave(characterId: string): void {
    // A friend on the welcome screen answers with its voice (greet); the pop only when voices are off.
    if (!this.state.settings.voices) this.sfx('friend-tap', 0.5);
    this.emit({ type: 'wave', characterId });
  }

  /** Taps per friend on the welcome screen (first: hello, then their own lines). */
  private greetings = new Map<string, number>();

  /** A tapped friend on the welcome screen says hello, then little things about itself. */
  greet(characterId: CharacterId): string {
    const n = this.greetings.get(characterId) ?? 0;
    this.greetings.set(characterId, n + 1);
    const voice = VOICES[characterId];
    const text = n === 0 ? voice.hello[this.lang] : (voice.lines[(n - 1) % voice.lines.length] as Localized)[this.lang];
    this.greetMs = this.speak(characterId, text);
    return text;
  }

  /**
   * The child tapped the corner companion. The first tap of every maze is the
   * quest in the friend's own voice; later taps alternate little things about
   * the friend with its own cheers, and the quest comes back every few taps.
   * Returns the line to show in the speech bubble.
   */
  talk(): string {
    const session = this.state.session;
    if (!session) return '';
    const n = this.talks++;
    const { lines, cheers } = VOICES[session.characterId];
    const cycle = lines.length + cheers.length + 1;
    const k = n % cycle;
    const i = Math.floor((k - 1) / 2);
    const line = k === 0 ? null : (k - 1) % 2 === 0 ? lines[i % lines.length] : cheers[i % cheers.length];
    const text = line ? line[this.lang] : this.askLine(session);
    // Mouth poses for as long as the clip plays (or roughly the time to read the line aloud).
    const spoken = this.speak(session.characterId, text);
    // The voice is the answer to the tap; the little pop plays only when nothing is said.
    if (spoken === 0) this.sfx('friend-tap', 0.5);
    this.talkMs = spoken;
    this.emit({ type: 'talk', characterId: session.characterId, ms: spoken > 0 ? spoken : Math.min(3200, Math.max(1200, 600 + text.length * 40)), ...(spoken > 0 ? { lips: this.lips() } : {}) });
    return text;
  }

  /** The mouth of the line that was just asked for, read off its recording while that is heard. */
  private lips(): (since: number, ahead?: number) => number | null {
    const line = this.sound.line();
    let says: ReturnType<typeof mouthOf> | null = null;
    return (_since, ahead = 0) => {
      const heard = line();
      return heard && (says ??= mouthOf(heard.recording.getChannelData(0), heard.recording.sampleRate))(heard.since + ahead);
    };
  }

  private askLine(session: Session): string {
    const quest = session.promptKey === 'giganto-generic' ? GIGANTO_GENERIC : (questById(session.questId) ?? GIGANTO_GENERIC);
    return quest.ask[this.lang].replace('{treasure}', TREASURES[session.treasureId].name[this.lang]);
  }

  tapTreasure(treasureId: TreasureId): void {
    this.sfx(`treasure-${treasureId}`);
    this.emit({ type: 'treasure-tap', treasureId });
  }

  goHome(): void {
    if (this.state.travel) return;
    if (this.engine?.connected) this.pointerUp();
    this.persistTrail(true);
    this.enter('jungle', true, () => this.set({ screen: 'welcome', overlay: null, canContinue: this.isResumable(this.store.get()), celebrating: false }));
  }

  // ---------------------------------------------------------------------------
  // Layout

  resize(): void {
    const { maze, session } = this.state;
    if (this.engine?.connected) this.pointerUp();
    if (!maze || !session) {
      this.emit({ type: 'layout' });
      return;
    }
    if (!this.state.celebrating && this.fitsBetterTurned(maze, session)) {
      this.turnBoard(maze, session);
      return;
    }
    const layout = this.layoutFor(maze, session);
    this.applyTrailTolerances(layout);
    this.set({ layout });
    this.emit({ type: 'layout' });
  }

  /**
   * True when the rotated screen gives the turned maze clearly wider corridors:
   * a wide maze on a portrait screen or a tall one in landscape (owner
   * decision, 16 Oct 2026). Square mazes never turn; the 2 % margin keeps a
   * nearly square screen from flipping the maze back and forth.
   */
  private fitsBetterTurned(maze: Maze, session: Pick<Session, 'characterId'>): boolean {
    if (maze.width === maze.height) return false;
    const now = this.layoutFor(maze, session).corridorPx;
    const turned = computeLayout({
      vw: this.viewport.width(),
      vh: this.viewport.height(),
      grid: { cols: maze.height, rows: maze.width },
      entranceSide: maze.entrance.side === 'bottom' ? 'right' : 'bottom',
      friend: friendFrame(session.characterId),
    }).corridorPx;
    return turned > now * 1.02;
  }

  /** The same maze and the trail drawn so far, turned to fit the rotated screen. */
  private turnBoard(maze: Maze, session: Session): void {
    const turned = turnMaze(maze);
    const engine = new TrailEngine(turned);
    const points = (this.engine?.points ?? session.trail).map(turnPoint);
    const kept = engine.restore(points);
    this.engine = engine;
    const layout = this.layoutFor(turned, session);
    this.applyTrailTolerances(layout);
    const status = session.status === 'solved' ? 'solved' : kept && engine.started ? 'paused' : 'ready';
    const next: Session = { ...withTurned(session, !session.turned), trail: kept ? engine.points.slice() : [], status };
    const save = this.store.get();
    if (save.activeSession?.id === session.id) this.store.commit({ ...save, activeSession: next });
    this.set({ maze: turned, session: next, layout });
    this.emit({ type: 'layout', turned: true });
  }

  /** Debug info for QA (shown only with ?debug=1). */
  debugInfo(): Record<string, string | number | boolean> {
    const m = this.state.maze;
    const s = this.state.session;
    const L = this.state.layout;
    return {
      seed: m?.seed ?? '-',
      generator: GENERATOR_VERSION,
      profile: m ? `${m.profile.difficulty} ${m.width}x${m.height}` : '-',
      requested: s?.difficulty ?? '-',
      branches: m?.metrics.branchChoices ?? 0,
      decisions: m?.metrics.decisionPoints ?? 0,
      solution: m?.metrics.solutionLength ?? 0,
      deadEnd: m?.metrics.maxDeadEndDepth ?? 0,
      fallback: m?.usedFallback ?? false,
      layout: m?.layoutHash ?? '-',
      corridorPx: L ? Math.round(L.corridorPx) : 0,
      points: this.engine?.points.length ?? 0,
      route: this.engine?.route.length ?? 0,
      storage: this.state.storage,
    };
  }
}

/** The session with `turned: true`, or without the field. */
function withTurned(session: Session, on: boolean): Session {
  const rest: Session = { ...session };
  delete rest.turned;
  return on ? { ...rest, turned: true } : rest;
}

/** The sound channels a parent's settings allow. */
function channels(s: Settings): { effects: boolean; music: boolean; voices: boolean } {
  return { effects: !s.muted, music: s.music, voices: s.voices };
}
