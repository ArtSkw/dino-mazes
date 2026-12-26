/**
 * What a world's painted board depends on, as one hash. The luminance of the
 * painted board is measured in a browser (tests/e2e/worlds.spec.ts) and kept in
 * tests/domain/fixtures/boardLuminance.json; the unit test compares this hash,
 * so numbers measured on an older look never pass for the present one.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { World } from '../src/game/worlds';

// Vitest and Playwright both run from the repository's root.
const ROOT = process.cwd();
export const LUMINANCE_FILE = resolve(ROOT, 'tests/domain/fixtures/boardLuminance.json');

/** Mean CIE L* of everything the child sees as wall and as path. */
export interface Luminance {
  look: string;
  wall: number;
  path: number;
}

export function lookHash(world: World): string {
  const h = createHash('sha256').update(JSON.stringify([world.board, world.palette, world.grade ?? null]));
  for (const path of ['src/game/boardPainter.ts', 'src/game/worldArt.ts', ...Object.values(world.files).map((f) => `public/${f}`)]) h.update(readFileSync(resolve(ROOT, path)));
  return h.digest('hex').slice(0, 16);
}
