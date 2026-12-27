/**
 * The code of the other worlds, apart from the game's own: a first visit starts
 * without it. The game asks for it on the way (scene.ts), and offline.ts before
 * a new version may take this one's files away.
 */
export type WorldKit = typeof import('./worldArt') & typeof import('./worldLife') & typeof import('./giantPassage') & typeof import('./giantRoute');

/** A slow network never keeps a child behind the curtains longer than this. */
export const GIVE_UP_MS = 8000;

/** Null when it cannot be had, or not in time; asked for again, it may still come. */
export async function importKit(): Promise<WorldKit | null> {
  const late = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), GIVE_UP_MS));
  const code = Promise.all([import('./worldArt'), import('./worldLife'), import('./giantPassage'), import('./giantRoute')]).then(([art, life, film, route]) => ({ ...art, ...life, ...film, ...route }), () => null);
  return Promise.race([code, late]);
}
