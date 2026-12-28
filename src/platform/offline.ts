/**
 * Offline support (plan Phase 5). The service worker precaches the versioned
 * build. A new version waits until a safe boundary (welcome screen, quest intro
 * or reward screen) before activating, and the page is never force-reloaded,
 * so a drawing session can't be stranded. The next launch uses the new version.
 *
 * Voices are not precached (they would double the download for one language
 * nobody hears): once the game is running, the chosen language's clips are
 * fetched one by one in the background into the voice cache, which the service
 * worker answers from, and clips of older recordings are dropped. What did not
 * come is asked for again later in the session, and at the next launch.
 */
import type { Controller } from '../app/controller';
import type { Lang } from '../domain/types';
import { voiceFiles } from '../game/audio';
import { importKit } from '../game/worldKit';

/** The first wait before trying again; each further one is twice as long. */
const AGAIN_MS = 60_000;

export function registerServiceWorker(ctrl: Controller): void {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  const safe = (): boolean => ['welcome', 'intro', 'reward'].includes(ctrl.state.screen) && !ctrl.state.celebrating;
  window.addEventListener('load', async () => {
    // A waiting version drops this one's files as it takes over, on this very screen: have the other worlds' code first.
    await importKit();
    const register = (again = AGAIN_MS): Promise<void> => navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .then((reg) => {
        const tryActivate = (): void => {
          if (reg.waiting && safe()) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        };
        reg.addEventListener('updatefound', () => {
          reg.installing?.addEventListener('statechange', tryActivate);
        });
        ctrl.on((e) => {
          if (e.type === 'state') tryActivate();
        });
        tryActivate();
        let kept: Lang | null = null;
        let retry = 0;
        const fetchVoices = async (lang: Lang, again = AGAIN_MS): Promise<void> => {
          const whole = await keepVoices(lang);
          if (!whole && kept === lang) {
            window.clearTimeout(retry);
            retry = window.setTimeout(() => void fetchVoices(lang, again * 2), again);
          }
        };
        const keep = (): void => {
          if (kept === ctrl.lang) return;
          kept = ctrl.lang;
          window.clearTimeout(retry);
          void fetchVoices(ctrl.lang);
        };
        ctrl.on((e) => {
          if (e.type === 'state') keep();
        });
        window.setTimeout(keep, 4000);
        // Check for updates now and then while the game stays open.
        window.setInterval(() => void reg.update().catch(() => undefined), 60 * 60 * 1000);
      }, (err: unknown) => {
        console.warn('The game cannot be kept for offline play yet:', err);
        window.setTimeout(() => void register(again * 2), again);
      });
    void register();
  });
}

const VOICE_CACHE = 'dino-voices';
let keeping: Promise<unknown> = Promise.resolve();

/** Keep one language's voices for offline play (one at a time, gently), drop old takes. False: some are still missing. */
function keepVoices(lang: Lang): Promise<boolean> {
  const pass = keeping.then(async () => {
    if (!('caches' in window)) return true;
    let whole = true;
    const base = new URL(import.meta.env.BASE_URL, location.href);
    const known = new Set([...voiceFiles('pl'), ...voiceFiles('en')].map((src) => new URL(src, base).href));
    const cache = await caches.open(VOICE_CACHE);
    for (const req of await cache.keys()) if (!known.has(req.url)) await cache.delete(req);
    for (const src of voiceFiles(lang)) {
      const href = new URL(src, base).href;
      if (await cache.match(href)) continue;
      // Put away here and not by the service worker, which may not be in control of this page yet.
      const res = await fetch(href).catch(() => null);
      // A clip that cannot be put away (no room) ends the round: the rest would be downloaded for nothing.
      if (res?.ok) await cache.put(href, res);
      else whole = false;
      await new Promise((r) => window.setTimeout(r, 30));
    }
    return whole;
  }).catch(() => false);
  keeping = pass;
  return pass;
}
