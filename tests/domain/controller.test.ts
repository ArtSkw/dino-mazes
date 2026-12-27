/** What the controller decides (src/app/controller.ts), without a renderer or a page. */
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: {} }));
import { Controller } from '../../src/app/controller';
import type { SaveV1 } from '../../src/domain/types';
import type { SoundBoard } from '../../src/game/audio';
import { SaveStore, defaultSave } from '../../src/storage/save';

vi.stubGlobal('window', globalThis);

/** Every sound is silence; `autoplay`: the browser lets sound start without a tap. */
const silence = (autoplay: boolean): SoundBoard =>
  new Proxy({}, { get: (_, name) => () => (name === 'autoplayAllowed' ? autoplay : 0) }) as SoundBoard;

function setup({ save = {}, screen = { w: 1180, h: 820 }, autoplay = false }: { save?: Partial<SaveV1>; screen?: { w: number; h: number }; autoplay?: boolean } = {}) {
  const disk = { full: false };
  const store = new SaveStore({
    getItem: () => JSON.stringify({ ...defaultSave(), ...save }),
    setItem: () => {
      if (disk.full) throw new Error('QuotaExceededError');
    },
    removeItem: () => undefined,
  });
  const ctrl = new Controller(store, silence(autoplay), { width: () => screen.w, height: () => screen.h });
  return { ctrl, store, disk, screen };
}

describe("saving, in the parents' settings", () => {
  it('opening them finds out whether saving works at this moment', () => {
    const { ctrl, store, disk } = setup();
    disk.full = true;
    ctrl.openOverlay('settings');
    expect(store.failing).toBe(true);
    ctrl.closeOverlay();
    disk.full = false;
    ctrl.openOverlay('settings');
    expect(store.failing).toBe(false);
  });
});
