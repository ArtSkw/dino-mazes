/**
 * The code of the other worlds, apart from the game's own: a first visit starts
 * without it. The game asks for it on the way (scene.ts), and offline.ts before
 * a new version may take this one's files away.
 */
import type Phaser from 'phaser';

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

/** How WebGL wants a picture: upside down, its colours already multiplied. A bitmap has to be made that way, the upload turns nothing. */
const FOR_GL: ImageBitmapOptions = { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' };

/** An old browser may leave a picture the right way up without a word: tried once, on two pixels. */
let turns: Promise<boolean> | null = null;
const canTurn = (): Promise<boolean> =>
  (turns ??= (async () => {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 2;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return false;
    g.fillRect(0, 0, 1, 1);
    const turned = await createImageBitmap(c, FOR_GL);
    g.clearRect(0, 0, 1, 2);
    g.drawImage(turned, 0, 0);
    return g.getImageData(0, 1, 1, 1).data[3] === 255 && g.getImageData(0, 0, 1, 1).data[3] === 0;
  })().catch(() => false));

/**
 * The same picture unpacked for good, so that nothing is left to do when it is first drawn (an image is unpacked
 * anew each time it goes to the GPU, 200 ms for a film behind shut leaves). `gl`: it becomes a texture; else a board is painted from it.
 */
export async function unpacked(img: HTMLImageElement, gl: boolean): Promise<HTMLImageElement | ImageBitmap> {
  if (typeof createImageBitmap !== 'function' || (gl && !(await canTurn()))) return img;
  return createImageBitmap(img, gl ? FOR_GL : {}).catch(() => img);
}

/** A drawn picture or a bitmap as a texture (Phaser's own `addCanvas` first reads all of it back from the GPU). */
export function addPicture(textures: Phaser.Textures.TextureManager, key: string, picture: TexImageSource): void {
  textures.addImage(key, picture as HTMLImageElement);
}

/** Null when it does not come; asked for again, it may still. */
export const importKit = (): Promise<WorldKit | null> =>
  inTime(Promise.all([import('./worldArt'), import('./worldLife'), import('./giantPassage'), import('./giantRoute')]).then(([art, life, film, route]) => ({ ...art, ...life, ...film, ...route })));
