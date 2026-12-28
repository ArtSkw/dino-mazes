/**
 * The pace of the way between the first screen and a maze (docs/TRAILER_POLISH.md decision 24): the
 * leaves are shut only for a moment, and whoever is behind them is there when they part.
 *
 * Measured on the game's own time: the page's clock and its styles' movements are stepped a frame at
 * a time, so the numbers are the same on a busy computer and on an idle one.
 */
import { expect, test, type Page } from '@playwright/test';

const FRAME = 16;

type Frame = {
  /** Ms since the press. */
  t: number;
  /** How much of the screen the leaves leave open (0..1). */
  open: number;
  screen: string;
  travel: boolean;
  /** Everybody on screen: how far up (0..1), and how much of her place the leaves leave open. */
  friends: Array<{ id: string; up: number; seen: number }>;
  /** What is played or read: the quest card, or the maze's board (0..1). */
  stage: number;
  /** The card's words and its button can be read, and a tap on the button lands on it. */
  words: number;
  button: number;
  pressable: boolean;
  /** Who has said something so far. */
  said: string[];
};

/** Installs `__step(ms)`: moves the styles on by so much and tells what is on screen. */
async function watch(page: Page, press: string): Promise<void> {
  await page.evaluate((press) => {
    type Actor = { id: string; frameHeight: number; sprite: { active: boolean; visible: boolean; alpha: number; x: number; y: number; originX: number; scaleX: number; scaleY: number; displayWidth: number; getData(k: string): number | undefined } };
    const w = window as unknown as {
      __dino: { ctrl: { state: { screen: string; travel: unknown }; speak(...a: unknown[]): number; restartGame(): void }; game: { scene: { getScene(k: string): { cast: Actor[]; companion: Actor | null; board: { alpha: number } | null } } } };
      __step(ms: number): Frame;
      __rest(): void;
    };
    const { ctrl, game } = w.__dino;
    const scene = game.scene.getScene('game');
    const curtains = document.querySelector<HTMLElement>('.curtains')!;
    const [W, H] = [96, Math.round((96 * innerHeight) / innerWidth)];
    const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    const leaves = [...curtains.querySelectorAll<HTMLImageElement>('img.curtain-leaf')];
    const small = new Map(leaves.map((img) => {
      const c = Object.assign(document.createElement('canvas'), { width: 64, height: 96 });
      c.getContext('2d')!.drawImage(img, 0, 0, 64, 96);
      return [img, c] as const;
    }));
    /** What the leaves cover, drawn small; read as the share of a box that they leave open. */
    const draw = (): ((x: number, y: number, w: number, h: number) => number) => {
      if (curtains.hidden) return () => 1;
      const [kx, ky] = [W / innerWidth, H / innerHeight];
      g.clearRect(0, 0, W, H);
      for (const [img, c] of small) {
        // (Each stands turned about its own hinge.)
        const cs = getComputedStyle(img);
        const [ox = 0, oy = 0] = cs.transformOrigin.split(' ').map(parseFloat);
        const [x = 0, y = 0] = cs.translate.split(' ').map(parseFloat);
        g.setTransform(new DOMMatrix().scale(kx, ky).translate(x + ox, y + oy).rotate(parseFloat(cs.rotate) || 0).translate(-ox, -oy));
        g.drawImage(c, 0, 0, img.offsetWidth, img.offsetHeight);
      }
      g.resetTransform();
      const px = g.getImageData(0, 0, W, H).data;
      return (x, y, w, h) => {
        let [n, free] = [0, 0];
        for (let i = Math.max(0, Math.floor(x * kx)); i < Math.min(W, (x + w) * kx); i++) {
          for (let j = Math.max(0, Math.floor(y * ky)); j < Math.min(H, (y + h) * ky); j++) {
            n++;
            if (px[(j * W + i) * 4 + 3]! < 128) free++;
          }
        }
        return n ? free / n : 0;
      };
    };
    const said: string[] = [];
    const speak = ctrl.speak.bind(ctrl);
    ctrl.speak = (...a: unknown[]) => {
      said.push(String(a[0]));
      return speak(...a);
    };
    const since = new Map<Animation, number>();
    let t = 0;
    const move = (): void => {
      for (const a of document.getAnimations()) {
        if (!since.has(a)) {
          a.pause();
          since.set(a, t);
        }
        const [now, end] = [t - since.get(a)!, Number(a.effect?.getComputedTiming().endTime ?? Infinity)];
        if (now >= end) a.finish();
        else a.currentTime = now;
      }
    };
    w.__rest = () => {
      for (const a of document.getAnimations()) {
        if (a.effect?.getTiming().iterations === Infinity) a.play();
        else a.finish();
      }
      ctrl.speak = speak;
    };
    w.__step = (ms) => {
      t += ms;
      move();
      const free = draw();
      const card = document.querySelector<HTMLElement>('.intro')!;
      const alpha = (sel: string): number => (card.hidden ? 0 : Number(getComputedStyle(card.querySelector(sel)!).opacity));
      const go = card.querySelector<HTMLElement>('.btn-go')!;
      const r = go.getBoundingClientRect();
      return {
        t,
        open: free(0, 0, innerWidth, innerHeight),
        screen: ctrl.state.screen,
        travel: !!ctrl.state.travel,
        friends: [...scene.cast, ...(scene.companion ? [scene.companion] : [])].map((a) => {
          const s = a.sprite;
          const rest = s.getData('restY') ?? s.y;
          const height = Math.abs(s.scaleX) * a.frameHeight;
          return { id: a.id, up: s.active && s.visible && s.alpha > 0.5 ? Math.min(1, 1 - (s.y - rest) / (s.scaleY * a.frameHeight)) : 0, seen: free(s.x - s.originX * s.displayWidth, rest - height, s.displayWidth, height) };
        }),
        stage: ctrl.state.screen === 'intro' ? alpha('.intro-card') : ctrl.state.screen === 'play' ? (scene.board?.alpha ?? 0) : 1,
        words: alpha('.intro-prompt'),
        button: alpha('.btn-go'),
        pressable: !card.hidden && !ctrl.state.travel && go.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
        said: [...said],
      };
    };
    if (press === 'over') ctrl.restartGame();
    else document.querySelector<HTMLElement>(press)!.click();
  }, press);
}

/** A press, and every frame of the next second and a half. */
async function go(page: Page, press: string, to: string): Promise<Frame[]> {
  // What the other side needs is fetched in a quiet moment (scene.ts keepAtHand).
  await page.waitForFunction(() => {
    const { chars } = (window as unknown as { __dino: { game: { scene: { getScene(k: string): { chars: { atHand: Map<string, Promise<unknown>> } } } } } }).__dino.game.scene.getScene('game');
    return chars.atHand.size > 0 && Promise.all([...chars.atHand.values()]).then((all) => all.every((s) => s !== undefined));
  });
  await page.evaluate(() => Promise.all([...document.querySelectorAll<HTMLImageElement>('.curtains img')].filter((i) => i.src).map((i) => i.decode().catch(() => undefined))));
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 200);
  await watch(page, press);
  const frames: Frame[] = [];
  for (let t = 0; t < 1500; t += FRAME) {
    await page.clock.runFor(FRAME);
    frames.push(await page.evaluate((ms) => (window as unknown as { __step(ms: number): Frame }).__step(ms), FRAME));
  }
  await page.evaluate(() => (window as unknown as { __rest(): void }).__rest());
  await page.clock.resume();
  expect(frames.at(-1)).toMatchObject({ screen: to, travel: false, open: 1 });
  return frames;
}

/** The leaves shut, but only for a moment; and where they leave the view open there is somebody to see. */
function brisk(frames: Frame[], to: string): number {
  const SHUT = 0.003;
  const shut = frames.findIndex((f) => f.open < SHUT);
  const parts = frames.findIndex((f, i) => i > shut && f.open >= SHUT);
  const change = frames.findIndex((f) => f.screen === to);
  expect(shut, 'they shut').toBeGreaterThan(-1);
  expect(change, 'the place changes behind them').toBeGreaterThanOrEqual(shut - 1);
  expect(change).toBeLessThan(parts);
  const shutFor = frames[parts]!.t - frames[shut]!.t;
  expect(shutFor, 'shut').toBeLessThanOrEqual(300);
  for (const f of frames.slice(parts)) {
    expect(f.friends.length, `somebody is there at ${f.t} ms`).toBeGreaterThan(0);
    expect(f.stage, `the card or the board at ${f.t} ms`).toBeGreaterThan(0.66);
    for (const { id, up, seen } of f.friends) if (seen > 0.15) expect(up, `${id} at ${f.t} ms`).toBeGreaterThan(0.66);
  }
  for (const f of frames) if (f.open < 0.95) expect(f.pressable, `no button works behind the leaves (${f.t} ms)`).toBe(false);
  for (const f of frames) if (f.open < 0.95) expect(f.said, `nobody talks behind the leaves (${f.t} ms)`).toEqual([]);
  return shutFor;
}
const first = (frames: Frame[], f: (x: Frame) => boolean): number => frames.find(f)?.t ?? Infinity;

for (const [device, size] of [['tablet', { width: 1180, height: 820 }], ['phone', { width: 390, height: 844 }]] as const) {
  test.describe(`the pace of the ways, ${device}`, () => {
    test.use({ viewport: size });

    test('the leaves shut only for a moment, and nobody waits before an empty place: to the maze, home, back and from the beginning', async ({ page }) => {
      test.setTimeout(120_000);
      await page.clock.install();
      await page.goto('?test&world=jungle');
      await page.waitForFunction(`window.__dino?.ctrl.state.screen === 'welcome'`);
      const times: Record<string, number> = {};

      const there = await go(page, '.btn-play', 'intro');
      times['shut, Graj'] = brisk(there, 'intro');
      times['the quest can be read'] = first(there, (f) => f.words > 0.9 && f.button > 0.9);
      times['"Szukajmy!" can be pressed'] = first(there, (f) => f.pressable);
      expect(times['the quest can be read']).toBeLessThanOrEqual(1200);
      expect(times['"Szukajmy!" can be pressed']).toBeLessThanOrEqual(1200);

      await page.locator('.btn-go').click();
      await page.waitForFunction(`window.__dino.ctrl.state.screen === 'play'`);
      const home = await go(page, '.home-btn', 'welcome');
      times['shut, home'] = brisk(home, 'welcome');
      times['the friends are home'] = first(home, (f) => f.friends.length === 5 && f.friends.every((a) => a.up > 0.97));
      expect(times['the friends are home']).toBeLessThanOrEqual(1100);

      times['shut, continue'] = brisk(await go(page, '.btn-play', 'play'), 'play');
      times['shut, start over'] = brisk(await go(page, 'over', 'welcome'), 'welcome');
      test.info().annotations.push({ type: 'ms', description: JSON.stringify(times) });
    });
  });
}

test('a friend whose pictures do not come keeps nobody behind the leaves', async ({ page }) => {
  await page.route(/\/stage[^/]*\.webp$/, (route) => route.abort());
  await page.goto('?test&world=jungle');
  await page.waitForFunction(`window.__dino?.ctrl.state.screen === 'welcome'`);
  await page.locator('.btn-play').click({ force: true });
  await expect(page.locator('.btn-go')).toBeVisible({ timeout: 15_000 });
  await page.locator('.btn-go').click();
  await page.waitForFunction(`window.__dino.ctrl.state.screen === 'play'`);
});
