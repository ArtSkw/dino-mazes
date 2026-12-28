/** The first screen's backdrop (src/game/firstPlace.ts) when the device is turned while its pictures are on the way. */
import { beforeEach, expect, it, vi } from 'vitest';

const coming: Array<{ url: string; come: (there: boolean) => void }> = [];
vi.mock('phaser', () => ({ default: {} }));
vi.mock('../../src/game/fallsLife', () => ({ FallsLife: class { show(): void {} update(): void {} } }));
vi.mock('../../src/game/worldKit', () => ({
  loadImage: (url: string) => new Promise((resolve) => coming.push({ url, come: (there) => resolve(there ? { url } : null) })),
  unpacked: (img: unknown) => Promise.resolve(img),
  letGo: () => undefined,
  addPicture: (textures: { add(key: string): void }, key: string) => textures.add(key),
}));
import { FirstPlace, type PlaceHost } from '../../src/game/firstPlace';

function setup() {
  const screen = { w: 390, h: 844 };
  const there = new Set<string>();
  const picture = () => {
    const o = { visible: false, width: 100, height: 100, texture: { key: '__DEFAULT', source: [] as unknown[] } };
    const self = Object.assign(o, {
      setVisible: (v: boolean) => ((o.visible = v), self),
      setTexture: (key: string) => ((o.texture = { key, source: [] }), self),
      setName: () => self, setOrigin: () => self, setDepth: () => self, setPosition: () => self, setScale: () => self,
    });
    return self;
  };
  const [image, ground] = [picture(), picture()];
  const branch = vi.fn();
  const host = {
    scene: { add: { image: () => image }, game: { renderer: {} }, textures: { exists: (k: string) => there.has(k), remove: (k: string) => there.delete(k), add: (k: string) => there.add(k) } },
    vw: () => screen.w, vh: () => screen.h, ground: () => ground, branch, seen: () => undefined, reduced: () => false,
  } as unknown as PlaceHost;
  const place = new FirstPlace(host, 0);
  const turn = (): void => {
    [screen.w, screen.h] = [screen.h, screen.w];
    void place.load();
  };
  const come = async (n: number, ok = true): Promise<void> => {
    coming[n]!.come(ok);
    await new Promise((r) => setTimeout(r));
  };
  /** The falls stand there, whole, and nothing else does. */
  const falls = (key: string): void => {
    expect({ key: image.texture.key, up: image.visible, there: [...there], ground: ground.visible }).toEqual({ key, up: true, there: [key], ground: false });
  };
  return { place, turn, come, falls, ground, branch };
}

beforeEach(() => void (coming.length = 0));

it('stays when the device is turned and turned back before the other picture came', async () => {
  const { place, turn, come, falls } = setup();
  void place.load();
  await come(0);
  place.put('falls');
  falls('falls-tall');
  turn();
  turn();
  await come(1);
  falls('falls-tall');
  // And the turn after that brings the other one, even when it was asked for twice on the way.
  turn();
  turn();
  turn();
  for (let n = 2; n < coming.length; n++) await come(n);
  falls('falls-wide');
});

it('stays when the other picture does not come', async () => {
  const { place, turn, come, falls } = setup();
  void place.load();
  await come(0);
  place.put('falls');
  turn();
  await come(1, false);
  turn();
  falls('falls-tall');
});

it('goes up when it comes late, together with its branch', async () => {
  const { place, turn, come, falls, ground, branch } = setup();
  void place.load();
  await come(0, false);
  place.put('falls');
  expect(ground.visible).toBe(true);
  expect(branch).toHaveBeenLastCalledWith(null);
  turn();
  await come(1);
  falls('falls-wide');
  expect(branch).toHaveBeenLastCalledWith(expect.any(Number));
});
