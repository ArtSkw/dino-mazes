/**
 * The game's sound (PRD §7, docs/SOUND_PLAN.md): effects, music and voices
 * made with ElevenLabs and mastered by tools/audio/master.mjs into
 * public/assets/audio (audioManifest.json).
 *
 *   - Three channels the parents switch separately: effects, music, voices.
 *   - Files are fetched and decoded on first need (effects and music right
 *     after the first gesture); until an effect is ready, a small synthesised
 *     stand-in plays, so a tap is never silent.
 *   - One voice at a time (a new line stops the previous one); music dips under
 *     speech. Effects vary their pitch a little, so repeats never sound
 *     mechanical.
 *   - Starts only after a user gesture, suspends while the page is hidden. No
 *     error buzzers, nothing continuous while drawing, no music in a maze.
 */
import manifest from '../data/audioManifest.json';
import { HILL_MUSIC, nextBeat, type HillMusicMode } from '../data/hillMusic';
import type { Lang } from '../domain/types';

export type Sfx = keyof typeof manifest.fx;
export type MusicId = keyof typeof manifest.music;
export type Speaker = 'bill' | 'tiny' | 'mazu' | 'rocky' | 'giganto' | 'narrator';
export interface Channels {
  effects: boolean;
  music: boolean;
  voices: boolean;
}
interface Clip {
  src: string;
  s: number;
}

const MUSIC_LEVEL = 0.8;
/** Voices sit a little under full level (owner, round 6: they stood out over everything). */
const VOICE_LEVEL = 0.7;
const DUCKED = 0.3;

/** Voice clips are looked up by the exact words shown (case and spacing aside). */
export function voiceKey(text: string): string {
  return text.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
}

const VOICE_INDEX: Record<string, Map<string, Clip>> = {};
for (const [lang, speakers] of Object.entries(manifest.voice as Record<string, Record<string, Record<string, Clip>>>)) {
  for (const [speaker, lines] of Object.entries(speakers)) {
    for (const [text, clip] of Object.entries(lines)) (VOICE_INDEX[lang] ??= new Map()).set(`${speaker}|${voiceKey(text)}`, clip);
  }
}

/** The clip that says `text` in `speaker`'s voice, if there is one. */
export function voiceClip(lang: Lang, speaker: Speaker, text: string): Clip | null {
  return VOICE_INDEX[lang]?.get(`${speaker}|${voiceKey(text)}`) ?? null;
}

/** Every voice file of one language (to keep them for offline play). */
export function voiceFiles(lang: Lang): string[] {
  return [...(VOICE_INDEX[lang]?.values() ?? [])].map((c) => c.src);
}

/** A moment out of a clip (s): where it starts and ends, and its fades. */
export interface Cut {
  src: string;
  from: number;
  to: number;
  head: number;
  tail: number;
  /** Speech dips the music and stops with the voices; a breath is an effect. */
  speech: boolean;
}

/** A voice clip by the name of its cue (tools/audio/cues.json), whatever words it says. */
export function voiceCue(lang: Lang, cue: string): Clip | null {
  const file = new RegExp(`/${cue}-[0-9a-f]+\\.m4a$`);
  for (const clip of VOICE_INDEX[lang]?.values() ?? []) if (file.test(clip.src)) return clip;
  return null;
}

/** The hill's music while it is the one that plays. */
interface Hill {
  mode: HillMusicMode;
  /** How far the picture was (s) when it was asked for. */
  from: number;
  /** The context's time at the file's start; null until it sounds. */
  zero: number | null;
  /** Steps back under the rumble. */
  dip: GainNode | null;
  /** The opening was cut short: the welcome screen's music takes over. */
  cut: boolean;
  /** The welcome screen's music, waiting for its beat. */
  next: { node: AudioBufferSourceNode; gain: GainNode } | null;
}

const url = (src: string): string => `${import.meta.env.BASE_URL}${src}`;
const fetchBytes = (src: string): Promise<ArrayBuffer> =>
  fetch(url(src)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))));
/** What the buttons sound like (ui.ts `button`). */
const TAPS: readonly Sfx[] = ['ui-leaf', 'ui-wood'];

export class SoundBoard {
  private ctx: AudioContext | null = null;
  private fxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private duck: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private channels: Channels = { effects: true, music: true, voices: true };
  private unlocked = false;
  private hidden = false;
  /** Its clock moves (see `wake`). */
  private ticking = false;
  private moving: Promise<void> | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private ready = new Map<string, AudioBuffer>();
  /** Fetched before the first tap (`fetchTaps`), to be decoded with it. */
  private early = new Map<string, Promise<ArrayBuffer>>();
  private music: { id: MusicId; loop: boolean; node: AudioBufferSourceNode | null; gain: GainNode | null; token: number; at: number; hill?: Hill } | null = null;
  private ambience: { node: AudioBufferSourceNode | null; gain: GainNode | null; token: number } | null = null;
  private ambienceLevel = 0;
  private voice: AudioBufferSourceNode | null = null;
  private voiceToken = 0;
  /** When its first sample was (or would have been) heard (s, the context's clock). */
  private voiceFrom = 0;
  private token = 0;
  private loops = new Map<Sfx, { node: AudioBufferSourceNode; gain: GainNode }>();

  setChannels(c: Channels): void {
    this.channels = { ...c };
    const ctx = this.ctx;
    if (!ctx || !this.fxBus || !this.musicBus || !this.voiceBus) return;
    this.fxBus.gain.setTargetAtTime(c.effects ? 1 : 0, ctx.currentTime, 0.03);
    this.musicBus.gain.setTargetAtTime(c.music ? MUSIC_LEVEL : 0, ctx.currentTime, 0.08);
    this.voiceBus.gain.setTargetAtTime(c.voices ? VOICE_LEVEL : 0, ctx.currentTime, 0.03);
    if (!c.voices) this.stopVoice();
    if (!c.effects) for (const id of [...this.loops.keys()]) this.stopLoop(id);
  }

  /** Effects off or on (the first switch; kept for the existing setting). */
  setMuted(muted: boolean): void {
    this.setChannels({ ...this.channels, effects: !muted });
  }

  /**
   * Fetches the buttons' own sounds ahead: decoding waits for the first tap (no sound may be set up
   * before it), and that tap is on a button already.
   */
  fetchTaps(): void {
    for (const id of TAPS) {
      const { src } = manifest.fx[id];
      const bytes = fetchBytes(src);
      // (Not to be had now: it is asked for again at the tap.)
      bytes.catch(() => this.early.delete(src));
      this.early.set(src, bytes);
    }
  }

  /** Call from a user gesture. Safe to call repeatedly. */
  unlock(): void {
    if (this.unlocked && this.running) return;
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext | undefined =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        const ctx = new Ctor();
        this.ctx = ctx;
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.ratio.value = 2.5;
        comp.connect(ctx.destination);
        const bus = (level: number): GainNode => {
          const g = ctx.createGain();
          g.gain.value = level;
          g.connect(comp);
          return g;
        };
        this.fxBus = bus(this.channels.effects ? 1 : 0);
        this.voiceBus = bus(this.channels.voices ? VOICE_LEVEL : 0);
        this.duck = bus(1);
        this.musicBus = ctx.createGain();
        this.musicBus.gain.value = this.channels.music ? MUSIC_LEVEL : 0;
        this.musicBus.connect(this.duck);
      }
      if (!this.hidden) void this.wake().then(() => this.resumed());
      this.unlocked = true;
      // Effects and music are small: decode them now, so they play on time.
      for (const c of Object.values(manifest.fx)) void this.load(c.src);
      // (An opening asks for its own music, and only for that one.)
      for (const [id, c] of Object.entries(manifest.music)) if (!id.startsWith('theme-')) void this.load(c.src);
    } catch {
      // Audio unavailable: continue silently (the game never depends on sound).
      this.ctx = null;
    }
  }

  /**
   * Whether this browser lets sound start without a tap. Only browsers with
   * navigator.getAutoplayPolicy can tell in advance (Firefox); the others
   * (Safari, Chrome) are treated as needing a tap.
   */
  autoplayAllowed(): boolean {
    const nav = navigator as Navigator & { getAutoplayPolicy?: (type: 'audiocontext') => string };
    try {
      return nav.getAutoplayPolicy?.('audiocontext') === 'allowed';
    } catch {
      return false;
    }
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) {
      this.rest();
      this.ticking = false;
      void this.ctx.suspend();
    } else if (this.unlocked) void this.wake().then(() => this.resumed());
  }

  private get running(): boolean {
    return this.ticking && this.ctx?.state === 'running';
  }

  /**
   * Resumes the sound. A browser calls it running a while before its clock moves (up to seconds on a slow
   * machine), and all that is started in between comes late by that much: it runs when the clock does.
   * Every call resumes anew: Safari leaves one made without a tap waiting for good.
   */
  private async wake(): Promise<void> {
    const ctx = this.ctx as AudioContext;
    try {
      await ctx.resume();
    } catch {
      return;
    }
    await (this.moving ??= this.clockMoves(ctx).finally(() => (this.moving = null)));
  }

  private async clockMoves(ctx: AudioContext): Promise<void> {
    const from = ctx.currentTime;
    while (ctx.state === 'running' && ctx.currentTime === from) await new Promise((r) => setTimeout(r, 10));
    this.ticking = ctx.state === 'running' && !this.hidden;
  }

  /**
   * Run `fn` once sound may play. Safari resumes the context asynchronously,
   * so a sound asked for by the very first tap waits for it instead of being lost.
   */
  private whenRunning(fn: () => void): void {
    if (!this.ctx || this.hidden) return;
    if (this.running) fn();
    else if (this.unlocked) void this.wake().then(() => this.running && fn());
  }

  /** A loop that was asked for before the first gesture starts once sound is allowed; the hill's music goes on where its picture is. */
  private resumed(): void {
    const m = this.music;
    if (m && !m.node && (m.loop || m.hill || performance.now() - m.at < 1500)) this.startMusic(m.id, m.loop, 1.5);
    if (this.ambience && !this.ambience.node) {
      this.ambience = null;
      this.setAmbience(this.ambienceLevel);
    }
  }

  private load(src: string): Promise<AudioBuffer | null> {
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    let p = this.buffers.get(src);
    if (!p) {
      p = (this.early.get(src) ?? fetchBytes(src))
        .then((data) => ctx.decodeAudioData(data))
        .then((buf) => {
          this.ready.set(src, buf);
          return buf;
        })
        .catch(() => {
          // Offline without this file, or undecodable: try again next time.
          this.buffers.delete(src);
          return null;
        });
      // (Decoding takes the bytes away: a second try fetches them anew.)
      this.early.delete(src);
      this.buffers.set(src, p);
    }
    return p;
  }

  private source(buf: AudioBuffer, bus: AudioNode, gain = 1, rate = 1, pan = 0): { node: AudioBufferSourceNode; gain: GainNode } {
    const ctx = this.ctx as AudioContext;
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    if (pan !== 0 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      node.connect(g).connect(p).connect(bus);
    } else node.connect(g).connect(bus);
    return { node, gain: g };
  }

  /** An effect (`pan` −1 left … 1 right, `rate` higher or lower on top of the small variation). A missing or not-yet-decoded file falls back to a synthesised stand-in; a button waits for its own sound, so that the first one tapped sounds like all the others. */
  play(id: Sfx, gain = 1, pan = 0, rate = 1, asked = performance.now()): void {
    if (!this.channels.effects || !this.fxBus) return;
    // The first tap's sound may wait for the browser; what is long past is left out.
    if (performance.now() - asked > 700) return;
    if (!this.running) return this.whenRunning(() => this.play(id, gain, pan, rate, asked));
    const clip = manifest.fx[id];
    const buf = clip && this.ready.get(clip.src);
    if (buf) {
      this.source(buf, this.fxBus, gain, rate * (0.97 + Math.random() * 0.06), pan).node.start();
      return;
    }
    const own = clip && this.load(clip.src);
    if (own && TAPS.includes(id)) return void own.then((b) => (b ? this.play(id, gain, pan, rate, asked) : this.synth(id)));
    this.synth(id);
  }

  prepareCuts(cuts: readonly Cut[]): void {
    for (const c of cuts) void this.load(c.src);
  }

  /**
   * Plays a moment of a clip. It belongs to a picture: one still on its way joins a little late, at
   * the place it should have reached, and one that is later than that is left out.
   */
  playCut(c: Cut, gain: number, asked = performance.now()): void {
    const ctx = this.ctx;
    const bus = c.speech ? this.voiceBus : this.fxBus;
    const buf = this.ready.get(c.src);
    if (!ctx || !bus || !(c.speech ? this.channels.voices : this.channels.effects)) return;
    const late = (performance.now() - asked) / 1000;
    if (late > Math.min(0.35, (c.to - c.from) / 2)) return;
    if (!buf) return void this.load(c.src).then((b) => b && this.playCut(c, gain, asked));
    if (!this.running) return this.whenRunning(() => this.playCut(c, gain, asked));
    const s = this.source(buf, bus, 0);
    const t = ctx.currentTime;
    const from = c.from + late;
    const end = t + Math.min(c.to, buf.duration) - from;
    s.gain.gain.setValueAtTime(0, t);
    s.gain.gain.linearRampToValueAtTime(gain, t + c.head);
    s.gain.gain.setValueAtTime(gain, Math.max(t + c.head, end - c.tail));
    s.gain.gain.linearRampToValueAtTime(0, end);
    s.node.start(t, from, end - t);
    if (c.speech) {
      this.stopVoice();
      this.voice = s.node;
      this.voiceFrom = t - from;
      const token = this.voiceToken;
      this.duck?.gain.setTargetAtTime(DUCKED, t, 0.08);
      s.node.onended = () => {
        if (token !== this.voiceToken) return;
        this.voice = null;
        this.duck?.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
      };
    }
  }

  /** A looping effect (the sleepy friend's snore) until stopLoop. */
  loop(id: Sfx, gain = 1): void {
    if (!this.channels.effects || !this.running || !this.fxBus || this.loops.has(id)) return;
    const clip = manifest.fx[id];
    void this.load(clip.src).then((buf) => {
      if (!buf || this.loops.has(id) || !this.fxBus || !this.ctx) return;
      const s = this.source(buf, this.fxBus, 0);
      s.node.loop = true;
      s.gain.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.4);
      s.node.start();
      this.loops.set(id, s);
    });
  }

  stopLoop(id: Sfx): void {
    const s = this.loops.get(id);
    if (!s || !this.ctx) return;
    this.loops.delete(id);
    s.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    s.node.stop(this.ctx.currentTime + 0.8);
  }

  /** A short tune on the effects channel (the win jingle is feedback, not background music). */
  jingle(id: MusicId): void {
    if (!this.channels.effects || !this.fxBus) return;
    if (!this.running) return this.whenRunning(() => this.jingle(id));
    const buf = this.ready.get(manifest.music[id].src);
    if (buf) this.source(buf, this.fxBus, 0.9).node.start();
    else {
      void this.load(manifest.music[id].src);
      this.synth('maze-arrive');
    }
  }

  /** Background music: replaces what plays (with a short fade); `loop` keeps it going. */
  playMusic(id: MusicId, loop = false, fadeIn = 0): void {
    if (this.music?.id === id && (this.music.node || !this.running)) return;
    this.stopMusic(0.4);
    this.music = { id, loop, node: null, gain: null, token: ++this.token, at: performance.now() };
    if (this.running) this.startMusic(id, loop, fadeIn);
  }

  private startMusic(id: MusicId, loop: boolean, fadeIn: number): void {
    const m = this.music;
    if (!m) return;
    const token = m.token;
    void this.load(manifest.music[id].src).then((buf) => {
      const ctx = this.ctx;
      if (this.music?.hill && this.music.token === token) return this.startHill(buf);
      if (!buf || !ctx || !this.musicBus || this.music?.token !== token || this.music.node) return;
      const s = this.source(buf, this.musicBus, fadeIn > 0 ? 0 : 1);
      s.node.loop = loop;
      if (fadeIn > 0) s.gain.gain.setTargetAtTime(1, ctx.currentTime, fadeIn / 3);
      s.node.onended = () => {
        if (this.music?.token === token) this.music = null;
      };
      s.node.start();
      this.music = { ...this.music, node: s.node, gain: s.gain };
    });
  }

  /**
   * The hill's own music (data/hillMusic.ts), `from` seconds after the tap. On its seam it hands over
   * to the welcome screen's; that is set on the context's clock, so the two never slip apart.
   */
  playHill(mode: HillMusicMode, from: number): void {
    this.stopMusic(0.4);
    const id = HILL_MUSIC[mode].file;
    this.music = { id, loop: false, node: null, gain: null, token: ++this.token, at: performance.now(), hill: { mode, from, zero: null, dip: null, cut: false, next: null } };
    if (this.running) this.startMusic(id, false, 0);
  }

  private startHill(buf: AudioBuffer | null): void {
    const { ctx, music: m, musicBus } = this;
    if (!m?.hill || m.node || !ctx || !musicBus || this.hidden) return;
    const { hill } = m;
    if (!buf) {
      // The welcome screen's music comes at its own time (welcomeBed).
      this.music = null;
      return;
    }
    // The picture did not wait for a slow download or a hidden page: join it where it is.
    const from = hill.from + (performance.now() - m.at) / 1000;
    const { seam, rise } = HILL_MUSIC[hill.mode];
    if (hill.cut || from > seam - 0.1) return this.bed(1.5);
    const t = ctx.currentTime;
    hill.dip = ctx.createGain();
    hill.dip.connect(musicBus);
    const s = this.source(buf, hill.dip, 0);
    s.gain.gain.setTargetAtTime(1, t, 0.03);
    s.node.onended = () => {
      if (this.music?.node !== s.node) return;
      if (!hill.next) return this.bed(1.5);
      this.music = { id: 'welcome-bed', loop: true, ...hill.next, token: m.token, at: m.at };
      this.setAmbience(1, 2500);
    };
    s.node.start(t, from);
    hill.zero = t - from;
    this.music = { ...m, node: s.node, gain: s.gain };
    void this.load(manifest.music['welcome-bed'].src).then(() => this.music?.node === s.node && !hill.next && this.handOver(seam, rise));
  }

  /** The welcome screen's music comes in at second `at` of the hill's; true when it is there to come. */
  private handOver(at: number, rise: number): boolean {
    const { ctx, music: m, musicBus } = this;
    const bed = this.ready.get(manifest.music['welcome-bed'].src);
    if (!bed || !ctx || !musicBus || !m?.hill || m.hill.zero === null) return false;
    const seam = Math.max(ctx.currentTime, m.hill.zero + at);
    m.hill.next?.node.stop();
    const next = this.source(bed, musicBus, 0);
    next.node.loop = true;
    next.gain.gain.setTargetAtTime(1, seam, rise / 3);
    next.node.start(seam);
    m.hill.next = next;
    return true;
  }

  /** The welcome screen's music, and the jungle at its usual level with it. */
  private bed(fadeIn: number): void {
    this.playMusic('welcome-bed', true, fadeIn);
    this.setAmbience(1, 2500);
  }

  /**
   * It is time for the welcome screen's music. The hill's own goes on to its seam; when the opening was
   * cut short before the theme, it makes way on the next beat.
   */
  welcomeBed(ms: number, cut: boolean): void {
    const m = this.music;
    const hill = m?.hill;
    if (!hill || hill.zero === null || !m.node || !m.gain || !this.ctx) return this.bed(ms / 1000);
    const now = this.ctx.currentTime;
    const at = now - hill.zero;
    if (!cut || at >= HILL_MUSIC[hill.mode].theme) return;
    hill.cut = true;
    const { out, tail, rise } = HILL_MUSIC.cut;
    const beat = nextBeat(hill.mode, at + out);
    if (!this.handOver(beat, rise)) return this.bed(ms / 1000);
    const seam = hill.zero + beat;
    m.gain.gain.setTargetAtTime(0, seam - out, (out + tail) / 4);
    m.node.stop(seam + tail + 0.2);
  }

  /** The hill's music steps back under the rumble; any other keeps its level. */
  stepBack(): void {
    const g = this.music?.hill?.dip?.gain;
    if (!g || !this.ctx || !this.channels.effects) return;
    const t = this.ctx.currentTime;
    g.setTargetAtTime(HILL_MUSIC.rumble.to, t, 0.04);
    g.setTargetAtTime(1, t + HILL_MUSIC.rumble.for, 0.1);
  }

  /** The page is hidden: the hill's music stops, to go on where the picture is then. */
  private rest(): void {
    const m = this.music;
    if (!m?.hill || !m.node) return;
    this.stopMusic(0);
    this.music = { ...m, node: null, gain: null, token: ++this.token, hill: { ...m.hill, zero: null, dip: null, next: null } };
  }

  stopMusic(fade = 0.6): void {
    const m = this.music;
    this.music = null;
    const next = m?.hill?.next;
    if (next && this.ctx) {
      const t = this.ctx.currentTime;
      next.gain.gain.cancelScheduledValues(t);
      next.gain.gain.setTargetAtTime(0, t, fade / 3);
      next.node.stop(t + fade + 0.1);
      m?.gain?.gain.cancelScheduledValues(t);
    }
    if (!m?.node || !m.gain || !this.ctx) return;
    m.gain.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3);
    m.node.stop(this.ctx.currentTime + fade + 0.1);
  }

  /**
   * The rainforest around the game (music channel): full on the welcome
   * screen, quieter in the maze so the child still draws in the heart of the
   * jungle (owner, round 6); 0 stops it. `ms`: about how long the change takes.
   */
  setAmbience(level: number, ms = 1800): void {
    const ctx = this.ctx;
    this.ambienceLevel = level;
    if (level <= 0) {
      const a = this.ambience;
      this.ambience = null;
      if (a?.node && a.gain && ctx) {
        a.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
        a.node.stop(ctx.currentTime + 1);
      }
      return;
    }
    if (this.ambience?.node) {
      if (ctx) this.ambience.gain?.gain.setTargetAtTime(level, ctx.currentTime, ms / 3000);
      return;
    }
    if (this.ambience) return;
    const token = ++this.token;
    this.ambience = { node: null, gain: null, token };
    if (!this.running) return;
    void this.load(manifest.fx.ambience.src).then((buf) => {
      if (!buf || !this.ctx || !this.musicBus || this.ambience?.token !== token) return;
      const s = this.source(buf, this.musicBus, 0);
      s.node.loop = true;
      s.gain.gain.setTargetAtTime(this.ambienceLevel, this.ctx.currentTime, Math.min(0.8, ms / 2250));
      s.node.start();
      this.ambience = { node: s.node, gain: s.gain, token };
    });
  }

  /**
   * Say `text` in `speaker`'s voice. Returns the clip's length in seconds (0
   * when voices are off or the line has no clip), so bubbles can wait for it.
   */
  say(lang: Lang, speaker: Speaker, text: string): number {
    const clip = voiceClip(lang, speaker, text);
    if (!clip || !this.channels.voices || !this.ctx || this.hidden) return 0;
    this.stopVoice();
    const token = ++this.voiceToken;
    void this.load(clip.src).then((buf) => new Promise<AudioBuffer | null>((done) => (this.running ? done(buf) : this.whenRunning(() => done(buf))))).then((buf) => {
      const ctx = this.ctx;
      if (!buf || !ctx || !this.voiceBus || !this.duck || token !== this.voiceToken) return;
      const s = this.source(buf, this.voiceBus);
      this.voice = s.node;
      this.duck.gain.setTargetAtTime(DUCKED, ctx.currentTime, 0.08);
      s.node.onended = () => {
        if (token !== this.voiceToken) return;
        this.voice = null;
        this.duck?.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
      };
      s.node.start();
      this.voiceFrom = ctx.currentTime;
    });
    return clip.s;
  }

  /** This line, from the moment it is asked for (right after `say`): what is heard of it now and since when (ms); null before, after, and once another line has taken over. */
  line(): () => { recording: AudioBuffer; since: number } | null {
    const token = this.voiceToken;
    return () => {
      const recording = this.voice?.buffer;
      return recording && this.ctx && token === this.voiceToken ? { recording, since: (this.ctx.currentTime - this.voiceFrom) * 1000 } : null;
    };
  }

  /** The recording of this cut while it is being heard. */
  heard(c: Cut): AudioBuffer | null {
    const buf = this.voice?.buffer;
    return buf && buf === this.ready.get(c.src) ? buf : null;
  }

  /** Fetch and decode lines that are about to be said, so they start on time. */
  prepare(lang: Lang, lines: Array<[Speaker, string]>): void {
    if (!this.ctx || !this.channels.voices) return;
    for (const [speaker, text] of lines) {
      const clip = voiceClip(lang, speaker, text);
      if (clip) void this.load(clip.src);
    }
  }

  stopVoice(): void {
    this.voiceToken++;
    const v = this.voice;
    this.voice = null;
    if (v) {
      try {
        v.stop();
      } catch {
        // already stopped
      }
    }
    if (this.ctx && this.duck) this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.25);
  }

  // ---------------------------------------------------------------------------
  // Synthesised stand-ins (the first version's sounds), until a file is ready.

  private synth(id: Sfx): void {
    if (!this.ctx || !this.fxBus) return;
    const t = this.ctx.currentTime + 0.005;
    switch (id) {
      case 'ui-wood':
      case 'ui-leaf':
        this.tone(660, t, 0.09, 'sine', 0.12, 0.004);
        break;
      case 'pop':
      case 'friend-tap':
        this.marimba(783.99, t, 0.09);
        this.marimba(1046.5, t + 0.1, 0.09);
        break;
      case 'maze-arrive':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.marimba(f, t + i * 0.1, 0.1));
        break;
      case 'bum':
        this.sweep(120, 48, t, 0.32, 'sine', 0.25);
        break;
      case 'bum-far':
        this.sweep(90, 42, t, 0.4, 'sine', 0.1);
        break;
      default:
        if (id.startsWith('treasure-') || id === 'reward-fly' || id === 'badge' || id === 'chest') {
          [1568, 2093, 2637].forEach((f, i) => this.marimba(f, t + i * 0.07, 0.05));
        }
    }
  }

  private env(gain: GainNode, t: number, dur: number, peak: number, attack: number): void {
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  private tone(freq: number, t: number, dur: number, type: OscillatorType, peak: number, attack: number): void {
    const ctx = this.ctx as AudioContext;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    this.env(gain, t, dur, peak, attack);
    osc.connect(gain).connect(this.fxBus as GainNode);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private sweep(f0: number, f1: number, t: number, dur: number, type: OscillatorType, peak: number): void {
    const ctx = this.ctx as AudioContext;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    this.env(gain, t, dur, peak, 0.005);
    osc.connect(gain).connect(this.fxBus as GainNode);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  private marimba(freq: number, t: number, peak: number): void {
    this.tone(freq, t, 0.55, 'sine', peak, 0.004);
    this.tone(freq * 4, t, 0.08, 'sine', peak * 0.25, 0.002);
  }
}
