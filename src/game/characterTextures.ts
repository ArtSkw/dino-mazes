/**
 * Loads and releases the V3 character atlases on demand (art/CLAUDE_HANDOFF_V3.md
 * §4), so GPU memory stays within PRD §9's 96 MiB:
 *
 *   welcome  every friend's corner `idle` (a tap adds that friend's `wave`)
 *   intro    the host's `stage` + `more` (for the reveal)
 *   play     the host's `more`: all she does there bends from it (reactions.ts)
 *
 * A friend with painted stage breakdowns also has `stageExtra`, which the
 * actor fetches once the quest pose is on screen; it is kept and released
 * together with `stage`.
 *
 * Textures are removed only when no live game object uses them, and the
 * animations built from a removed atlas are removed with it.
 */
import type Phaser from 'phaser';
import type { CharacterId } from '../domain/types';
import { ASSETS, assetUrl, type AtlasGroup } from './assets';
import { loadImage, unpacked } from './worldKit';

export const atlasKey = (id: CharacterId, group: AtlasGroup): string => `char-${id}-${group}`;

/**
 * Corner-tier group that holds a frame name. The painted pilot frames
 * (tools/art/v3.py EXTRA_GROUPS) follow the same rule: the wave breakdowns and
 * the half-open mouth ride with `wave`, the cheer breakdowns and awe with `more`.
 */
export function cornerGroupOf(frame: string): 'idle' | 'wave' | 'more' {
  if (frame.startsWith('idle-')) return 'idle';
  if (frame.startsWith('encouragement-') || frame.startsWith('wave-') || frame.startsWith('mouth-')) return 'wave';
  return 'more';
}

/** Stage-tier group that holds a frame name (the painted breakdowns live in `stageExtra`). */
export function stageGroupOf(id: CharacterId, frame: string): 'stage' | 'stageExtra' {
  return ASSETS.characters[id].extraFrames?.stageExtra?.includes(frame) ? 'stageExtra' : 'stage';
}

/**
 * Whether a friend has a painted frame at all (loaded or not), e.g. the pilot
 * breakdowns or `awe-1`: other friends play the plain charts.
 */
export function hasPaintedFrame(id: CharacterId, frame: string, tier: 'corner' | 'stage' = 'corner'): boolean {
  const c = ASSETS.characters[id];
  if (tier === 'stage') return Object.values(c.stageSequences).some((s) => s.includes(frame)) || !!c.extraFrames?.stageExtra?.includes(frame);
  if (Object.values(c.sequences).some((s) => s.includes(frame))) return true;
  const group = cornerGroupOf(frame);
  return group !== 'idle' && !!c.extraFrames?.[group]?.includes(frame);
}

/** Whether a friend has an atlas for this group (every friend has the base groups). */
export const hasAtlas = (id: CharacterId, group: AtlasGroup): boolean => !!ASSETS.characters[id].atlases[group];

export type AtlasRef = readonly [CharacterId, AtlasGroup];

/** An atlas off the GPU: its pages, unpacked, and where everything lies in each. */
type Sheet = { pages: Array<HTMLImageElement | ImageBitmap>; textures: object[] };

/** Null when any of it does not come. */
async function fetchSheet(json: string): Promise<Sheet | null> {
  try {
    const { textures } = (await (await fetch(assetUrl(json))).json()) as { textures: Array<{ image: string }> };
    const pages: Sheet['pages'] = [];
    for (const { image } of textures) {
      const img = await loadImage(assetUrl(json.slice(0, json.lastIndexOf('/') + 1) + image));
      if (!img) return null;
      pages.push(await unpacked(img, true));
    }
    return { pages, textures };
  } catch {
    return null;
  }
}

export class CharacterTextures {
  private scene: Phaser.Scene;
  private queue: Promise<void> = Promise.resolve();
  /** Animation keys built from each atlas key. */
  private animsOf = new Map<string, Set<string>>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  has(id: CharacterId, group: AtlasGroup): boolean {
    return this.scene.textures.exists(atlasKey(id, group));
  }

  /** Queue the atlases for the scene loader's preload phase (boot only). */
  preload(refs: readonly AtlasRef[]): void {
    for (const [id, group] of refs) if (hasAtlas(id, group)) this.addToLoader(id, group);
  }

  /** Sheets for what may come next, fetched and unpacked in a quiet moment: `ensure` puts them up without waiting. */
  private atHand = new Map<string, Promise<Sheet | null>>();
  private unpacking: Promise<unknown> = Promise.resolve();

  /** Have these at hand, and no others. What is on the GPU already is not fetched for it. */
  keepAtHand(refs: readonly AtlasRef[]): void {
    const wanted = new Set(refs.map(([id, group]) => atlasKey(id, group)));
    for (const key of this.atHand.keys()) if (!wanted.has(key)) this.atHand.delete(key);
    for (const [id, group] of refs) {
      const [key, json] = [atlasKey(id, group), ASSETS.characters[id].atlases[group]];
      if (!json || this.atHand.has(key) || this.has(id, group)) continue;
      // One after the other: unpacking one may take the thread a moment, and the game goes on meanwhile.
      const sheet: Promise<Sheet | null> = this.unpacking.then(() => (this.atHand.get(key) === sheet ? fetchSheet(json) : null));
      this.unpacking = sheet;
      this.atHand.set(key, sheet);
    }
  }

  /** Those of them that are at hand go up. */
  private async putUp(refs: readonly AtlasRef[]): Promise<void> {
    for (const [id, group] of refs) {
      const key = atlasKey(id, group);
      const sheet = this.has(id, group) ? null : await this.atHand.get(key);
      if (sheet && !this.has(id, group)) this.scene.textures.addAtlasJSONArray(key, sheet.pages as HTMLImageElement[], sheet.textures);
      // One that did not come is asked for again.
      if (sheet === null && !this.has(id, group)) this.atHand.delete(key);
    }
  }

  /** Load whatever is missing; resolves when all are available. Serialised. */
  ensure(refs: readonly AtlasRef[]): Promise<void> {
    this.queue = this.queue.then(() => this.putUp(refs)).then(
      () =>
        new Promise<void>((resolve) => {
          const missing = refs.filter(([id, group]) => hasAtlas(id, group) && !this.has(id, group));
          if (missing.length === 0) {
            resolve();
            return;
          }
          const load = this.scene.load;
          for (const [id, group] of missing) this.addToLoader(id, group);
          load.once('complete', () => resolve());
          load.start();
        }),
    );
    return this.queue;
  }

  /** Remember that an animation was built from an atlas (removed together). */
  noteAnimation(textureKey: string, animKey: string): void {
    const set = this.animsOf.get(textureKey) ?? new Set<string>();
    set.add(animKey);
    this.animsOf.set(textureKey, set);
  }

  /** Remove atlases not in `keep` and not used by any live game object. */
  releaseExcept(keep: readonly AtlasRef[]): void {
    // The stage tier's breakdowns stay as long as the stage tier does.
    const wanted = new Set(keep.flatMap(([id, group]) => (group === 'stage' ? [atlasKey(id, group), atlasKey(id, 'stageExtra')] : [atlasKey(id, group)])));
    const inUse = new Set<string>();
    for (const obj of this.scene.children.list) {
      const tex = (obj as Phaser.GameObjects.Sprite).texture;
      if (tex) inUse.add(tex.key);
    }
    for (const key of this.scene.textures.getTextureKeys()) {
      if (!key.startsWith('char-') || wanted.has(key) || inUse.has(key)) continue;
      for (const anim of this.animsOf.get(key) ?? []) this.scene.anims.remove(anim);
      this.animsOf.delete(key);
      this.scene.textures.remove(key);
    }
  }

  private addToLoader(id: CharacterId, group: AtlasGroup): void {
    const json = ASSETS.characters[id].atlases[group];
    if (!json) return;
    const dir = json.slice(0, json.lastIndexOf('/') + 1);
    this.scene.load.multiatlas(atlasKey(id, group), assetUrl(json), assetUrl(dir));
  }
}
