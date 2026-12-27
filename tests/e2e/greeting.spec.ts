/**
 * The gate for greetings (author, 27 December 2026: "these sprites have slightly different colours, and it shows"):
 * a friend with an arm of her own greets on one picture. Outside the arm and the mouth nothing may change between
 * rest and the top of the greeting, and the arm has the colour of the arm she stands with. Today's painted wave
 * frames go through the same measurement here, and fail it.
 */
import { expect, test, type Page } from '@playwright/test';

/** A pixel has changed when a channel is further off than this (of 255). */
const CHANGED = 6;
/** Share of her pixels outside the arm and the mouth that may change: none, but for the anti-aliased edge of the measured area. */
const BODY = 0.001;
/** CIEDE2000 between the median skin of a painted hand and of the plate's own arm. 1 is about what an eye can tell side by side. */
const SKIN = 1;

/** Friends whose arm piece exists, the switch that turns it on, and their skin: a pixel's hue (degrees). */
const ARMED = [{ id: 'rocky', query: '&gestures=rocky', skin: [0, 20] }] as const;

type Which = 'rest' | 'top' | 'painted' | 'gone';
interface Sprite {
  x: number; y: number; originX: number; originY: number; displayWidth: number; displayHeight: number;
  frame: { name: string };
  getData(key: string): number;
  setVisible(on: boolean): Sprite; setScale(k: number): Sprite; setDepth(d: number): Sprite; setRotation(r: number): Sprite;
}
interface Frame { name: string; x: number; y: number; cutX: number; cutY: number; cutWidth: number; cutHeight: number; realWidth: number; realHeight: number; source: { image: CanvasImageSource } }
/** What this test reaches for inside the game. */
interface Actor {
  id: string; ready: boolean; sprite: Sprite;
  react(kind: string, now: boolean): void; toIdle(): void; show(frame: string): void;
  puppet: {
    mouthAt: number;
    mesh: { x: number; y: number; scaleX: number; scaleY: number; indices: number[]; vertices: number[]; setVisible(on: boolean): void };
    motor: { pose: Record<string, number>; step: () => unknown; arm: { raised: boolean; pose: object; shape: string }; hold(arm: object | null, mouth: number): void };
  };
}
interface Scene {
  cast?: Actor[];
  chars: { ensure(refs: string[][]): Promise<void>; releaseExcept: () => void };
  textures: { get(key: string): { get(name: string): Frame; getFrameNames(): string[] }; getTextureKeys(): string[] };
}
interface Stage {
  __dino?: { ctrl: { state: { screen: string } }; game: { loop: { smoothStep: boolean; lastTime: number; raf: { stop(): void }; step(t: number): void }; scene: { getScene(key: string): Scene } } };
  __step(ms: number): void;
  __pose(which: Which): number[][];
}

interface Measured {
  body: number;
  painted: number;
  bodyPixels: number;
  /** Pixels inside the arm's and mouth's area that differ at the top: the hand really was up. */
  moved: number;
  skin: Record<string, number>;
  paintedSkin: number;
}

async function measure(page: Page, id: string, skin: readonly [number, number]): Promise<Measured> {
  const clip = await page.evaluate(async (id) => {
    const w = window as unknown as Stage;
    const scene = w.__dino!.game.scene.getScene('game');
    // The painted wave, to compare with: a friend with an arm does not load it, and the screen would tidy it away.
    scene.chars.releaseExcept = () => {};
    await scene.chars.ensure([[id, 'wave']]);
    const loop = w.__dino!.game.loop;
    loop.smoothStep = false;
    loop.raf.stop();
    let clock = loop.lastTime;
    w.__step = (ms: number) => loop.step((clock += ms));
    const a = scene.cast!.find((x) => x.id === id)!;
    const motor = a.puppet.motor;
    for (let i = 0; i < 600 && !a.ready; i++) w.__step(1000 / 60);
    // The top of the real greeting: its arm and its mouth, on a body at rest.
    a.react('encouragement', true);
    for (let i = 0; i < 38; i++) w.__step(1000 / 60);
    if (!motor.arm.raised) throw new Error('the hand is not up');
    const top = { ...motor.arm.pose, shape: motor.arm.shape };
    a.toIdle();
    motor.step = () => motor.pose;
    for (const k of Object.keys(motor.pose)) motor.pose[k] = 0;
    for (const x of scene.cast!) if (x !== a) x.sprite.setVisible(false);
    const s = a.sprite;
    s.setScale(s.getData('baseScale'));
    // In front of the leaves.
    s.setDepth(9999);
    w.__pose = (which: Which) => {
      motor.hold(which === 'top' ? top : null, which === 'top' ? 1 : 0);
      if (which === 'painted') a.show('encouragement-20');
      else a.show('idle-00');
      if (which === 'painted' && s.frame.name !== 'encouragement-20') throw new Error(`the painted frame is not shown: ${s.frame.name}`);
      w.__step(0);
      s.setScale(s.getData('baseScale')).setRotation(0);
      s.setVisible(which !== 'gone');
      a.puppet.mesh.setVisible(which === 'rest' || which === 'top');
      w.__step(0);
      // Where arm and mouth are: the mesh's own cells after the plate and the eyes.
      const m = a.puppet.mesh;
      const from = a.puppet.mouthAt / 4;
      const cells: number[][] = [];
      if (which === 'rest' || which === 'top')
        for (let i = 0; i + 7 < m.indices.length; i += 8) {
          // A cell: its left pair of corners, then its right pair the other way round.
          const q = [m.indices[i]!, m.indices[i + 1]!, m.indices[i + 6]!, m.indices[i + 5]!];
          if (q[0]! >= from) cells.push(q.flatMap((v) => [m.x + m.vertices[v * 4]! * m.scaleX, m.y + m.vertices[v * 4 + 1]! * m.scaleY]));
        }
      return cells;
    };
    const top0 = s.y - s.displayHeight;
    return { x: Math.floor(s.x - s.originX * s.displayWidth), y: Math.floor(top0), width: Math.ceil(s.displayWidth), height: Math.floor(Math.min(window.innerHeight, s.y) - top0) };
  }, id);

  const shot = async (which: Which): Promise<{ png: string; cells: number[][] }> => {
    const cells = await page.evaluate((k) => (window as unknown as Stage).__pose(k), which);
    return { png: (await page.screenshot({ clip, path: test.info().outputPath(`${which}.png`) })).toString('base64'), cells };
  };
  // The page's own words are not part of the picture.
  await page.addStyleTag({ content: 'body > *:not(:has(canvas)), #ui { visibility: hidden !important }' });
  const rest = await shot('rest');
  const top = await shot('top');
  const painted = await shot('painted');
  const gone = await shot('gone');

  return page.evaluate(
    async ({ rest, top, painted, gone, clip, id, skin, CHANGED }) => {
      const w = window as unknown as Stage;
      const px = async (png: string): Promise<ImageData> => {
        const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const g = new OffscreenCanvas(im.width, im.height).getContext('2d')!;
        g.drawImage(im, 0, 0);
        return g.getImageData(0, 0, im.width, im.height);
      };
      const [a, b, c, none] = await Promise.all([px(rest.png), px(top.png), px(painted.png), px(gone.png)]);
      const k = a!.width / clip.width;
      // The measured area: her frame without the cells of the arm and the mouth, in both poses.
      const g = new OffscreenCanvas(a!.width, a!.height).getContext('2d')!;
      g.lineWidth = 4;
      for (const q of [...rest.cells, ...top.cells]) {
        g.beginPath();
        for (let i = 0; i < 8; i += 2) g.lineTo((q[i]! - clip.x) * k, (q[i + 1]! - clip.y) * k);
        g.closePath();
        g.fill();
        g.stroke();
      }
      const arm = g.getImageData(0, 0, a!.width, a!.height).data;
      const differs = (p: ImageData, q: ImageData, i: number): boolean => Math.max(...[0, 1, 2].map((j) => Math.abs(p.data[i + j]! - q.data[i + j]!))) > CHANGED;
      // Only her own pixels count, not the wall behind her.
      const off = (p: ImageData, q: ImageData): { n: number; of: number } => {
        let n = 0;
        let of = 0;
        for (let i = 0; i < p.data.length; i += 4) {
          if (arm[i + 3] || !differs(p, none!, i)) continue;
          of++;
          if (differs(p, q, i)) n++;
        }
        return { n: n / of, of };
      };
      let moved = 0;
      for (let i = 0; i < a!.data.length; i += 4) if (arm[i + 3] && differs(a!, b!, i)) moved++;

      // Skin, from the sheets themselves.
      const scene = w.__dino!.game.scene.getScene('game');
      const pixels = (key: string, name: string, box?: [number, number, number, number]): number[][] => {
        const f = scene.textures.get(key).get(name);
        if (f.name !== name) throw new Error(`no frame ${name} in ${key}: ${scene.textures.getTextureKeys().filter((k: string) => k.includes(id))}`);
        const g = new OffscreenCanvas(f.cutWidth, f.cutHeight).getContext('2d')!;
        g.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
        const [x, y, bw, bh] = box ? [box[0] * f.realWidth - f.x, box[1] * f.realHeight - f.y, box[2] * f.realWidth, box[3] * f.realHeight] : [0, 0, f.cutWidth, f.cutHeight];
        const d = g.getImageData(Math.max(0, x), Math.max(0, y), bw, bh).data;
        const all: number[][] = [];
        for (let i = 0; i < d.length; i += 4) {
          const [r, gg, bb] = [d[i]!, d[i + 1]!, d[i + 2]!];
          const hi = Math.max(r, gg, bb);
          const lo = Math.min(r, gg, bb);
          if (d[i + 3]! < 250 || hi < 150 || hi - lo < 90) continue;
          const hue = (60 * (hi === r ? (gg - bb) / (hi - lo) : hi === gg ? 2 + (bb - r) / (hi - lo) : 4 + (r - gg) / (hi - lo)) + 360) % 360;
          if (hue >= skin[0] && hue <= skin[1]) all.push([r, gg, bb]);
        }
        if (all.length < 500) throw new Error(`${name}: only ${all.length} pixels of skin`);
        return all;
      };
      const median = (all: number[][]): number[] => [0, 1, 2].map((j) => all.map((p) => p[j]!).sort((p, q) => p - q)[all.length >> 1]!);
      const lab = (rgb: number[]): number[] => {
        const l = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
        const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
        const x = f((0.4124564 * l[0] + 0.3575761 * l[1] + 0.1804375 * l[2]) / 0.95047);
        const y = f(0.2126729 * l[0] + 0.7151522 * l[1] + 0.072175 * l[2]);
        const z = f((0.0193339 * l[0] + 0.119192 * l[1] + 0.9503041 * l[2]) / 1.08883);
        return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
      };
      const deltaE = (p: number[], q: number[]): number => {
        const rad = Math.PI / 180;
        const [L1, a1, b1] = lab(p) as [number, number, number];
        const [L2, a2, b2] = lab(q) as [number, number, number];
        const c7 = ((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2) ** 7;
        const G = 1.5 - 0.5 * Math.sqrt(c7 / (c7 + 25 ** 7));
        const [C1, C2] = [Math.hypot(a1 * G, b1), Math.hypot(a2 * G, b2)];
        const h = (y: number, x: number): number => (Math.atan2(y, x) / rad + 360) % 360;
        const [h1, h2] = [h(b1, a1 * G), h(b2, a2 * G)];
        const dh = ((h2 - h1 + 540) % 360) - 180;
        const [L, C, H] = [(L1 + L2) / 2, (C1 + C2) / 2, h1 + dh / 2];
        const T = 1 - 0.17 * Math.cos((H - 30) * rad) + 0.24 * Math.cos(2 * H * rad) + 0.32 * Math.cos((3 * H + 6) * rad) - 0.2 * Math.cos((4 * H - 63) * rad);
        const dL = (L2 - L1) / (1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2));
        const dC = (C2 - C1) / (1 + 0.045 * C);
        const dH = (2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad)) / (1 + 0.015 * C * T);
        const R = -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((H - 275) / 25) ** 2)) * rad);
        return Math.sqrt(dL ** 2 + dC ** 2 + dH ** 2 + R * dC * dH);
      };
      const key = `char-${id}-idle`;
      // The plate's own arm: the two pieces cut from it. Together, because its light is uneven (the upper arm lies in
      // shade, the resting hand in light: 5 apart on one picture). The other hands were painted: they are measured.
      const own = median([...pixels(key, 'arm-upper'), ...pixels(key, 'arm-rest')]);
      const names = scene.textures.get(key).getFrameNames().filter((n: string) => /^arm-(?!upper|rest|core)[^@]*$/.test(n)) as string[];
      const body = off(a!, b!);
      return {
        body: body.n,
        bodyPixels: body.of,
        moved,
        painted: off(a!, c!).n,
        skin: Object.fromEntries(names.map((n) => [n, deltaE(own, median(pixels(key, n)))])),
        // The raised arm of the painted wave: the lower left of her frame, left of the neck.
        paintedSkin: deltaE(own, median(pixels(`char-${id}-wave`, 'encouragement-20', [0.03, 0.44, 0.31, 0.38]))),
      };
    },
    { rest, top, painted, gone, clip, id, skin, CHANGED },
  );
}

for (const { id, query, skin } of ARMED) {
  test(`${id} greets on one picture: nothing but the arm and the mouth changes, and the arm is her own colour`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('dino-mazes:save', JSON.stringify({ schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true, collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5, ordinaryCompletionsSinceGiganto: 1, gigantoUnlocked: true, gigantoCompleted: 0, totalCompleted: 5, introDone: true }));
    });
    await page.goto(`?test${query}`);
    await page.waitForFunction(() => {
      const dino = (window as unknown as Stage).__dino;
      return dino?.ctrl.state.screen === 'welcome' && dino.game.scene.getScene('game').cast?.length === 5;
    }, null, { timeout: 30_000 });
    await page.waitForTimeout(500);
    const m = await measure(page, id, skin);
    test.info().annotations.push({ type: 'measured', description: JSON.stringify(m) });
    console.info(id, JSON.stringify(m));
    expect(m.bodyPixels).toBeGreaterThan(50_000);
    expect(m.moved).toBeGreaterThan(10_000);
    expect(m.body).toBeLessThan(BODY);
    expect(Object.keys(m.skin).length).toBeGreaterThan(0);
    for (const [name, d] of Object.entries(m.skin)) expect(d, name).toBeLessThan(SKIN);
    // The gate is worth something: the painted wave does not pass it.
    expect(m.painted).toBeGreaterThan(BODY * 20);
    expect(m.paintedSkin).toBeGreaterThan(SKIN);
  });
}
