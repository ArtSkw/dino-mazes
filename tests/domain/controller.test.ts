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

describe('"Easier maze" on Giganto\'s quest', () => {
  const giganto: Partial<SaveV1> = { introDone: true, totalCompleted: 5, completedOrdinaryMazes: 5, ordinaryCompletionsSinceGiganto: 5, gigantoUnlocked: true };
  const tablet = { w: 1180, h: 820 };
  const onQuest = (screen: { w: number; h: number }) => {
    const game = setup({ save: giganto, screen: { ...screen } });
    game.ctrl.ready();
    game.ctrl.play();
    // The leaves the way goes through are the renderer's (scene.ts); without one the test shuts and opens them.
    game.ctrl.arrive();
    game.ctrl.endTravel();
    game.ctrl.reveal();
    expect(game.ctrl.state.session?.special).toBe(true);
    return game;
  };

  it.each([[390, 844], [844, 390]])('is not offered on a phone (%ix%i), where the level is the same, and the drawn path stays', (w, h) => {
    const { ctrl } = onQuest({ w, h });
    const before = ctrl.state.session;
    expect(ctrl.canUseEasierMaze()).toBe(false);
    ctrl.easierMaze();
    expect(ctrl.state.session).toBe(before);
  });

  it.each([[1180, 820], [820, 1180], [1024, 768]])('is offered on a tablet (%ix%i) once, and gives a lower level', (w, h) => {
    const { ctrl } = onQuest({ w, h });
    expect(ctrl.state.session?.effectiveDifficulty).toBe('master');
    expect(ctrl.canUseEasierMaze()).toBe(true);
    ctrl.easierMaze();
    expect(ctrl.state.session?.effectiveDifficulty).toBe('expert');
    expect(ctrl.canUseEasierMaze()).toBe(false);
  });

  it('never swaps a maze begun on a small screen for a harder one when the screen grows', () => {
    const { ctrl, screen } = onQuest({ w: 390, h: 844 });
    Object.assign(screen, tablet);
    expect(ctrl.canUseEasierMaze()).toBe(false);
  });
});

describe('art that did not load at the start', () => {
  const starts = [
    ['with the opening off', 'off', false],
    ['with reduced motion', 'fade', false],
    ['in a browser that lets sound start', 'hill', true],
    ['when it would wait for a tap', 'hill', false],
  ] as const;

  it.each(starts)('%s: the game stays on the loading screen, where the message is', (_, opening, autoplay) => {
    const { ctrl } = setup({ autoplay });
    ctrl.planOpening(opening);
    ctrl.failLoading();
    ctrl.ready();
    // A key or a tap on the way does not get past it either.
    ctrl.start();
    expect(ctrl.state).toMatchObject({ screen: 'loading', loadError: true, awaitingTap: false });
  });

  it('with everything there the game goes on', () => {
    const { ctrl } = setup();
    ctrl.planOpening('off');
    ctrl.ready();
    expect(ctrl.state.screen).toBe('welcome');
  });
});
