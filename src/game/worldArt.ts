/**
 * Loads a world's pictures (worlds.ts) when it is about to be entered. They
 * stay plain images: the board is painted from them on the CPU, and only what
 * the scene draws itself (backdrop, plants, live stamps) becomes a GPU
 * texture, so a world costs the GPU less than the jungle it replaces.
 *
 * A picture that is missing or fails is null: the board falls back to a flat
 * fill in the world's palette and the maze still plays.
 */
import { assetUrl } from './assets';
import type { ArtImage, BoardImages } from './boardPainter';
import { WORLDS, type ArtRole, type Grade, type World, type WorldId } from './worlds';

/** A slow network never keeps a child behind the curtains longer than this. */
const GIVE_UP_MS = 8000;

const ready = new Map<WorldId, Promise<BoardImages>>();

/** The world's pictures, decoded; asked for again while they are kept, it is the same request. */
export function loadWorldArt(id: WorldId): Promise<BoardImages> {
  let p = ready.get(id);
  if (!p) {
    const files = Object.entries(WORLDS[id].files) as Array<[ArtRole, string]>;
    p = Promise.all(files.map(async ([role, path]) => [role, await inItsHour(WORLDS[id], role, await loadImage(assetUrl(path)))] as const)).then((all) => {
      // Try the missing ones again next time.
      if (all.some(([, img]) => !img)) ready.delete(id);
      return Object.fromEntries(all) as BoardImages;
    });
    ready.set(id, p);
  }
  return p;
}

/** Let go of every world's pictures but these. */
export function releaseWorldArt(keep: readonly WorldId[]): void {
  for (const id of ready.keys()) if (!keep.includes(id)) ready.delete(id);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = src;
  const late = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), GIVE_UP_MS));
  return Promise.race([img.decode().then(() => img, () => null), late]);
}

/** What a picture takes of the world's own hour. The path keeps the day, and what the lantern opens its warm colours. */
function gradeFor(world: World, role: ArtRole): readonly Grade[] | undefined {
  if (role === 'backdrop') return world.grade?.backdrop;
  if (role === 'fern' || role === 'monstera' || role === 'banana') return world.grade?.plants;
  return role === 'ground' || role === 'stampA' ? undefined : world.grade?.wall;
}

/** Rows of a picture coloured in one go: under 10 ms, so a maze being drawn meanwhile never stutters. */
const SLICE = 96;

/** Lays the world's hour into a picture, slice by slice, top left to bottom right. */
async function inItsHour(world: World, role: ArtRole, img: HTMLImageElement | null): Promise<ArtImage | null> {
  const grade = gradeFor(world, role);
  if (!img || !grade) return img;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  // In memory, not on the GPU: there these blends stalled the first use for over a second.
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return img;
  const fills = grade.map(({ mode, stops }) => {
    const fill = g.createLinearGradient(0, 0, c.width, c.height);
    for (const [at, color] of stops) fill.addColorStop(at, color);
    return { mode, fill };
  });
  for (let y = 0; y < c.height; y += SLICE) {
    const h = Math.min(SLICE, c.height - y);
    const draw = (): void => g.drawImage(img, 0, y, c.width, h, 0, y, c.width, h);
    g.save();
    // 'destination-in' clears everything outside what it draws, so each slice is alone in its clip.
    g.beginPath();
    g.rect(0, y, c.width, h);
    g.clip();
    draw();
    for (const { mode, fill } of fills) {
      g.globalCompositeOperation = mode;
      g.fillStyle = fill;
      g.fillRect(0, y, c.width, h);
    }
    if (role !== 'backdrop') {
      // The colour goes only where the picture is.
      g.globalCompositeOperation = 'destination-in';
      draw();
    }
    g.restore();
    await new Promise((resolve) => window.setTimeout(resolve));
  }
  return c;
}

/** Texture sizes for stamps the scene draws: one close to what is shown, since a big picture drawn small shimmers. */
const STAMP_PX = [64, 96, 128, 192, 256];
export const stampPx = (px: number): number => STAMP_PX.find((s) => s >= px) ?? 256;

/** A live stamp `px` wide (a dot in the accent colour until its picture is here). */
export function stampPicture(world: World, img: ArtImage | null | undefined, px: number): HTMLCanvasElement {
  if (img) return scaled(img, px);
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = world.palette.accent;
    g.beginPath();
    g.arc(px / 2, px / 2, px * 0.4, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

/** The jungle's butterfly as a moth: the same wings in pale lilac, at the size it is shown (it flies without its rig's parts). */
export function mothPicture(butterfly: ArtImage): HTMLCanvasElement {
  const c = scaled(butterfly, 96);
  const g = c.getContext('2d');
  if (!g) return c;
  for (const [mode, color] of [['color', '#a898d8'], ['screen', '#6d6192'], ['destination-in', '']] as const) {
    g.globalCompositeOperation = mode;
    if (color) {
      g.fillStyle = color;
      g.fillRect(0, 0, c.width, c.height);
    } else g.drawImage(butterfly, 0, 0, c.width, c.height);
  }
  return c;
}

/** Where the backdrop is open ground (its pale colour), in shares of its width and height: nothing basks on a painted plant. */
export function openGround(backdrop: ArtImage | null | undefined): (x: number, y: number) => boolean {
  const w = 96;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g || !backdrop) return () => true;
  g.drawImage(backdrop, 0, 0, w, h);
  const { data } = g.getImageData(0, 0, w, h);
  return (x, y) => {
    const i = (Math.min(h - 1, Math.max(0, Math.floor(y * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(x * w)))) * 4;
    return (data[i] ?? 0) > 215 && (data[i + 1] ?? 0) > 170 && (data[i + 2] ?? 0) > 110;
  };
}

function scaled(img: ArtImage, width: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = Math.round((width * img.height) / img.width);
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.imageSmoothingQuality = 'high';
  // Halve first: one big step down would skip most of the painting.
  let src: ArtImage = img;
  while (src.width > width * 2) {
    const half = document.createElement('canvas');
    half.width = Math.round(src.width / 2);
    half.height = Math.round(src.height / 2);
    half.getContext('2d')?.drawImage(src, 0, 0, half.width, half.height);
    src = half;
  }
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** A stand-in for a plant whose picture is missing: a tuft of blades in the palette, rooted at the bottom centre. */
export function tuftTexture(world: World): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 200;
  c.height = 190;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  for (let i = 0; i < 9; i++) {
    const t = i / 8 - 0.5;
    const tip = { x: 100 + t * 180, y: 20 + Math.abs(t) * 150 };
    g.fillStyle = i % 2 ? world.palette.wallLight : world.palette.wallDark;
    g.beginPath();
    g.moveTo(88 + t * 20, 190);
    g.quadraticCurveTo(94 + t * 60, 70 + Math.abs(t) * 60, tip.x, tip.y);
    g.quadraticCurveTo(110 + t * 70, 90 + Math.abs(t) * 60, 112 + t * 20, 190);
    g.fill();
  }
  return c;
}
