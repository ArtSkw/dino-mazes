/**
 * The collection's motion (docs/TRAILER_POLISH.md, addendum: the reward journey):
 *
 * - it opens out of a chest: a circle grows from the chest over the screen
 *   (420 ms from the button, 480 ms with a thin gold rim from the stage chest)
 *   and folds back into the chest on the button when it closes (240 ms);
 * - act 2 of a new treasure: the treasure crosses the cut at the stage chest,
 *   its nest answers, it flies one arc into it and lands as the slot's own
 *   image; then the friend cheers and "Kolejna przygoda" waits lower right;
 * - its own quiet life: found treasures breathe (CSS), a hidden nest stirs now
 *   and then, a tapped hidden nest wiggles "not yet", the friend breathes,
 *   blinks and cheers with the child.
 *
 * Reduced motion: no circle, no flight, no pop-up; 150 ms opacity steps and the
 * finished state at once. Blinking stays.
 */
import type { Controller } from '../app/controller';
import type { CharacterId, TreasureId } from '../domain/types';
import { ASSETS, assetUrl, friendFrame } from '../game/assets';
import type { FriendFrame, Rect } from '../platform/layout';
import { h, place } from './dom';

/** Optional art from the trailer delivery (A7 painted nests, the sharper backdrop); absent until exported. */
export type ArtRef = { image: string; width: number; height: number };
export const TRAILER_ART = ASSETS as unknown as {
  trailer?: { nests?: { empty?: ArtRef; gold?: ArtRef; goldLarge?: ArtRef } };
  backgrounds: { collectionHd?: ArtRef & { bytes?: number } };
};

export interface FriendFrames {
  id: CharacterId;
  idle: string;
  blink: string;
  cheer: string;
  cheer2: string;
  content: string;
}

type Pose = Exclude<keyof FriendFrames, 'id'>;
const POSES: Pose[] = ['idle', 'blink', 'cheer', 'cheer2', 'content'];

interface Slot {
  id: TreasureId;
  btn: HTMLButtonElement;
  art: HTMLElement;
  img: HTMLImageElement;
  name: HTMLElement;
}

interface Deps {
  root: HTMLElement;
  overlay: HTMLElement;
  ctrl: Controller;
  slots: Slot[];
  next: HTMLButtonElement;
  chest: HTMLButtonElement;
  background: HTMLElement;
  rerender: () => void;
}

interface Journey {
  id: TreasureId;
  slot: Slot | null;
  from: { x: number; y: number; size: number };
  landed: boolean;
  done: boolean;
}

type Pt = { x: number; y: number };

const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;
const easeInCubic = (t: number): number => t ** 3;
const sineInOut = (t: number): number => -(Math.cos(Math.PI * t) - 1) / 2;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
/** A soft settle (ζ ≈ 0.7) for things that land in place. */
const SETTLE = 'cubic-bezier(0.3, 1.35, 0.55, 1)';

export class CollectionLife {
  /** "Nowy skarb: kokos!" for the visit the reward journey opens; null: "Moje skarby". */
  journeyTitle: string | null = null;
  /** True while the circle folds back into the chest (the overlay stays drawn). */
  closing = false;

  private d: Deps;
  private rim: HTMLElement;
  private irisFrame = 0;
  private irisDone: (() => void) | null = null;
  private j: Journey | null = null;
  private timers: number[] = [];
  private anims: Animation[] = [];
  private shown = false;
  private swallowClick = false;
  private swallowTimer = 0;
  private stirTimer = 0;
  private hdSwapped = false;

  // Friend
  private frames: FriendFrames | null = null;
  private friend: HTMLElement;
  private friendBody: HTMLElement;
  private friendImgs: Record<Pose, HTMLImageElement>;
  private fern: HTMLImageElement;
  private leaf: HTMLImageElement;
  private friendState: 'none' | 'waiting' | 'up' = 'none';
  private base: 'idle' | 'content' = 'idle';
  private poseTimers: number[] = [];
  private blinkTimer = 0;

  constructor(d: Deps) {
    this.d = d;
    this.rim = h('div', { class: 'iris-rim', 'aria-hidden': 'true', hidden: true });
    d.root.append(this.rim);
    this.friendImgs = Object.fromEntries(POSES.map((p) => [p, h('img', { class: `f-${p}`, alt: '', draggable: 'false' })])) as Record<Pose, HTMLImageElement>;
    this.friendBody = h('div', { class: 'cfriend-body' }, h('div', { class: 'cfriend-breath' }, ...POSES.map((p) => this.friendImgs[p])));
    this.friend = h('div', { class: 'cfriend', 'aria-hidden': 'true', hidden: true, 'data-pose': 'idle' }, this.friendBody);
    const fol = (id: string, cls: string): HTMLImageElement => h('img', { class: cls, 'data-src': assetUrl(ASSETS.foliage[id]?.image ?? ''), alt: '', draggable: 'false', 'aria-hidden': 'true', hidden: true });
    this.fern = fol('fern', 'cbush cbush-fern');
    this.leaf = fol('monstera', 'cbush cbush-leaf');
    d.overlay.insertBefore(this.friend, d.next);
    d.overlay.insertBefore(this.fern, d.next);
    d.overlay.insertBefore(this.leaf, d.next);
    this.friend.addEventListener('click', () => this.tapFriend());

    // A tap during act 2 skips to its finished state, and does nothing else.
    d.overlay.addEventListener(
      'pointerdown',
      () => {
        if (!this.j || this.j.done) return;
        this.finishJourney();
        this.swallowClick = true;
        window.clearTimeout(this.swallowTimer);
        this.swallowTimer = window.setTimeout(() => (this.swallowClick = false), 700);
      },
      true,
    );
    d.overlay.addEventListener(
      'click',
      (e) => {
        if (!this.swallowClick) return;
        this.swallowClick = false;
        e.stopPropagation();
        e.preventDefault();
      },
      true,
    );
  }

  private get reduced(): boolean {
    return this.d.ctrl.state.reducedMotion;
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(window.setTimeout(fn, ms));
  }

  private play(el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions): Animation {
    const a = el.animate(frames, opts);
    this.anims.push(a);
    return a;
  }

  // ---------------------------------------------------------------------------
  // Opening and closing

  /** An ordinary open (the chest on the button was tapped). Call after the overlay is shown. */
  openFrom(p: Pt): void {
    this.reset();
    this.swapBackground();
    if (this.reduced) {
      this.fade(true);
      this.enterFriend('static', 'idle');
      this.startAmbient(0);
      return;
    }
    // The chest's lid opens, then the collection grows out of it.
    this.d.chest.classList.add('lid-open');
    this.iris('open', p, 420, false);
    this.later(420, () => this.d.chest.classList.remove('lid-open'));
    this.settle(this.d.slots.map((s) => s.btn), 330);
    this.friendState = 'waiting';
    this.friend.classList.add('waiting');
    this.later(700, () => {
      this.enterFriend('pop', 'cheer');
      this.later(200, () => this.cheer(4, 90));
    });
    this.startAmbient(1600);
  }

  /** Act 2 of a new treasure, out of the stage chest at `from`. Call after the overlay is shown. */
  journey(id: TreasureId, from: { x: number; y: number; size: number }): void {
    this.reset();
    this.swapBackground();
    const slot = this.d.slots.find((s) => s.id === id) ?? null;
    this.j = { id, slot, from, landed: false, done: false };
    this.d.rerender();
    this.base = 'content';
    const ctrl = this.d.ctrl;
    if (this.reduced || !slot) {
      // The collection appears with the treasure already in its gold nest and its name shown.
      this.j.landed = true;
      this.d.rerender();
      this.fade(true);
      this.enterFriend('static', 'cheer');
      ctrl.sfx('badge');
      this.later(600, () => this.complete());
      return;
    }
    ctrl.sfx('ui-leaf', 0.7);
    this.iris('open', from, 480, true);

    // The treasure crosses the cut: the slot's own image, placed exactly where the stage treasure is.
    const art = slot.art;
    slot.btn.classList.add('flying');
    const start = this.flipTo(art, from);
    art.style.transform = start.css;
    const nest = slot.btn.querySelector<HTMLElement>('.slot-nest');

    // Nests settle outward from the chest's point, nearest first (the arriving one too, empty and dim).
    const order = this.d.slots
      .map((s) => ({ el: s === slot ? (nest ?? s.btn) : s.btn, dist: distTo(s.btn, from) }))
      .sort((a, b) => a.dist - b.dist)
      .map((o) => o.el);
    this.settle(order, 150);
    this.friendState = 'waiting';
    this.friend.classList.add('waiting');

    // 450: it lifts 24 px; the friend pops up cheering.
    const lifted = { ...start, y: start.y - 24 };
    this.later(450, () => {
      this.play(art, [{ transform: start.css }, { transform: lifted.css }], { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' });
      this.enterFriend('pop', 'cheer');
      ctrl.sfx('hop', 0.6);
    });
    // 650: its nest answers before it leaves; the friend turns to look (awe; the content smile until A6).
    this.later(650, () => {
      if (nest) {
        this.play(nest, [{ rotate: '0deg', filter: 'brightness(1)' }, { rotate: '-4deg', filter: 'brightness(1.12)', offset: 0.3 }, { rotate: '4deg', filter: 'brightness(1.12)', offset: 0.65 }, { rotate: '0deg', filter: 'brightness(1.06)' }], { duration: 200, easing: 'ease-in-out', fill: 'forwards' });
      }
      this.setPose('content');
    });
    // 830: one arc into the nest.
    this.later(830, () => {
      ctrl.sfx('reward-fly', 0.7);
      const flight = arcFrames(lifted, 0.18);
      this.play(art, flight, { duration: 640, easing: 'linear', fill: 'forwards' });
      const home = rectCentre(slot.art);
      for (const t of [0.25, 0.5, 0.75]) {
        this.later(640 * t, () => {
          const p = arcPoint(lifted, 0.18, t);
          this.sparkles({ x: home.x + p.x, y: home.y + p.y }, 1, 10, 3);
        });
      }
    });
    // 1470: it lands as the slot's own image; the nest turns gold.
    this.later(1470, () => this.land());
    // 2100: the way on.
    this.later(2100, () => this.complete());
  }

  private land(): void {
    const j = this.j;
    if (!j || j.landed || !j.slot) return;
    const slot = j.slot;
    j.landed = true;
    for (const a of slot.art.getAnimations()) a.cancel();
    slot.art.style.transform = '';
    // Squash 12 % on the nest, then a spring (ζ 0.5, 3 Hz) back to rest.
    this.play(slot.art, springFrames(0.12, 0.5, 3, 640), { duration: 640, easing: 'linear' });
    this.d.rerender();
    slot.name.style.opacity = '0';
    this.later(280, () => {
      const a = this.play(slot.name, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: 'linear', fill: 'forwards' });
      a.onfinish = (): void => {
        slot.name.style.opacity = '';
      };
    });
    this.d.ctrl.sfx('badge');
    const c = rectCentre(slot.art);
    this.sparkles(c, 8, slot.art.getBoundingClientRect().width * 0.55, 0);
    // The two neighbouring nests nudge 3 % away and back.
    this.later(40, () => {
      const sib = [slot.btn.previousElementSibling, slot.btn.nextElementSibling].filter((e): e is HTMLElement => e instanceof HTMLElement);
      for (const n of sib) {
        const r = n.getBoundingClientRect();
        const dx = Math.sign(r.left + r.width / 2 - c.x) * r.width * 0.03;
        const dy = Math.sign(r.top + r.height / 2 - c.y) * r.height * 0.03 * (Math.abs(r.top - slot.btn.getBoundingClientRect().top) > 4 ? 1 : 0);
        this.play(n, [{ translate: '0 0' }, { translate: `${dx}px ${dy}px`, offset: 0.35 }, { translate: '0 0' }], { duration: 300, easing: 'ease-out' });
      }
    });
    this.hop();
    this.cheer(4, 90);
  }

  /** The journey's finished state: treasure home, name shown, friend content, the button there. */
  private complete(): void {
    const j = this.j;
    if (!j || j.done) return;
    j.done = true;
    j.slot?.btn.classList.remove('flying');
    this.d.rerender();
    this.d.ctrl.sfx('ui-wood');
    this.startAmbient(4000);
  }

  /** A tap during act 2: everything jumps to where it was going. */
  private finishJourney(): void {
    const j = this.j;
    if (!j || j.done) return;
    for (const t of this.timers) window.clearTimeout(t);
    this.timers = [];
    for (const a of this.anims) a.cancel();
    this.anims = [];
    this.finishIris();
    for (const s of this.d.slots) {
      s.art.style.transform = '';
      s.name.style.opacity = '';
    }
    if (!j.landed) this.d.ctrl.sfx('badge');
    j.landed = true;
    this.friend.classList.remove('waiting');
    if (this.friendState !== 'up') this.enterFriend('static', 'content');
    else this.setPose('content');
    this.complete();
  }

  /** The circle folds back into the chest on its button, then `then` runs (e.g. the next quest). */
  close(to: Pt, then?: () => void): void {
    if (this.closing) return;
    this.finishJourney();
    this.closing = true;
    // Taps go straight through to what the folding circle uncovers.
    this.d.overlay.classList.add('closing');
    this.stopAmbient();
    this.d.ctrl.closeOverlay();
    then?.();
    const done = (): void => {
      this.closing = false;
      this.d.overlay.classList.remove('closing');
      this.d.overlay.style.clipPath = '';
      this.d.chest.classList.remove('lid-open');
      this.d.rerender();
    };
    if (this.reduced) {
      this.fade(false, done);
      return;
    }
    this.d.chest.classList.add('lid-open');
    this.iris('close', to, 240, false, () => {
      done();
      // The lid snaps shut on its treasures.
      this.d.chest.classList.remove('lid-shut');
      void this.d.chest.offsetWidth;
      this.d.chest.classList.add('lid-shut');
      window.setTimeout(() => this.d.chest.classList.remove('lid-shut'), 420);
    });
  }

  /** A resize during act 2 ends in the solved maze, collection closed. */
  interrupt(): void {
    if (!this.j || this.j.done) return;
    this.finishJourney();
    this.d.ctrl.closeOverlay();
  }

  /** The collection is not drawn (render): stop everything and forget this visit. */
  hidden(): void {
    if (!this.shown && !this.j) return;
    this.shown = false;
    this.reset();
    this.journeyTitle = null;
    this.friendState = 'none';
    this.friend.classList.remove('waiting');
    this.d.overlay.style.clipPath = '';
  }

  private reset(): void {
    for (const t of this.timers) window.clearTimeout(t);
    this.timers = [];
    for (const a of this.anims) a.cancel();
    this.anims = [];
    this.finishIris();
    this.closing = false;
    this.d.overlay.classList.remove('closing');
    this.stopAmbient();
    this.stopFriend();
    for (const s of this.d.slots) {
      s.art.style.transform = '';
      s.name.style.opacity = '';
      s.btn.classList.remove('flying');
    }
    this.j = null;
    this.base = 'idle';
    this.d.overlay.getAnimations().forEach((a) => a.cancel());
    for (const sp of this.d.overlay.querySelectorAll('.spark')) sp.remove();
  }

  /** The new treasure, still on its way: its nest looks empty until it lands. */
  arriving(id: TreasureId): boolean {
    return !!this.j && this.j.id === id && !this.j.landed;
  }

  /** "Kolejna przygoda" inside the collection: on the reward screen, once the journey has finished. */
  showNext(want: boolean): void {
    this.d.next.hidden = !(want && (!this.j || this.j.done));
  }

  // ---------------------------------------------------------------------------
  // The circle

  private iris(mode: 'open' | 'close', at: Pt, ms: number, rim: boolean, onDone?: () => void): void {
    this.finishIris();
    const o = this.d.overlay;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const R = Math.max(Math.hypot(at.x, at.y), Math.hypot(vw - at.x, at.y), Math.hypot(at.x, vh - at.y), Math.hypot(vw - at.x, vh - at.y)) + 6;
    const ease = mode === 'open' ? easeOutCubic : easeInCubic;
    const t0 = performance.now();
    const set = (r: number): void => {
      o.style.clipPath = `circle(${r.toFixed(1)}px at ${at.x.toFixed(1)}px ${at.y.toFixed(1)}px)`;
      if (rim) place(this.rim, { x: at.x - r, y: at.y - r, w: 2 * r, h: 2 * r });
    };
    this.rim.hidden = !rim;
    set(mode === 'open' ? 0 : R);
    const finish = (): void => {
      cancelAnimationFrame(this.irisFrame);
      this.irisFrame = 0;
      this.irisDone = null;
      this.rim.hidden = true;
      if (mode === 'open') o.style.clipPath = '';
      onDone?.();
    };
    this.irisDone = finish;
    const step = (now: number): void => {
      const t = Math.min(1, (now - t0) / ms);
      const e = ease(t);
      set(mode === 'open' ? R * e : R * (1 - e));
      if (t < 1) this.irisFrame = requestAnimationFrame(step);
      else finish();
    };
    this.irisFrame = requestAnimationFrame(step);
  }

  private finishIris(): void {
    this.irisDone?.();
  }

  private fade(inOut: boolean, onDone?: () => void): void {
    const a = this.d.overlay.animate(inOut ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'steps(2, end)', fill: inOut ? 'none' : 'forwards' });
    a.onfinish = (): void => {
      onDone?.();
      if (!inOut) a.cancel();
    };
  }

  /** Swap in the sharper backdrop once the collection has been opened (never before first play). */
  private swapBackground(): void {
    const hd = TRAILER_ART.backgrounds.collectionHd;
    if (this.hdSwapped || !hd?.image) return;
    this.hdSwapped = true;
    const url = assetUrl(hd.image);
    const img = new Image();
    img.onload = (): void => {
      this.d.background.style.backgroundImage = `url(${url})`;
    };
    img.src = url;
  }

  // ---------------------------------------------------------------------------
  // Nests

  /** Nests settle into place: scale 0.92 → 1 (ζ ≈ 0.7), 40 ms apart. */
  private settle(els: HTMLElement[], delay: number): void {
    els.forEach((el, i) => {
      this.play(el, [{ scale: '0.92' }, { scale: '1' }], { duration: 360, delay: delay + i * 40, easing: SETTLE, fill: 'backwards' });
    });
  }

  /** A hidden nest, tapped: it wiggles twice and the leaves rustle. "Not yet", never "no". */
  notYet(btn: HTMLElement): void {
    this.d.ctrl.sfx('ui-leaf', 0.6);
    if (this.reduced) return;
    btn.animate([{ rotate: '0deg' }, { rotate: '-4deg' }, { rotate: '4deg' }, { rotate: '-4deg' }, { rotate: '4deg' }, { rotate: '0deg' }], { duration: 480, easing: 'ease-in-out' });
  }

  /** Now and then one hidden nest stirs (±2°) and lets out a single sparkle: a promise. */
  private startAmbient(delay: number): void {
    this.stopAmbient();
    if (this.reduced) return;
    const tick = (): void => {
      const hidden = this.d.slots.filter((s) => !s.btn.classList.contains('found'));
      const busy = !!this.j && !this.j.done;
      const s = hidden[Math.floor(Math.random() * hidden.length)];
      if (s && !busy && !this.closing) {
        s.btn.animate([{ rotate: '0deg' }, { rotate: '-2deg' }, { rotate: '2deg' }, { rotate: '0deg' }], { duration: 240, easing: 'ease-in-out' });
        const r = s.btn.querySelector('.slot-nest')?.getBoundingClientRect();
        if (r) this.sparkles({ x: r.left + r.width * 0.78, y: r.top + r.height * 0.2 }, 1, 6, 0);
      }
      this.stirTimer = window.setTimeout(tick, rand(8000, 14000));
    };
    this.stirTimer = window.setTimeout(tick, delay + rand(8000, 14000));
  }

  private stopAmbient(): void {
    window.clearTimeout(this.stirTimer);
    this.stirTimer = 0;
  }

  /** Small gold sparkles, each from the point that was just touched. */
  private sparkles(at: Pt, n: number, reach: number, size: number): void {
    if (this.reduced) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3);
      const d = reach * rand(0.7, 1.15);
      const px = Math.round(size || rand(10, 16));
      const sp = h('span', { class: 'spark', 'aria-hidden': 'true', style: `left:${at.x - px / 2}px;top:${at.y - px / 2}px;width:${px}px;height:${px}px` });
      this.d.overlay.append(sp);
      const anim = sp.animate(
        [
          { transform: 'translate(0, 0) scale(0.2) rotate(0deg)', opacity: 1 },
          { transform: `translate(${Math.cos(a) * d * 0.7}px, ${Math.sin(a) * d * 0.7}px) scale(1) rotate(30deg)`, opacity: 1, offset: 0.45 },
          { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(0.3) rotate(60deg)`, opacity: 0 },
        ],
        { duration: rand(460, 620), easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
      );
      anim.onfinish = (): void => sp.remove();
      anim.oncancel = (): void => sp.remove();
    }
  }

  /** The transform that puts a slot's treasure at the stage treasure's place and size. */
  private flipTo(art: HTMLElement, from: { x: number; y: number; size: number }): { x: number; y: number; s: number; css: string } {
    art.style.transform = '';
    const img = art.querySelector('img') ?? art;
    const r = img.getBoundingClientRect();
    const iw = (img as HTMLImageElement).naturalWidth || 1;
    const ih = (img as HTMLImageElement).naturalHeight || 1;
    // object-fit: contain — the drawn picture's longer side inside the box.
    const k = Math.min(r.width / iw, r.height / ih);
    const longer = Math.max(iw * k, ih * k) || r.width || 1;
    const c = rectCentre(art);
    const x = from.x - c.x;
    const y = from.y - c.y;
    const s = from.size / longer;
    return { x, y, s, css: flipCss(x, y, s, 0) };
  }

  // ---------------------------------------------------------------------------
  // The friend

  setFriend(f: FriendFrames | null): void {
    this.frames = f;
    if (f) for (const p of POSES) this.friendImgs[p].src = f[p];
  }

  friendFrame(): FriendFrame | null {
    return this.frames ? friendFrame(this.frames.id) : null;
  }

  /** The friend's frame rect (lower left, base below the edge) and her bush; null: no friend. */
  placeFriend(frame: Rect | null): void {
    this.shown = true;
    const on = !!frame && !!this.frames;
    this.friend.hidden = !on;
    this.fern.hidden = !on;
    this.leaf.hidden = !on;
    if (!on || !frame || !this.frames) return;
    const cut = ASSETS.characters[this.frames.id].cutFade ?? 0;
    place(this.friend, { ...frame, y: frame.y + Math.ceil(frame.h * cut) + 2 });
    // Her bush, as on the maze: the fern at the screen's edge, the monstera leaf in front of her base.
    const vh = window.innerHeight;
    const fw = Math.max(70, frame.w * 0.5);
    const fh = fw * ((ASSETS.foliage['fern']?.height ?? 384) / (ASSETS.foliage['fern']?.width ?? 362));
    place(this.fern, { x: fw * 0.32 - fw / 2, y: vh + fw * 0.12 - fh, w: fw, h: fh });
    const lw = frame.w * 0.42;
    const lh = lw * ((ASSETS.foliage['monstera']?.height ?? 360) / (ASSETS.foliage['monstera']?.width ?? 384));
    place(this.leaf, { x: frame.x + frame.w / 2 + frame.w * 0.42 - lw / 2, y: vh + frame.w * 0.14 - lh, w: lw, h: lh });
    for (const img of [this.fern, this.leaf]) {
      if (img.dataset['src']) {
        img.src = img.dataset['src'];
        img.removeAttribute('data-src');
      }
    }
    if (this.friendState === 'none') this.enterFriend('static', this.base);
  }

  private enterFriend(how: 'pop' | 'static', pose: Pose): void {
    this.friendState = 'up';
    this.friend.classList.remove('waiting');
    this.setPose(pose);
    this.scheduleBlink();
    if (how === 'pop' && !this.reduced) {
      // Pinned pop-up through her bush: up in 190 ms, a little overshoot, settled.
      this.play(this.friendBody, [{ transform: 'translateY(105%)' }, { transform: 'translateY(-3%)', offset: 0.6 }, { transform: 'translateY(1%)', offset: 0.8 }, { transform: 'translateY(0)' }], { duration: 320, easing: 'cubic-bezier(0.25, 0.8, 0.4, 1)' });
    }
  }

  private setPose(p: Pose): void {
    if (p === 'content' || p === 'idle') {
      for (const t of this.poseTimers) window.clearTimeout(t);
      this.poseTimers = [];
    }
    this.friend.dataset['pose'] = p;
  }

  /** Cheer: her two cheer frames in turn (`n` swaps, `ms` each), then back to her resting face. */
  private cheer(n: number, ms: number): void {
    if (this.friendState !== 'up') return;
    for (const t of this.poseTimers) window.clearTimeout(t);
    this.poseTimers = [];
    if (this.reduced) {
      this.friend.dataset['pose'] = 'cheer';
      this.poseTimers.push(window.setTimeout(() => this.setPose(this.base), 900));
      return;
    }
    for (let i = 0; i < n; i++) this.poseTimers.push(window.setTimeout(() => (this.friend.dataset['pose'] = i % 2 ? 'cheer2' : 'cheer'), i * ms));
    this.poseTimers.push(window.setTimeout(() => (this.friend.dataset['pose'] = 'cheer'), n * ms));
    this.poseTimers.push(window.setTimeout(() => this.setPose(this.base), n * ms + 260));
  }

  /** A tapped treasure: the friend's small cheer. */
  friendCheer(ms: number): void {
    if (this.friendState !== 'up' || (this.j && !this.j.done)) return;
    for (const t of this.poseTimers) window.clearTimeout(t);
    this.poseTimers = [];
    this.friend.dataset['pose'] = 'cheer';
    this.poseTimers.push(window.setTimeout(() => this.setPose(this.base), ms));
  }

  private hop(): void {
    if (this.reduced) return;
    this.play(this.friendBody, [{ transform: 'translateY(0) scale(1, 1)' }, { transform: 'translateY(0) scale(1.04, 0.95)', offset: 0.15 }, { transform: 'translateY(-7%) scale(0.98, 1.03)', offset: 0.45 }, { transform: 'translateY(0) scale(1.03, 0.97)', offset: 0.75 }, { transform: 'translateY(0) scale(1, 1)' }], { duration: 420, easing: 'ease-out' });
  }

  private tapFriend(): void {
    if (this.friendState !== 'up') return;
    this.d.ctrl.sfx('friend-tap', 0.7);
    this.hop();
    this.friendCheer(500);
  }

  /** She blinks every 2.6–5.5 s (sometimes twice), only from her plain resting face. */
  private scheduleBlink(): void {
    window.clearTimeout(this.blinkTimer);
    this.blinkTimer = window.setTimeout(() => {
      if (this.friendState !== 'up' || this.friend.hidden) return;
      const blink = (then?: () => void): void => {
        if (this.friend.dataset['pose'] !== 'idle') return then?.();
        this.friend.dataset['pose'] = 'blink';
        window.setTimeout(() => {
          if (this.friend.dataset['pose'] === 'blink') this.friend.dataset['pose'] = 'idle';
          then?.();
        }, 130);
      };
      blink(() => {
        if (Math.random() < 0.15) window.setTimeout(() => blink(), 140);
      });
      this.scheduleBlink();
    }, rand(2600, 5500));
  }

  private stopFriend(): void {
    window.clearTimeout(this.blinkTimer);
    for (const t of this.poseTimers) window.clearTimeout(t);
    this.poseTimers = [];
    this.friendBody.getAnimations().forEach((a) => a.cancel());
    this.friend.dataset['pose'] = 'idle';
    this.friendState = 'none';
  }
}

function rectCentre(el: Element): Pt {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function distTo(el: Element, p: Pt): number {
  const c = rectCentre(el);
  return Math.hypot(c.x - p.x, c.y - p.y);
}

function flipCss(x: number, y: number, s: number, rot: number): string {
  return `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${rot.toFixed(2)}deg) scale(${s.toFixed(4)})`;
}

/** A point on the flight's arc (offset from the nest's centre), t in 0..1 before easing. */
function arcPoint(start: { x: number; y: number }, height: number, t: number): Pt {
  const e = sineInOut(t);
  const dist = Math.hypot(start.x, start.y);
  // Quadratic curve from the start offset to (0, 0), its control point lifted so the arc peaks at `height` × distance.
  const cx = start.x / 2;
  const cy = start.y / 2 - 2 * height * dist;
  const u = 1 - e;
  return { x: u * u * start.x + 2 * u * e * cx, y: u * u * start.y + 2 * u * e * cy };
}

/** Keyframes of the flight: one arc, scale hero → nest on the same curve, a tilt along it (≤ 20°). */
function arcFrames(start: { x: number; y: number; s: number }, height: number): Keyframe[] {
  const out: Keyframe[] = [];
  const n = 32;
  const dir = Math.sign(-start.x) || 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = arcPoint(start, height, t);
    const e = sineInOut(t);
    const s = start.s + (1 - start.s) * e;
    const rot = 20 * dir * Math.sin(Math.PI * t) * Math.min(1, Math.abs(start.x) / (Math.hypot(start.x, start.y) || 1) + 0.3);
    out.push({ transform: flipCss(p.x, p.y, s, Math.max(-20, Math.min(20, rot))), offset: t });
  }
  return out;
}

/** Squash on landing, then a damped spring back to rest (scale about the bottom of the treasure). */
function springFrames(amount: number, zeta: number, hz: number, ms: number): Keyframe[] {
  const w = 2 * Math.PI * hz;
  const wd = w * Math.sqrt(1 - zeta * zeta);
  const out: Keyframe[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * (ms / 1000);
    const v = i === n ? 0 : amount * Math.exp(-zeta * w * t) * Math.cos(wd * t);
    out.push({ transform: `translateY(${(v * 50).toFixed(2)}%) scale(${(1 + v).toFixed(4)}, ${(1 - v).toFixed(4)})`, offset: i / n });
  }
  return out;
}
