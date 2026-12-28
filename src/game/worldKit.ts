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

/** An old browser may leave a picture the right way up without a word, or turn it twice: tried once, on two pixels, all the way to the GPU. */
let turns: Promise<boolean> | null = null;
const canTurn = (): Promise<boolean> =>
  (turns ??= (async () => {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 2;
    const g = c.getContext('2d', { willReadFrequently: true });
    const gl = document.createElement('canvas').getContext('webgl');
    if (!g || !gl) return false;
    g.fillRect(0, 0, 1, 1);
    const turned = await createImageBitmap(c, FOR_GL);
    // As Phaser uploads it.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, turned);
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture, 0);
    const seen = new Uint8Array(8);
    gl.readPixels(0, 0, 1, 2, gl.RGBA, gl.UNSIGNED_BYTE, seen);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    // The picture's top row is the GPU's last.
    return seen[3] === 0 && seen[7] === 255;
  })().catch(() => false));

/**
 * The same picture unpacked for good, so that nothing is left to do when it is first drawn (an image is unpacked
 * anew each time it goes to the GPU, 200 ms for a film behind shut leaves). `gl`: it becomes a texture; else a board is painted from it.
 */
export async function unpacked<T extends HTMLImageElement | HTMLCanvasElement>(img: T, gl: boolean): Promise<T | ImageBitmap> {
  if (typeof createImageBitmap !== 'function' || (gl && !(await canTurn()))) return img;
  return createImageBitmap(img, gl ? FOR_GL : {}).catch(() => img);
}

/** A drawn picture or a bitmap as a texture (Phaser's own `addCanvas` first reads all of it back from the GPU). */
export function addPicture(textures: Phaser.Textures.TextureManager, key: string, picture: TexImageSource): void {
  textures.addImage(key, picture as HTMLImageElement);
}

/** Let go of a bitmap at once: a browser may take its time to clear them away. */
export const letGo = (picture: unknown): void => {
  if (typeof ImageBitmap === 'function' && picture instanceof ImageBitmap) picture.close();
};

/** Null when it does not come; asked for again, it may still. */
export const importKit = (): Promise<WorldKit | null> =>
  inTime(Promise.all([import('./worldArt'), import('./worldLife'), import('./giantPassage'), import('./giantRoute')]).then(([art, life, film, route]) => ({ ...art, ...life, ...film, ...route })));
