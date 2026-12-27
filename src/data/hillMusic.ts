/**
 * The music of the opening "The hill blinks" and of its return (audio.ts plays it). Each is one
 * recording cut to its picture (audio/cues.json, `theme-hill`), so that second 0 is the tap: a hush,
 * the wonder as the eye opens, a rest while the butterfly sits still, the jungle theme with the
 * clearing. All of it is set by ear; seconds of the finished file unless it says otherwise.
 */
export const HILL_MUSIC = {
  bpm: 90,
  /**
   * `theme`: the cheerful theme begins, on a beat. `seam`: the bar on which the welcome screen's music
   * comes in, `rise` seconds long; the file itself fades away under it.
   */
  hill: { file: 'theme-hill', theme: 5.91, seam: 13.91, rise: 0.35 },
  'hill-return': { file: 'theme-hill-return', theme: 1.25, seam: 6.583, rise: 0.3 },
  /** Cut short before the theme: it falls for `out` s before the next beat and is gone `tail` s after it. */
  cut: { out: 0.35, tail: 0.3, rise: 0.15 },
  /** Under Giganto's rumble it steps back `to` this much, `for` so long. Under a voice all music dips (audio.ts). */
  rumble: { to: 0.6, for: 0.85 },
} as const;

export type HillMusicMode = 'hill' | 'hill-return';

/** The first beat at `s` or after it. */
export function nextBeat(mode: HillMusicMode, s: number): number {
  const beat = 60 / HILL_MUSIC.bpm;
  const { theme } = HILL_MUSIC[mode];
  return theme + Math.ceil((s - theme) / beat - 1e-6) * beat;
}
