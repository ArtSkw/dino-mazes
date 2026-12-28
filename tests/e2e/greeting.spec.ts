/**
 * The gate for greetings (author, 27 December 2026: "these sprites have slightly different colours, and it shows"):
 * a friend with an arm of her own greets on one picture. Outside the arm and the mouth nothing may change between
 * rest and the top of the greeting, and the arm has the colour of the arm she stands with. Today's painted wave
 * frames go through the same measurement here, and fail it. The same for what a friend does in the maze on that
 * picture (src/game/reactions.ts): she speaks, cheers with both arms, looks up at a gift; against the paintings it was.
 */
import { expect, test, type Page } from '@playwright/test';

/** A pixel has changed when a channel is further off than this (of 255). */
const CHANGED = 6;
/** Share of her pixels outside the arm and the mouth that may change: none, but for the anti-aliased edge of the measured area. */
const BODY = 0.001;
/** CIEDE2000 between the median skin of a painted hand and of the plate's own arm. 1 is about what an eye can tell side by side. */
const SKIN = 1;
/** Speaking, a friend's chin comes down with her words, on the same picture: no more of her than this may move so (share of her pixels). */
const CHIN = 0.1;
/** How far on both sides of a raised arm's old edge the belly is compared (px of the picture; she is twice her size): further off lies her own shading. */
const EDGE = 8;

/**
 * Friends whose arm piece exists: their skin (a pixel's hue, degrees; `lit`: how bright and how colourful it is at least), the frame of the
 * greeting that is its top, the plate's own pieces of the arm, the painted ones, and where the arm is on today's
 * painted frame (shares of the canvas). `belly`: skin that was painted in behind the arm, compared with the skin round it (`pale`: as `lit`).
 * Giganto has no arm: he bows, and all of him moves. So his skin and his belly are compared as they are on the screen.
 */
interface Armed { id: string; skin: [number, number]; lit?: [number, number]; top: number; own: string[]; painted: string[]; box: [number, number, number, number]; belly?: [number, number]; pale?: [number, number]; bows?: true }
const ARMED: Armed[] = [
  { id: 'rocky', skin: [0, 20], top: 38, own: ['arm-upper', 'arm-rest'], painted: ['arm-open', 'arm-scratch'], box: [0.03, 0.44, 0.31, 0.38] },
  { id: 'tiny', skin: [62, 90], top: 62, own: ['arm-upper', 'arm-rest'], painted: ['arm-open'], box: [0.55, 0.6, 0.3, 0.38], belly: [36, 48] },
  { id: 'mazu', skin: [20, 37], top: 50, own: ['arm-upper', 'arm-rest'], painted: ['arm-open'], box: [0.72, 0.4, 0.28, 0.4], belly: [38, 48], pale: [150, 40] },
  { id: 'bill', skin: [180, 215], lit: [60, 20], top: 80, own: ['arm-upper', 'arm-rest'], painted: ['arm-open'], box: [0.62, 0.5, 0.3, 0.4], belly: [44, 52], pale: [150, 40] },
  { id: 'giganto', skin: [60, 95], top: 150, own: [], painted: [], box: [0.01, 0.56, 0.25, 0.3], belly: [32, 46], bows: true },
];

/** What a friend in the maze does on one picture: its frame that is the top, and the painted frame it was. */
interface Deed { deed: 'speaks' | 'cheers' | 'marvels'; at: number; was: string }
const DEEDS: Deed[] = [
  { deed: 'speaks', at: 40, was: 'talk-33' },
  { deed: 'cheers', at: 52, was: 'celebration-28' },
  { deed: 'marvels', at: 50, was: 'awe-2' },
];
/** Giganto's own: he looked over the board where the others cheer, and up at a gift he had no painting. */
const HEAVY: Record<Deed['deed'], Partial<Deed>> = { speaks: {}, cheers: { was: 'drawing-10' }, marvels: { was: 'celebration-31' } };
const QUEST: Record<string, [quest: string, treasure: string]> = { bill: ['bill-coconut', 'coconut'], tiny: ['tiny-flower', 'flower'], mazu: ['mazu-nut', 'nut'], rocky: ['rocky-shell', 'shell'], giganto: ['giganto-gigaflower', 'gigaflower'] };

/** Where the arm and the mouth are on the screen; `shade`: the box of the arm's soft shadow on the body, which goes when the arm lifts. */
interface Cells { arm: number[][]; shade: number[][]; plate: number[][] }
type Which = 'rest' | 'top' | 'painted' | 'gone';
interface Sprite {
  x: number; y: number; originX: number; originY: number; displayWidth: number; displayHeight: number;
  frame: { name: string };
  getData(key: string): number | undefined; setData(key: string, v: number): Sprite; setTexture(key: string, frame: string): Sprite;
  scaleX: number; setPosition(x: number, y: number): Sprite;
  setVisible(on: boolean): Sprite; setScale(k: number): Sprite; setDepth(d: number): Sprite; setRotation(r: number): Sprite;
}
interface Frame { name: string; x: number; y: number; cutX: number; cutY: number; cutWidth: number; cutHeight: number; realWidth: number; realHeight: number; source: { image: CanvasImageSource } }
interface Limb { raised: boolean; hand: string; pose: object; shape: string }
/** What this test reaches for inside the game. */
interface Actor {
  id: string; ready: boolean; sprite: Sprite;
  react(kind: string, now: boolean): void; toIdle(): void; show(frame: string): void;
  tick(): void; cheer(ms: number): void; awe(ms: number): void; talk(ms: number, lips: () => number): void;
  puppet: {
    mouthAt: number; hide(): void; rows: number[]; cols: number[];
    strips: Array<{ at: number; n: number }>;
    rig: { arm?: { shade?: number[]; under?: true } };
    mesh: { x: number; y: number; scaleX: number; scaleY: number; indices: number[]; vertices: number[]; setVisible(on: boolean): void };
    motor: { pose: Record<string, number>; step: () => unknown; arm: Limb | null; other: Limb | null; mouth: number; hold(arm: object | null, mouth: number, bow?: number, other?: object | null): void };
  };
}
interface Scene {
  cast?: Actor[];
  companion: Actor | null;
  chars: { releaseExcept: () => void };
  load: { multiatlas(key: string, json: string, dir: string): void; once(event: string, then: () => void): void; start(): void };
  children: { list: Array<{ setVisible?(on: boolean): void }> };
  textures: { get(key: string): { get(name: string): Frame; getFrameNames(): string[] }; getTextureKeys(): string[] };
}
interface Stage {
  __dino?: { ctrl: { state: { screen: string } }; game: { loop: { smoothStep: boolean; lastTime: number; raf: { stop(): void }; step(t: number): void }; scene: { getScene(key: string): Scene }; events: { on(event: string, then: () => void): void } } };
  __step(ms: number): void;
  __pose(which: Which): Cells;
}

interface Measured {
  body: number;
  /** The share of her that moved with the chin, and how far its colour is from what it was. */
  chin: number;
  chinSkin: number;
  painted: number;
  bodyPixels: number;
  /** Pixels inside the arm's and mouth's area that differ at the top: the hand really was up. */
  moved: number;
  skin: Record<string, number>;
  paintedSkin: number;
  belly: number | null;
  /** The same belly on today's painted frame, against the plate's. */
  paintedBelly: number | null;
  /** Skin and belly as they are on the screen, the further of the two: at the top of the greeting, and on the painted frame. */
  seen: number | null;
  seenPainted: number | null;
}

async function measure(page: Page, armed: Armed, deed: Deed | null = null): Promise<Measured> {
  const clip = await page.evaluate(async ({ id, top: greeted, deed }) => {
    const w = window as unknown as Stage;
    const scene = w.__dino!.game.scene.getScene('game');
    // The painted wave, to compare with: a friend with an arm does not load it, and the screen would tidy it away.
    scene.chars.releaseExcept = () => {};
    // (The game itself keeps only one frame of it under this key.)
    await new Promise<void>((done) => {
      scene.load.multiatlas(`char-${id}-wave`, `assets/characters/${id}/wave.json`, `assets/characters/${id}/`);
      if (deed) scene.load.multiatlas(`painted-${id}`, `assets/characters/${id}/more.json`, `assets/characters/${id}/`);
      scene.load.once('complete', () => done());
      scene.load.start();
    });
    const loop = w.__dino!.game.loop;
    loop.smoothStep = false;
    loop.raf.stop();
    let clock = loop.lastTime;
    w.__step = (ms: number) => loop.step((clock += ms));
    const a = deed ? scene.companion! : scene.cast!.find((x) => x.id === id)!;
    const motor = a.puppet.motor;
    for (let i = 0; i < 600 && !a.ready; i++) w.__step(1000 / 60);
    // The top of the real greeting: its arm and its mouth, on a body at rest.
    if (deed?.deed === 'speaks') a.talk(2000, () => 0.9);
    else if (deed?.deed === 'cheers') a.cheer(3000);
    else if (deed) a.awe(2000);
    else a.react('encouragement', true);
    for (let i = 0; i < (deed?.at ?? greeted); i++) w.__step(1000 / 60);
    if (deed && !motor.arm ? deed.deed === 'speaks' && motor.mouth < 0.4 : deed ? motor.mouth < 0.5 || (deed.deed === 'cheers' && !(motor.arm?.raised && motor.other?.raised)) || (deed.deed === 'marvels' && !(motor.arm?.hand === 'palm' && motor.other?.hand === 'palm')) : motor.arm ? !motor.arm.raised : motor.pose.bow! < 0.12) throw new Error('this is not the top of the greeting');
    const top = motor.arm && { ...motor.arm.pose, shape: motor.arm.shape };
    const second = deed && motor.other && { ...motor.other.pose, shape: motor.other.shape };
    const open = deed ? motor.mouth : 1;
    const bow = motor.pose.bow;
    a.toIdle();
    motor.step = () => motor.pose;
    for (const k of Object.keys(motor.pose)) motor.pose[k] = 0;
    for (const x of scene.cast ?? []) if (x !== a) x.sprite.setVisible(false);
    const s = a.sprite;
    // In the maze's corner she is small: twice as large, there is enough of her to measure.
    const size = (s.getData('baseScale') ?? s.scaleX) * (deed ? 2 : 1);
    s.setScale(size);
    // (There the scene keeps her base under the edge; here it is on it, in every pose.)
    const at = { x: s.x, y: deed ? window.innerHeight : s.y };
    s.setPosition(at.x, at.y);
    if (deed) s.setData('baseScale', size).setData('restY', at.y);
    // In front of the leaves.
    s.setDepth(9999);
    // Alone: a butterfly, or the light of her own cheer going out, is not a change in her.
    if (deed) w.__dino!.game.events.on('prerender', () => {
      for (const x of scene.children.list) if (x !== s && x !== a.puppet.mesh) x.setVisible?.(false);
    });
    w.__pose = (which: Which) => {
      motor.hold(which === 'top' ? top : null, which === 'top' && (motor.arm || deed) ? open : 0, which === 'top' && !(deed && motor.arm) ? bow : 0, which === 'top' ? second : null);
      if (Object.hasOwn(a, 'tick')) delete (a as Partial<Actor>).tick;
      a.show('idle-00');
      if (which === 'painted' && deed) {
        // (She no longer knows these frames, and would go back to her plate.)
        a.puppet.hide();
        s.setTexture(`painted-${id}`, deed.was);
        a.tick = () => {};
      } else if (which === 'painted') a.show('encouragement-20');
      if (which === 'painted' && s.frame.name !== (deed?.was ?? 'encouragement-20')) throw new Error(`the painted frame is not shown: ${s.frame.name}`);
      w.__step(0);
      s.setScale(size).setRotation(0).setPosition(at.x, at.y).setDepth(1e6);
      s.setVisible(which !== 'gone');
      a.puppet.mesh.setVisible(which === 'rest' || which === 'top');
      w.__step(0);
      // Where arm and mouth are: the mesh's own cells after the plate and the eyes.
      const m = a.puppet.mesh;
      const from = Math.min(a.puppet.mouthAt < 0 ? Infinity : a.puppet.mouthAt, ...a.puppet.strips.map((x) => x.at)) / 4;
      const soft = a.puppet.rig.arm?.shade ? [a.puppet.strips[a.puppet.rig.arm.under ? 1 : 0]!, ...(motor.other ? [a.puppet.strips[a.puppet.strips.length / 2]!] : [])] : [];
      const cells: Cells = { arm: [], shade: [], plate: [] };
      const plate = a.puppet.rows.length * a.puppet.cols.length;
      if (which === 'rest' || which === 'top')
        for (let i = 0; i + 7 < m.indices.length; i += 8) {
          // A cell: its left pair of corners, then its right pair the other way round.
          const q = [m.indices[i]!, m.indices[i + 1]!, m.indices[i + 6]!, m.indices[i + 5]!];
          const shade = soft.some((x) => q[0]! >= x.at / 4 && q[0]! < x.at / 4 + x.n);
          const kind = q[0]! < plate ? 'plate' : q[0]! < from ? null : shade ? 'shade' : 'arm';
          if (kind) cells[kind].push(q.flatMap((v) => [m.x + m.vertices[v * 4]! * m.scaleX, m.y + m.vertices[v * 4 + 1]! * m.scaleY]));
        }
      return cells;
    };
    const top0 = s.y - s.displayHeight;
    // Only what is on the screen: Giganto stands partly outside it, and a picture cannot start there.
    const left = Math.max(0, Math.floor(s.x - s.originX * s.displayWidth));
    const right = Math.min(window.innerWidth, Math.ceil(s.x + (1 - s.originX) * s.displayWidth));
    return { x: left, y: Math.floor(top0), width: right - left, height: Math.floor(Math.min(window.innerHeight, s.y) - top0) };
  }, { ...armed, deed });

  const shot = async (which: Which): Promise<{ png: string; cells: Cells }> => {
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
    async ({ rest, top, painted, gone, clip, deed, armed: { id, skin, lit: least, own: mine, painted: names, box: wave, belly: cream, pale, bows }, CHANGED, EDGE }) => {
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
      for (const q of [rest.cells, top.cells].flatMap((c) => [...c.arm, ...c.shade])) {
        g.beginPath();
        for (let i = 0; i < 8; i += 2) g.lineTo((q[i]! - clip.x) * k, (q[i + 1]! - clip.y) * k);
        g.closePath();
        g.fill();
        g.stroke();
      }
      const arm = g.getImageData(0, 0, a!.width, a!.height).data;
      // The plate's cells that moved: the chin.
      g.clearRect(0, 0, a!.width, a!.height);
      const chinCells: Array<[was: number[], now: number[]]> = [];
      if (!bows)
        for (const [i, q] of rest.cells.plate.entries()) {
          const to = top.cells.plate[i]!;
          if (q.every((v, j) => Math.abs(v - to[j]!) * k < 0.02)) continue;
          chinCells.push([q, to]);
          for (const at of [q, to]) {
            g.beginPath();
            for (let j = 0; j < 8; j += 2) g.lineTo((at[j]! - clip.x) * k, (at[j + 1]! - clip.y) * k);
            g.closePath();
            g.fill();
            g.stroke();
          }
        }
      const chin = g.getImageData(0, 0, a!.width, a!.height).data;
      const differs = (p: ImageData, q: ImageData, i: number): boolean => Math.max(...[0, 1, 2].map((j) => Math.abs(p.data[i + j]! - q.data[i + j]!))) > CHANGED;
      // Only her own pixels count, not the wall behind her.
      const off = (p: ImageData, q: ImageData): { n: number; of: number } => {
        let n = 0;
        let of = 0;
        for (let i = 0; i < p.data.length; i += 4) {
          if (arm[i + 3] || chin[i + 3] || !differs(p, none!, i)) continue;
          of++;
          if (differs(p, q, i)) n++;
        }
        return { n: n / of, of };
      };
      let moved = 0;
      for (let i = 0; i < a!.data.length; i += 4) if (arm[i + 3] && differs(a!, b!, i)) moved++;

      // Skin, from the sheets themselves.
      const scene = w.__dino!.game.scene.getScene('game');
      /** A lit pixel of skin: its hue between these two (degrees). */
      const within = (d: Uint8ClampedArray, i: number, [from, to]: readonly [number, number], [bright, colourful]: readonly [number, number] = [150, 90]): boolean => {
        const [r, gg, bb] = [d[i]!, d[i + 1]!, d[i + 2]!];
        const hi = Math.max(r, gg, bb);
        const lo = Math.min(r, gg, bb);
        if (hi < bright || hi - lo < colourful) return false;
        const hue = (60 * (hi === r ? (gg - bb) / (hi - lo) : hi === gg ? 2 + (bb - r) / (hi - lo) : 4 + (r - gg) / (hi - lo)) + 360) % 360;
        return hue >= from && hue <= to;
      };
      const pixels = (key: string, name: string, box?: [number, number, number, number]): number[][] => {
        const f = scene.textures.get(key).get(name);
        if (f.name !== name) throw new Error(`no frame ${name} in ${key}: ${scene.textures.getTextureKeys().filter((k: string) => k.includes(id))}`);
        const g = new OffscreenCanvas(f.cutWidth, f.cutHeight).getContext('2d')!;
        g.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
        const [x, y, bw, bh] = box ? [box[0] * f.realWidth - f.x, box[1] * f.realHeight - f.y, box[2] * f.realWidth, box[3] * f.realHeight] : [0, 0, f.cutWidth, f.cutHeight];
        const d = g.getImageData(Math.max(0, x), Math.max(0, y), bw, bh).data;
        const all: number[][] = [];
        for (let i = 0; i < d.length; i += 4) if (d[i + 3]! >= 250 && within(d, i, skin, least)) all.push([d[i]!, d[i + 1]!, d[i + 2]!]);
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
      const key = `char-${id}-${deed ? 'more' : 'idle'}`;
      // The plate's own arm: the two pieces cut from it. Together, because its light is uneven (the upper arm lies in
      // shade, the resting hand in light: 5 apart on one picture). The other hands were painted: they are measured.
      const own = mine.length ? median(mine.flatMap((n) => pixels(key, n))) : null;
      const from = (p: number[] | null, q: number[]): number => (p ? deltaE(p, q) : 0);
      // The belly that shows when the arm is up, and the belly right beside it.
      let behind: number | null = null;
      let today: number | null = null;
      // (Speaking, she keeps her arms where they are; at a gift they hardly leave the belly.)
      if (cream && !bows && (!deed || deed.deed === 'cheers')) {
        const mask = (cells: number[][], width: number): Uint8ClampedArray => {
          const g = new OffscreenCanvas(a!.width, a!.height).getContext('2d')!;
          g.lineWidth = width;
          g.lineJoin = 'round';
          for (const q of cells) {
            g.beginPath();
            for (let i = 0; i < 8; i += 2) g.lineTo((q[i]! - clip.x) * k, (q[i + 1]! - clip.y) * k);
            g.closePath();
            g.fill();
            g.stroke();
          }
          return g.getImageData(0, 0, a!.width, a!.height).data;
        };
        const [was, near, now] = [mask(rest.cells.arm, 1), mask(rest.cells.arm, 50), mask(top.cells.arm, 6)];
        // With both arms up nearly all of the belly shows, its lit middle and its sides in shade: there it is compared
        // along the edge of where the arms were, this far to both sides, where a patch would show.
        const edge = (d: Uint8ClampedArray, on: boolean): Uint8ClampedArray => {
          const [from, to] = [0, 1].map(() => new OffscreenCanvas(a!.width, a!.height).getContext('2d')!) as [OffscreenCanvasRenderingContext2D, OffscreenCanvasRenderingContext2D];
          const m = new ImageData(a!.width, a!.height);
          for (let i = 3; i < d.length; i += 4) m.data[i] = !!d[i] === on ? 255 : 0;
          from.putImageData(m, 0, 0);
          for (let t = 0; t < 24; t++) to.drawImage(from.canvas, EDGE * Math.cos((t * Math.PI) / 12), EDGE * Math.sin((t * Math.PI) / 12));
          return to.getImageData(0, 0, a!.width, a!.height).data;
        };
        const [outside, inside] = deed ? [edge(was, true), edge(was, false)] : [near, null];
        const shown: number[][] = [];
        const beside: number[][] = [];
        for (let i = 0; i < b!.data.length; i += 4) {
          if (now[i + 3] || !(was[i + 3] && inside ? inside : outside)[i + 3] || !within(b!.data, i, cream, pale)) continue;
          (was[i + 3] ? shown : beside).push([b!.data[i]!, b!.data[i + 1]!, b!.data[i + 2]!]);
        }
        if (shown.length < 500 || beside.length < 500) throw new Error(`belly: ${shown.length} pixels behind the arm, ${beside.length} beside it`);
        behind = deltaE(median(beside), median(shown));
        const lit = (p: ImageData): number[][] => {
          const all: number[][] = [];
          for (let i = 0; i < p.data.length; i += 4) if (!arm[i + 3] && differs(a!, none!, i) && within(a!.data, i, cream, pale) && within(p.data, i, cream, pale)) all.push([p.data[i]!, p.data[i + 1]!, p.data[i + 2]!]);
          return all;
        };
        today = deltaE(median(lit(a!)), median(lit(c!)));
      }
      let seen: number | null = null;
      let seenPainted: number | null = null;
      if (cream && bows) {
        const on = (p: ImageData, hue: readonly [number, number]): number[] => {
          const all: number[][] = [];
          for (let i = 0; i < p.data.length; i += 4) if (differs(p, none!, i) && within(p.data, i, hue)) all.push([p.data[i]!, p.data[i + 1]!, p.data[i + 2]!]);
          return median(all);
        };
        const off = (p: ImageData): number => Math.max(...[skin, cream].map((hue) => deltaE(on(a!, hue), on(p, hue))));
        [seen, seenPainted] = [off(b!), off(c!)];
      }
      const body = off(a!, b!);
      // The chin moved, so it is not the same pixel by pixel. But the same point of her is the same skin: where it was, and where it is.
      let lowered = 0;
      for (let i = 0; i < arm.length; i += 4) if (chin[i + 3] && !arm[i + 3] && differs(a!, none!, i)) lowered++;
      const apart: number[] = [];
      for (const [q, to] of chinCells) {
        // Its two triangles, each from its own corner, a point every other pixel.
        for (const [o, u, v] of [[0, 2, 6], [4, 6, 2]] as const) {
          const n = Math.ceil((Math.abs(q[2]! - q[0]!) * k) / 2);
          const rows = Math.ceil((Math.abs(q[7]! - q[1]!) * k) / 2);
          for (let y = 0; y < rows; y++)
            for (let x = 0; x < n; x++) {
              const [f, g] = [(x + 0.5) / n, (y + 0.5) / rows];
              if (f + g > 1) continue;
              const at = (c: number[]): number => {
                const [px, py] = [0, 1].map((e) => Math.round((c[o + e]! + (c[u + e]! - c[o + e]!) * f + (c[v + e]! - c[o + e]!) * g - (e ? clip.y : clip.x)) * k));
                return px! < 0 || py! < 0 || px! >= a!.width || py! >= a!.height ? -1 : (py! * a!.width + px!) * 4;
              };
              const [was, now] = [at(q), at(to)];
              if (was < 0 || now < 0 || arm[was + 3] || arm[now + 3] || !differs(a!, none!, was)) continue;
              apart.push(deltaE([...a!.data.slice(was, was + 3)], [...b!.data.slice(now, now + 3)]));
            }
        }
      }
      if (chinCells.length && apart.length < 200) throw new Error(`chin: only ${apart.length} points of it to be seen`);
      return {
        body: body.n,
        chin: lowered / (lowered + body.of),
        chinSkin: apart.sort((p, q) => p - q)[apart.length >> 1] ?? 0,
        bodyPixels: body.of,
        moved,
        painted: off(a!, c!).n,
        // The other arm against its own two pieces: it lies in another light.
        skin: Object.fromEntries([...names.map((n) => [n, from(own, median(pixels(key, n)))]), ...(deed && !bows ? [['other-open', from(median(['other-upper', 'other-rest'].flatMap((n) => pixels(key, n))), median(pixels(key, 'other-open')))]] : [])]),
        paintedSkin: from(own, median(pixels(`char-${id}-wave`, 'encouragement-20', wave))),
        belly: behind,
        paintedBelly: today,
        seen,
        seenPainted,
      };
    },
    { rest, top, painted, gone, clip, armed, deed, CHANGED, EDGE },
  );
}

const saved = (page: Page): Promise<unknown> =>
  page.addInitScript(() => {
    localStorage.setItem('dino-mazes:save', JSON.stringify({ schemaVersion: 1, settings: { lang: 'pl', muted: true, difficulty: 'easy', motion: 'system' }, langChosen: true, collection: {}, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5, ordinaryCompletionsSinceGiganto: 1, gigantoUnlocked: true, gigantoCompleted: 0, totalCompleted: 5, introDone: true }));
  });

for (const armed of ARMED) {
  const { id } = armed;
  test(`${id} greets on one picture: nothing but the arm and the mouth changes, and the arm is her own colour`, async ({ page }) => {
    await saved(page);
    await page.goto('?test&gestures=off');
    await page.waitForFunction(() => {
      const dino = (window as unknown as Stage).__dino;
      return dino?.ctrl.state.screen === 'welcome' && dino.game.scene.getScene('game').cast?.length === 5;
    }, null, { timeout: 30_000 });
    await page.waitForTimeout(500);
    const m = await measure(page, armed);
    test.info().annotations.push({ type: 'measured', description: JSON.stringify(m) });
    console.info(id, JSON.stringify(m));
    expect(m.bodyPixels).toBeGreaterThan(50_000);
    if (armed.bows) {
      expect(m.seen).toBeLessThan(SKIN);
      expect(m.seenPainted).toBeGreaterThan(SKIN);
      return;
    }
    expect(m.moved).toBeGreaterThan(10_000);
    expect(m.body).toBeLessThan(BODY);
    for (const [name, d] of Object.entries(m.skin)) expect(d, name).toBeLessThan(SKIN);
    if (armed.belly) expect(m.belly).toBeLessThan(SKIN);
    // The gate is worth something: the painted wave does not pass it.
    expect(m.painted).toBeGreaterThan(BODY * 20);
    expect(Math.max(m.paintedSkin, m.paintedBelly ?? 0)).toBeGreaterThan(SKIN);
  });
}

for (const armed of ARMED)
  for (const deed of DEEDS.map((d) => (armed.bows ? { ...d, ...HEAVY[d.deed] } : d)))
    test(`${armed.id} ${deed.deed} on one picture: nothing but the arms and the mouth changes, and both arms are her own colour`, async ({ page }) => {
      await saved(page);
      await page.goto('?test&gestures=off&opening=off');
      await page.waitForFunction(() => (window as unknown as Stage).__dino?.ctrl.state.screen === 'welcome', null, { timeout: 30_000 });
      await page.evaluate(([id, [questId, treasureId]]) => {
        const { ctrl } = (window as unknown as { __dino: { ctrl: { state: { session: object | null }; newSession(o: object): void } } }).__dino;
        ctrl.newSession({ keepQuestOf: { ...ctrl.state.session, characterId: id, questId, treasureId, intro: false, special: id === 'giganto' }, difficultyOverride: 'easy' });
      }, [armed.id, QUEST[armed.id]!] as const);
      await page.waitForFunction((id) => {
        const friend = (window as unknown as Stage).__dino!.game.scene.getScene('game').companion;
        return friend?.id === id && friend.ready;
      }, armed.id, { timeout: 20_000 });
      // The leaves over the maze are gone.
      await page.waitForTimeout(2_500);
      const m = await measure(page, armed, deed);
      test.info().annotations.push({ type: 'measured', description: JSON.stringify(m) });
      console.info(armed.id, deed.deed, JSON.stringify(m));
      expect(m.bodyPixels).toBeGreaterThan(50_000);
      // What it was does not pass.
      expect(m.painted).toBeGreaterThan(BODY * 20);
      if (armed.bows) {
        expect(m.seen).toBeLessThan(SKIN);
        return;
      }
      expect(m.moved).toBeGreaterThan(deed.deed === 'speaks' ? 300 : 3_000);
      expect(m.body).toBeLessThan(BODY);
      expect(m.chin).toBeLessThan(CHIN);
      expect(m.chinSkin).toBeLessThan(SKIN);
      for (const [name, d] of Object.entries(m.skin)) expect(d, name).toBeLessThan(SKIN);
      if (deed.deed === 'cheers' && armed.belly) expect(m.belly).toBeLessThan(SKIN);
    });
