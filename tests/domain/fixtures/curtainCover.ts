/** What a leaf of the curtain hides, read from its painting (curtain-outlines.json, written by tools/art/curtain.py). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ASSETS, type CurtainLeaf } from '../../../src/game/assets';
import { hinge, type LeafPlace } from '../../../src/platform/leafCurtain';

/** Per piece, from its top down: the longest stretch without a hole, as shares of its width. */
const OUTLINES = JSON.parse(readFileSync(resolve(__dirname, 'curtain-outlines.json'), 'utf8')) as Record<CurtainLeaf, Array<[number, number]>>;

/** Where a point of the screen falls on a leaf (shares of its width and height); `turn`: the sway on top. */
export function on(name: CurtainLeaf, at: LeafPlace, x: number, y: number, turn = 0): [number, number] {
  const [, , w, h] = ASSETS.curtain[name].leaf;
  const [u, v] = hinge(name);
  const a = (-(at.r + turn) * Math.PI) / 180;
  const [dx, dy] = [x - at.x, y - at.y];
  return [u + (dx * Math.cos(a) - dy * Math.sin(a)) / at.w, v + (dx * Math.sin(a) + dy * Math.cos(a)) / (at.w * (h / w))];
}

/** Nothing can be seen through it there. */
export function hides(name: CurtainLeaf, at: LeafPlace, x: number, y: number, turn = 0): boolean {
  const [u, v] = on(name, at, x, y, turn);
  const row = OUTLINES[name][Math.floor(v * OUTLINES[name].length)];
  return v >= 0 && v < 1 && !!row && u >= row[0] && u <= row[1];
}
