/**
 * The code of the other worlds, apart from the game's own: a first visit starts
 * without it. The game asks for it on the way (scene.ts), and offline.ts before
 * a new version may take this one's files away.
 */
export type WorldKit = typeof import('./worldArt') & typeof import('./worldLife') & typeof import('./giantPassage') & typeof import('./giantRoute');

/** A slow network never keeps a child behind the curtains longer than this. */
const GIVE_UP_MS = 8000;

/** Null when it cannot be had, or not in time. */
export function inTime<T>(coming: Promise<T>): Promise<T | null> {
  const late = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), GIVE_UP_MS));
  return Promise.race([coming.catch(() => null), late]);
}

/** Decoded, so nobody waits for it when it is first drawn; null when it cannot be had in time. */
export function loadImage(src: string): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = src;
  return inTime(img.decode().then(() => img));
}

/** Null when it does not come; asked for again, it may still. */
export const importKit = (): Promise<WorldKit | null> =>
  inTime(Promise.all([import('./worldArt'), import('./worldLife'), import('./giantPassage'), import('./giantRoute')]).then(([art, life, film, route]) => ({ ...art, ...life, ...film, ...route })));
