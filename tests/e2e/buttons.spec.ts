import { expect, test, type Page } from '@playwright/test';

/**
 * One family of buttons, leaf and wood (author, 28 December 2026; docs/TRAILER_POLISH.md decision 23).
 * Walks every screen in both languages and four sizes, and measures each button it can see there:
 * the word on one line and clear of the edges, a target of at least 56 px, targets that do not meet,
 * switches of one width, and the word's contrast read from the painted pixels under its letters.
 */
const TARGET = 56;
const CONTRAST = 4.5;

interface Dino {
  ctrl: {
    state: {
      screen: string; awaitingTap: boolean; celebrating: boolean; travel?: unknown;
      maze: { width: number; entranceNode: number; entrance: { outside: { x: number; y: number } }; metrics: { solution: number[] } };
    };
    failLoading(): void;
  };
}
interface Seen {
  name: string; w: number; h: number; box: [number, number, number, number]; strip: boolean;
  label: { text: string; lines: number; cut: boolean; left: number; right: number; top: number; bottom: number; ink: string; rect: [number, number, number, number] } | null;
}

const until = (page: Page, screen: string): Promise<unknown> =>
  page.waitForFunction((s) => {
    const st = (window as unknown as { __dino?: Dino }).__dino?.ctrl.state;
    return st?.screen === s && !st.celebrating && !st.travel;
  }, screen, { timeout: 30_000 });

/** Every button on top of the screen (nothing over its middle), with its word. */
const seen = (page: Page): Promise<Seen[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('#ui button')].flatMap((el): Seen[] => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || !top || !el.contains(top)) return [];
      // The gate's target is the whole screen; its painted button is inside.
      const box = (el.querySelector<HTMLElement>('.btn') ?? el).getBoundingClientRect();
      const label = el.querySelector<HTMLElement>('.label');
      // How far a tap still counts, up to 28 px either way: an area may reach past the box, into the gaps.
      const reach = (ux: number, uy: number): number =>
        [-1, 1].reduce((n, s) => {
          let d = 0;
          while (d < 28 && el.contains(document.elementFromPoint(r.x + r.width / 2 + s * (d + 1) * ux, r.y + r.height / 2 + s * (d + 1) * uy))) d++;
          return n + d;
        }, 0);
      const out: Seen = { name: `${el.className.replace(/ *(tapped|pulse)/g, '')} "${(label ?? el).textContent?.trim() || el.getAttribute('aria-label')}"`, w: Math.max(el.offsetWidth, reach(1, 0)), h: Math.max(el.offsetHeight, reach(0, 1)), box: [r.left, r.top, r.right, r.bottom], strip: el.classList.contains('cast-btn'), label: null };
      if (label?.textContent) {
        const range = document.createRange();
        range.selectNodeContents(label);
        const t = range.getBoundingClientRect();
        const tops = new Set([...range.getClientRects()].map((c) => Math.round(c.top)));
        out.label = {
          text: label.textContent, lines: tops.size, cut: label.scrollWidth > label.clientWidth + 1,
          left: t.left - box.left, right: box.right - t.right, top: t.top - box.top, bottom: box.bottom - t.bottom,
          ink: getComputedStyle(label).color, rect: [t.left, t.top, t.width, t.height],
        };
      }
      return [out];
    }),
  );

/** The least contrast of each word against the paint its own letters stand on: the screen with the words, and without. */
async function contrasts(page: Page, words: NonNullable<Seen['label']>[]): Promise<Array<[string, number]>> {
  const shot = async (): Promise<string> => (await page.screenshot({ animations: 'disabled' })).toString('base64');
  const withWords = await shot();
  const style = await page.addStyleTag({ content: '#ui button .label { color: transparent !important; text-shadow: none !important; }' });
  const without = await shot();
  await style.evaluate((s) => (s as HTMLElement).remove());
  const found = await page.evaluate(async ([a, b, list]) => {
    const pixels = async (png: string): Promise<ImageData> => {
      const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
      const c = new OffscreenCanvas(im.width, im.height).getContext('2d', { willReadFrequently: true })!;
      c.drawImage(im, 0, 0);
      return c.getImageData(0, 0, im.width, im.height);
    };
    const [on, off] = [await pixels(a), await pixels(b)];
    const k = on.width / window.innerWidth;
    const lum = (rgb: ArrayLike<number>, i = 0): number => {
      const [r = 0, g = 0, bl = 0] = [0, 1, 2].map((n) => ((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))((rgb[i + n] as number) / 255));
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    return list.map(({ text, ink, rect }): [string, number] => {
      const letter = ink.match(/[\d.]+/g)!.map(Number);
      const l = lum(letter);
      const found: number[] = [];
      for (let y = Math.max(0, Math.round(rect[1] * k)); y < Math.min(on.height, (rect[1] + rect[3]) * k); y++) {
        for (let x = Math.max(0, Math.round(rect[0] * k)); x < Math.min(on.width, (rect[0] + rect[2]) * k); x++) {
          const i = (y * on.width + x) * 4;
          // A letter: the picture with words has its ink here.
          if (Math.abs(on.data[i]! - letter[0]!) + Math.abs(on.data[i + 1]! - letter[1]!) + Math.abs(on.data[i + 2]! - letter[2]!) > 24) continue;
          const p = lum(off.data, i);
          found.push((Math.max(l, p) + 0.05) / (Math.min(l, p) + 0.05));
        }
      }
      found.sort((p, q) => p - q);
      return [text, found.length < 40 ? 0 : found[Math.floor(found.length / 100)]!];
    });
  }, [withWords, without, words] as const);
  if (found.some(([, r]) => r < CONTRAST)) {
    await test.info().attach('with words', { body: Buffer.from(withWords, 'base64'), contentType: 'image/png' });
    await test.info().attach('without words', { body: Buffer.from(without, 'base64'), contentType: 'image/png' });
  }
  return found;
}

async function check(page: Page, screen: string, expected: RegExp[]): Promise<void> {
  const all = await seen(page);
  for (const e of expected) expect(all.map((b) => b.name).join(' | '), screen).toMatch(e);
  for (const b of all) {
    const tag = `${screen}: ${b.name}`;
    expect(b.w, `${tag} width`).toBeGreaterThanOrEqual(TARGET);
    expect(b.h, `${tag} height`).toBeGreaterThanOrEqual(TARGET);
    if (!b.label) continue;
    expect(b.label.lines, `${tag} on one line`).toBe(1);
    expect(b.label.cut, `${tag} not cut`).toBe(false);
    for (const side of ['left', 'right'] as const) expect(b.label[side], `${tag} clear of its ${side} edge`).toBeGreaterThanOrEqual(8);
    for (const side of ['top', 'bottom'] as const) expect(b.label[side], `${tag} clear of its ${side} edge`).toBeGreaterThanOrEqual(3);
  }
  // No target over another. (A friend may stand behind a control: the control is the one on top there.)
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    if (a.strip !== b.strip) return;
    const over = Math.min(Math.min(a.box[2], b.box[2]) - Math.max(a.box[0], b.box[0]), Math.min(a.box[3], b.box[3]) - Math.max(a.box[1], b.box[1]));
    expect(over, `${screen}: ${a.name} over ${b.name}`).toBeLessThan(0.5);
  }));
  const words = (list: Seen[]): NonNullable<Seen['label']>[] => list.flatMap((b) => (b.label ? [b.label] : []));
  let ratios = await contrasts(page, words(all));
  // On a loaded machine two walks in about a hundred misread one word (0 and 3.6, cause not found; the same
  // words read 8 and more otherwise). A real flaw is there every time: look again, twice at most, and say so.
  for (let i = 0; i < 2 && ratios.some(([, r]) => r < CONTRAST); i++) {
    test.info().annotations.push({ type: 'looked again', description: `${screen}: ${JSON.stringify(ratios.filter(([, r]) => r < CONTRAST))}` });
    await page.waitForTimeout(400);
    ratios = await contrasts(page, words(await seen(page)));
  }
  for (const [text, ratio] of ratios) {
    test.info().annotations.push({ type: 'contrast', description: `${ratio.toFixed(2)} ${text} (${screen})` });
    expect(ratio, `${screen}: contrast of "${text}"`).toBeGreaterThanOrEqual(CONTRAST);
  }
}

for (const lang of ['pl', 'en'] as const) {
  for (const [name, width, height] of [['tablet', 1180, 820], ['tablet upright', 820, 1180], ['phone', 390, 844], ['phone sideways', 844, 390]] as const) {
    test(`${lang}, ${name}: every button on every screen fits its word and a finger`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      // A returning child with treasures, whose next quest is Giganto's (his has "Łatwiejszy labirynt").
      await page.addInitScript((l) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('dino-mazes:save', JSON.stringify({ schemaVersion: 1, settings: { lang: l, muted: false, music: false, voices: false, difficulty: 'easy', motion: 'system' }, langChosen: true, collection: { coconut: { count: 12, firstFoundAt: '2026-12-09' } }, recentQuestIds: [], recentLayoutHashes: [], questBag: [], completedOrdinaryMazes: 5, ordinaryCompletionsSinceGiganto: 5, gigantoUnlocked: true, gigantoCompleted: 0, totalCompleted: 5, introDone: true }));
      }, lang);
      const pl = lang === 'pl';

      await page.goto('?test&opening=hill');
      await page.waitForFunction(() => (window as unknown as { __dino?: Dino }).__dino?.ctrl.state.awaitingTap === true, null, { timeout: 30_000 });
      await page.waitForTimeout(700);
      await check(page, 'gate', [pl ? /Dotknij, żeby zacząć/ : /Tap to start/]);
      await page.evaluate(() => (window as unknown as { __dino: Dino }).__dino.ctrl.failLoading());
      await check(page, 'failed loading', [pl ? /Spróbuj jeszcze raz/ : /Try again/]);

      await page.goto('?test&gestures=off');
      await until(page, 'welcome');
      await expect(page.locator('.cast-btn')).toHaveCount(5);
      await page.waitForTimeout(900);
      expect((await seen(page)).filter((b) => b.strip), 'all five friends can be tapped').toHaveLength(5);
      await check(page, 'first screen', [pl ? /"Graj"/ : /"Play"/, /collection-btn/, /settings-btn/, /cast-btn/]);

      await page.getByRole('button', { name: pl ? /^Graj/ : /^Play/ }).click({ force: true });
      await until(page, 'intro');
      await page.waitForTimeout(1_600);
      await check(page, 'quest', [pl ? /Szukajmy!/ : /Let's look!/]);
      await page.getByRole('button', { name: pl ? /Szukajmy/ : /Let's look/ }).click({ force: true });
      await until(page, 'play');
      await page.waitForTimeout(900);

      // The way there, as arrow keys.
      const keys = await page.evaluate(() => {
        const m = (window as unknown as { __dino: Dino }).__dino.ctrl.state.maze;
        const at = [m.entranceNode, ...m.metrics.solution].map((n) => (n === m.entranceNode ? m.entrance.outside : { x: (n % m.width) + 0.5, y: Math.floor(n / m.width) + 0.5 }));
        return at.slice(1).map((p, i) => {
          const [dx, dy] = [p.x - at[i]!.x, p.y - at[i]!.y];
          return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : dy > 0 ? 'ArrowDown' : 'ArrowUp';
        });
      });
      // Three starts over bring the butterfly.
      for (let i = 0; i < 3; i++) {
        await page.locator('.play-surface').focus();
        await page.keyboard.press(keys[0]!);
        await page.locator('.reset-btn').click({ force: true });
        await page.waitForTimeout(80);
      }
      await expect(page.locator('.hint-btn:not(.hint-waiting)')).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(900);
      await check(page, 'maze', [/reset-btn/, /hint-btn/, /home-btn/, ...(name === 'tablet upright' ? [/btn-round small/] : [])]);

      await page.locator('.settings-btn').click({ force: true });
      await page.waitForTimeout(600);
      await page.locator('.settings-body').evaluate((e) => e.scrollTo(0, 0));
      await check(page, 'settings', [/Polski/, /English/, pl ? /"Tak"/ : /"On"/]);
      const switches = await page.locator('.segmented').evaluateAll((s) => s.map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, right: r.right, icons: e.querySelectorAll('svg').length, halves: [...e.querySelectorAll<HTMLElement>('.seg')].map((b) => b.offsetWidth) }; }));
      expect(switches).toHaveLength(5);
      for (const s of switches) {
        expect(Math.abs(s.w - switches[0]!.w)).toBeLessThan(0.5);
        expect(Math.abs(s.right - switches[0]!.right)).toBeLessThan(0.5);
        expect(s.icons).toBe(0);
        expect(Math.abs(s.halves[0]! - s.halves[1]!)).toBeLessThanOrEqual(1);
      }
      // The lower half of the panel, where the screen is too low for all of it.
      await page.locator('.settings-body').evaluate((e) => e.querySelector('.link-danger')!.scrollIntoView({ block: 'center' }));
      // (A phone's mazes are capped: Giganto's has no easier one there, so none is offered.)
      const easier = pl ? /Łatwiejszy labirynt/ : /Easier maze/;
      const tablet = name.startsWith('tablet');
      await check(page, 'settings, lower half', [pl ? /Zacznij grę od nowa/ : /Start the game over/, ...(tablet ? [easier] : [])]);
      if (!tablet) await expect(page.getByRole('button', { name: easier })).toHaveCount(0);
      await page.locator('.link-danger').click({ force: true });
      await page.waitForTimeout(500);
      await check(page, 'start over?', [pl ? /Anuluj/ : /Cancel/, pl ? /Tak, od nowa/ : /Yes, start over/]);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(page.locator('.settings')).toBeHidden();

      await page.locator('.play-surface').focus();
      for (const k of keys) await page.keyboard.press(k);
      await page.waitForFunction(() => [...document.querySelectorAll('.next-btn')].some((e) => e.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })), null, { timeout: 30_000 });
      await page.waitForTimeout(1_200);
      await check(page, 'reward', [pl ? /Kolejna przygoda/ : /Next adventure/]);
      if (await page.locator('.collection').isVisible()) {
        await page.keyboard.press('Escape');
        await expect(page.locator('.collection')).toBeHidden();
        await page.waitForTimeout(900);
        await check(page, 'solved maze', [pl ? /Kolejna przygoda/ : /Next adventure/]);
      }
      await page.locator('.home-btn').click({ force: true });
      await until(page, 'welcome');
      await page.waitForTimeout(900);
      await check(page, 'first screen again', [pl ? /"Graj( dalej)?"/ : /"(Play|Continue)"/]);
    });
  }
}
