/**
 * The music of the opening "The hill blinks": one recording that grows from a hush into the jungle
 * theme and hands over to the welcome screen's bed (audio.ts plays it). All of it is set by ear.
 * Seconds are those of the recording unless it says otherwise.
 */
export const HILL_MUSIC = {
  /** Its name in the sound list. Until it is recorded the opening plays without it. */
  cue: 'theme-hill',
  bpm: 90,
  /** Where a beat falls. */
  beat: 0,
  /** Where the cheerful theme begins. */
  theme: 6,
  /**
   * `offset`: the second of the recording that belongs to the tap; more brings everything earlier.
   * `at`: when the music is let in, ms after the tap. `fade`: how long it takes to come in (s).
   */
  enter: {
    // The hill comes into view at 400; its eye opens at 2570, on the turn at 3.0.
    hill: { offset: 0.43, at: 400, fade: 0.5 },
    // The butterfly leaves the nose at 670, on the theme.
    'hill-return': { offset: 5.33, at: 0, fade: 0.2 },
  },
  /**
   * The bed comes in on this beat, counted from `beat` (24 is six bars of four, 16 s). The theme falls
   * for `out` s before it and is gone `tail` s after it; the bed is there after `in` s.
   */
  seam: { beat: 24, out: 0.35, tail: 0.3, in: 0.15 },
  level: 1,
  /** How much of the jungle stays under it. */
  jungle: 0.5,
  /** How much of it stays under Giganto's rumble. Under a voice all music dips (audio.ts). */
  rumble: 0.25,
} as const;

/** Where beat `n` falls. */
export const beatAt = (n: number): number => HILL_MUSIC.beat + (n * 60) / HILL_MUSIC.bpm;
/** The first beat at `s` or after it. */
export const nextBeat = (s: number): number => beatAt(Math.ceil(((s - HILL_MUSIC.beat) * HILL_MUSIC.bpm) / 60 - 1e-6));
