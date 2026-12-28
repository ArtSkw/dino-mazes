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
import { passageOf, SINK_SETTLE, temperOf } from '../game/actorTiming';
import { ASSETS, assetUrl, faceRect, friendFrame, type ItemAsset } from '../game/assets';
import { REACTIONS } from '../game/reactions';
import { plantClearOfFace, type FriendFrame, type Rect } from '../platform/layout';
import { h, place } from './dom';
import { FigureView, type FriendFigure } from './figureView';

export type ArtRef = ItemAsset;
/** Trailer art (painted nests, HD backdrop): optional, loaded lazily after first play. */
export const TRAILER_ART = ASSETS;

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

const sineInOut = (t: number): number => -(Math.cos(Math.PI * t) - 1) / 2;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
/** A calm settle without overshoot for things that land in place. */
const SETTLE = 'cubic-bezier(0.22, 1, 0.36, 1)';

export class CollectionLife {
  /** "Nowy skarb: kokos!" for the visit the reward journey opens; null: "Moje skarby". */
  journeyTitle: string | null = null;
  /** True while the circle folds back into the chest (the overlay stays drawn). */
  closing = false;

  private d: Deps;
  private rim: HTMLElement;
  private irisDone: (() => void) | null = null;
  private j: Journey | null = null;
  private timers: number[] = [];
  private anims: Animation[] = [];
  private shown = false;
  private swallowClick = false;
  private swallowTimer = 0;
  private stirTimer = 0;

  // Friend
  private frames: FriendFrames | null = null;
  /** The same friend as in the maze, alive (figureView.ts), instead of painted frames. */
  private figure: FriendFigure | null = null;
  private view = new FigureView(h('canvas', { class: 'cfriend-live' }), () => this.shown && !this.friend.hidden && this.figure && this.bringToLife(this.figure));
  /** Her place on the open board (CSS px). */
  private place = { w: 0, h: 0 };
  private live = false;
  private answeredAt = -Infinity;
  private lookTimer = 0;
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
    this.friendBody = h('div', { class: 'cfriend-body' }, h('div', { class: 'cfriend-breath' }, ...POSES.map((p) => this.friendImgs[p])), this.view.canvas);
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
    if (this.reduced) {
      this.fade(true);
      this.enterFriend('static', 'idle');
      this.startAmbient(0);
      return;
    }
    // The chest's lid opens, then the collection grows out of it gently.
    this.d.chest.classList.add('lid-open');
    this.iris('open', p, 620, false);
    this.later(620, () => this.d.chest.classList.remove('lid-open'));
    this.settle(this.d.slots.map((s) => s.btn), 420);
    this.friendState = 'waiting';
    this.friend.classList.add('waiting');
    this.later(880, () => {
      // Opening the collection is not a celebration: she just looks in, smiling.
      this.enterFriend('pop', 'content');
    });
    this.startAmbient(1800);
  }

  /** Act 2 of a new treasure, out of the stage chest at `from`. Call after the overlay is shown. */
  journey(id: TreasureId, from: { x: number; y: number; size: number }): void {
    this.reset();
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
      this.enterFriend('static', 'content');
      ctrl.sfx('badge');
      this.later(600, () => this.complete());
      return;
    }
    ctrl.sfx('ui-leaf', 0.7);
    this.iris('open', from, 680, true);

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
    this.settle(order, 240);
    this.friendState = 'waiting';
    this.friend.classList.add('waiting');

    // 580: it lifts 24 px; the friend rises, smiling (her cheer was at the solve).
    const lifted = { ...start, y: start.y - 24 };
    this.later(580, () => {
      this.play(art, [{ transform: start.css }, { transform: lifted.css }], { duration: 360, easing: 'cubic-bezier(0.22, 0.8, 0.28, 1)', fill: 'forwards' });
      this.enterFriend('pop', 'content', () => rectCentre(art));
    });
    // 800: its nest answers before it leaves; the friend looks at the treasure all the way.
    this.later(800, () => {
      if (nest) {
        this.play(nest, [{ rotate: '0deg', filter: 'brightness(1)' }, { rotate: '-3.5deg', filter: 'brightness(1.1)', offset: 0.3 }, { rotate: '3.5deg', filter: 'brightness(1.1)', offset: 0.65 }, { rotate: '0deg', filter: 'brightness(1.05)' }], { duration: 280, easing: 'ease-in-out', fill: 'forwards' });
      }
      this.setPose('content');
    });
    // 1000: one smooth arc into the nest.
    this.later(1000, () => {
      ctrl.sfx('reward-fly', 0.7);
      const flight = arcFrames(lifted, 0.18);
      this.play(art, flight, { duration: 780, easing: 'linear', fill: 'forwards' });
      const home = rectCentre(slot.art);
      for (const t of [0.25, 0.5, 0.75]) {
        this.later(780 * t, () => {
          const p = arcPoint(lifted, 0.18, t);
          this.sparkles({ x: home.x + p.x, y: home.y + p.y }, 1, 10, 3);
        });
      }
    });
    // 1780: it lands as the slot's own image; the nest turns gold.
    this.later(1780, () => this.land());
    // 2420: the way on.
    this.later(2420, () => this.complete());
  }

  private land(): void {
    const j = this.j;
    if (!j || j.landed || !j.slot) return;
    const slot = j.slot;
    j.landed = true;
    for (const a of slot.art.getAnimations()) a.cancel();
    slot.art.style.transform = '';
    // Soft cushion on the nest, then a calm settle back to rest.
    this.play(slot.art, springFrames(0.08, 0.68, 2.2, 720), { duration: 720, easing: 'linear' });
    this.d.rerender();
    slot.name.style.opacity = '0';
    this.later(280, () => {
      const a = this.play(slot.name, [{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out', fill: 'forwards' });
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
    // The landing is the treasure's moment; she already cheered at the solve. She is glad, and turns to the child.
    if (this.live) {
      this.perform('home');
      this.later(430, () => this.view.watch(null));
    }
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
    this.view.watch(null);
    if (this.friendState !== 'up') this.enterFriend('static', 'content');
    else this.setPose('content');
    this.complete();
  }

  /** The circle folds back into the chest on its button, then `then` runs (e.g. the next quest). */
  close(to: Pt, then?: () => void): void {
    if (this.closing) return;
    // After a reward journey the friend on the maze has ducked under the collection; after
    // an ordinary open she still stands there, and this one stays put over her.
    const journey = !!this.j;
    this.finishJourney();
    this.closing = true;
    // Taps go straight through to what the folding circle uncovers.
    this.d.overlay.classList.add('closing');
    // Nothing inside the folding circle can hold focus or take keys meant for the maze.
    this.d.overlay.inert = true;
    this.stopAmbient();
    this.d.ctrl.closeOverlay();
    then?.();
    const done = (): void => {
      this.closing = false;
      this.d.overlay.classList.remove('closing');
      this.d.overlay.inert = false;
      this.d.overlay.style.clipPath = '';
      this.d.chest.classList.remove('lid-open');
      this.d.rerender();
    };
    if (this.reduced) {
      this.fade(false, done);
      return;
    }
    this.d.chest.classList.add('lid-open');
    // She sinks into her bush first (a settle squash, then down, ease-in), and the
    // folding circle reaches her corner only as she is gone (decision 11). It starts
    // at the chest, top right, so the lower-left corner is the first thing it uncovers.
    let irisAt = 0;
    const closeMs = 480;
    if (journey) {
      const corner = this.friend.getBoundingClientRect();
      const sink = this.sinkFriend();
      const far = Math.hypot(to.x - Math.max(0, corner.left), window.innerHeight - to.y);
      const reach = closeMs * Math.cbrt(Math.max(0, 1 - far / this.irisRadius(to)));
      irisAt = Math.max(0, sink * 0.9 - reach);
    }
    this.iris('close', to, closeMs, false, () => {
      done();
      // The lid settles shut on its treasures.
      this.d.chest.classList.remove('lid-shut');
      void this.d.chest.offsetWidth;
      this.d.chest.classList.add('lid-shut');
      window.setTimeout(() => this.d.chest.classList.remove('lid-shut'), 460);
    }, irisAt);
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
    this.view.hide();
  }

  private reset(): void {
    for (const t of this.timers) window.clearTimeout(t);
    this.timers = [];
    for (const a of this.anims) a.cancel();
    this.anims = [];
    this.finishIris();
    this.closing = false;
    this.d.overlay.classList.remove('closing');
    this.d.overlay.inert = false;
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

  private iris(mode: 'open' | 'close', at: Pt, ms: number, rim: boolean, onDone?: () => void, delay = 0): void {
    this.finishIris();
    const o = this.d.overlay;
    const R = this.irisRadius(at);
    const cx = at.x.toFixed(1);
    const cy = at.y.toFixed(1);
    const openClip = `circle(${R.toFixed(1)}px at ${cx}px ${cy}px)`;
    const shutClip = `circle(0px at ${cx}px ${cy}px)`;
    const easing = mode === 'open' ? 'cubic-bezier(0.22, 0.68, 0.32, 1)' : 'cubic-bezier(0.4, 0, 0.2, 1)';
    const opts: KeyframeAnimationOptions = { duration: ms, delay, easing, fill: 'both' };
    const clipAnim = o.animate([{ clipPath: mode === 'open' ? shutClip : openClip }, { clipPath: mode === 'open' ? openClip : shutClip }], opts);
    const anims: Animation[] = [clipAnim];
    this.rim.hidden = !rim;
    if (rim) {
      // Size once at full radius and animate composite-only scale instead of left/top/width/height per frame.
      place(this.rim, { x: at.x - R, y: at.y - R, w: 2 * R, h: 2 * R });
      anims.push(this.rim.animate([{ transform: mode === 'open' ? 'scale(0)' : 'scale(1)' }, { transform: mode === 'open' ? 'scale(1)' : 'scale(0)' }], opts));
    }
    let ended = false;
    const finish = (): void => {
      if (ended) return;
      ended = true;
      this.irisDone = null;
      for (const a of anims) a.cancel();
      this.rim.hidden = true;
      o.style.clipPath = mode === 'open' ? '' : shutClip;
      onDone?.();
    };
    this.irisDone = finish;
    clipAnim.onfinish = finish;
  }

  /** The circle's full radius around `at`: just past the farthest screen corner. */
  private irisRadius(at: Pt): number {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    return Math.max(Math.hypot(at.x, at.y), Math.hypot(vw - at.x, at.y), Math.hypot(at.x, vh - at.y), Math.hypot(vw - at.x, vh - at.y)) + 6;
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

  // ---------------------------------------------------------------------------
  // Nests

  /** Nests settle gently into place: scale 0.95 → 1, 48 ms apart. */
  private settle(els: HTMLElement[], delay: number): void {
    els.forEach((el, i) => {
      this.play(el, [{ scale: '0.95' }, { scale: '1' }], { duration: 480, delay: delay + i * 48, easing: SETTLE, fill: 'backwards' });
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

  setFriend(f: FriendFrames | FriendFigure | null): void {
    this.figure = f && 'rig' in f ? f : null;
    this.frames = f && !('rig' in f) ? f : null;
    this.live = false;
    for (const p of POSES) {
      if (this.frames) this.friendImgs[p].src = this.frames[p];
      else this.friendImgs[p].removeAttribute('src');
    }
  }

  private get friendId(): CharacterId | null {
    return this.figure?.id ?? this.frames?.id ?? null;
  }

  friendFrame(): FriendFrame | null {
    return this.friendId && friendFrame(this.friendId);
  }

  /** The living picture in her place. A browser that gives it no canvas gets her plate, standing still. */
  private bringToLife(figure: FriendFigure): void {
    const was = this.live;
    this.live = this.view.show(figure, this.place.w, this.place.h, this.reduced);
    if (!this.live && !this.friendImgs.idle.src) {
      const plate = figure.plate();
      for (const p of POSES) this.friendImgs[p].src = plate;
    }
    this.friend.toggleAttribute('data-live', this.live);
    // (Her canvas came back while she stands there.)
    if (this.live && !was && this.friendState === 'up') this.scheduleLook();
  }

  /** The friend's frame rect (lower left, base below the edge) and her bush; null: no friend. */
  placeFriend(frame: Rect | null): void {
    this.shown = true;
    const id = this.friendId;
    const on = !!frame && !!id;
    this.friend.hidden = !on;
    this.fern.hidden = !on;
    this.leaf.hidden = !on;
    if (!frame || !id) return;
    const cut = ASSETS.characters[id].cutFade ?? 0;
    const at = { ...frame, y: frame.y + Math.ceil(frame.h * cut) + 2 };
    place(this.friend, at);
    this.place = at;
    if (this.figure) this.bringToLife(this.figure);
    else this.friend.removeAttribute('data-live');
    const face = faceRect(id, at);
    // Her bush, as on the maze: the fern at the screen's edge, the monstera leaf in front of her base.
    const vh = window.innerHeight;
    const fw = Math.max(70, frame.w * 0.5);
    const fh = fw * ((ASSETS.foliage['fern']?.height ?? 384) / (ASSETS.foliage['fern']?.width ?? 362));
    place(this.fern, clear({ x: fw * 0.32 - fw / 2, y: vh + fw * 0.12 - fh, w: fw, h: fh }, face, frame.w * 0.12));
    const lw = frame.w * 0.42;
    const lh = lw * ((ASSETS.foliage['monstera']?.height ?? 360) / (ASSETS.foliage['monstera']?.width ?? 384));
    place(this.leaf, clear({ x: frame.x + frame.w / 2 + frame.w * 0.42 - lw / 2, y: vh + frame.w * 0.14 - lh, w: lw, h: lh }, face, frame.w * 0.12));
    for (const img of [this.fern, this.leaf]) {
      if (img.dataset['src']) {
        img.src = img.dataset['src'];
        img.removeAttribute('data-src');
      }
    }
    if (this.friendState === 'none') this.enterFriend('static', this.base);
  }

  /** `watching`: the treasure on its way home. */
  private enterFriend(how: 'pop' | 'static', pose: Pose, watching: (() => Pt) | null = null): void {
    this.friendState = 'up';
    this.friend.classList.remove('waiting');
    this.setPose(this.figure ? 'idle' : pose);
    if (this.live) {
      this.view.watch(watching);
      if (how === 'pop' && !watching) this.perform('enter');
      this.scheduleLook();
    } else this.scheduleBlink();
    if (how === 'pop' && !this.reduced) {
      // She rises through her bush (decision 11): a long ease-out, then one 1.5 %
      // stretch settling at the top; Giganto slower and without the stretch.
      const giant = !!this.friendId && !!temperOf(this.friendId).greet;
      const rise = 'cubic-bezier(0.22, 0.78, 0.3, 1)';
      const frames: Keyframe[] = giant
        ? [{ transform: 'translateY(105%)', easing: rise }, { transform: 'none' }]
        : [{ transform: 'translateY(105%)', easing: rise }, { transform: 'scaleY(1.012)', offset: 0.72, easing: 'ease-in-out' }, { transform: 'none' }];
      this.play(this.friendBody, frames, { duration: giant ? 880 : 680 });
    }
  }

  /** She sinks into her bush (closing): returns how long it takes, 0 when she is not up. */
  private sinkFriend(): number {
    if (this.friendState !== 'up' || this.friend.hidden || !this.friendId || this.reduced) return 0;
    window.clearTimeout(this.blinkTimer);
    window.clearTimeout(this.lookTimer);
    const ms = SINK_SETTLE.ms + passageOf(this.friendId).sinkMs;
    const d = SINK_SETTLE.depth;
    this.friendBody.getAnimations().forEach((a) => a.cancel());
    this.play(
      this.friendBody,
      [
        { transform: 'none', easing: 'cubic-bezier(0.39, 0.575, 0.565, 1)' },
        { transform: `scale(${1 + d * 0.6}, ${1 - d})`, offset: SINK_SETTLE.ms / ms, easing: 'cubic-bezier(0.55, 0.085, 0.68, 0.53)' },
        { transform: 'translateY(105%)' },
      ],
      { duration: ms, fill: 'forwards' },
    );
    return ms;
  }

  private setPose(p: Pose): void {
    if (p === 'content' || p === 'idle') {
      for (const t of this.poseTimers) window.clearTimeout(t);
      this.poseTimers = [];
    }
    this.friend.dataset['pose'] = p;
  }

  private perform(what: 'enter' | 'home' | 'answer'): void {
    const own = this.figure && REACTIONS[this.figure.id];
    if (own) this.view.play(own.board[what]());
  }

  /** Now and then she looks over at one of the treasures that are home, and back. */
  private scheduleLook(): void {
    window.clearTimeout(this.lookTimer);
    this.lookTimer = window.setTimeout(() => {
      if (this.friendState !== 'up' || !this.live || this.reduced) return;
      const home = this.d.slots.filter((s) => s.btn.classList.contains('found'));
      const slot = home[Math.floor(Math.random() * home.length)];
      if (slot && !(this.j && !this.j.done)) {
        this.view.watch(() => rectCentre(slot.art), false);
        this.lookTimer = window.setTimeout(() => {
          this.view.watch(null);
          this.scheduleLook();
        }, rand(1100, 1800));
      } else this.scheduleLook();
    }, rand(5000, 9000));
  }

  /** A tapped friend in the collection answers the child, and no more: no cheer, no sound to repeat. */
  private tapFriend(): void {
    if (this.live) {
      const now = performance.now();
      if (this.friendState !== 'up' || now - this.answeredAt < 900 || (this.j && !this.j.landed)) return;
      this.answeredAt = now;
      if (this.reduced) return this.view.wink();
      this.view.watch(null);
      this.scheduleLook();
      this.perform('answer');
      return;
    }
    if (this.friendState !== 'up' || this.friend.dataset['pose'] === 'blink') return;
    for (const t of this.poseTimers) window.clearTimeout(t);
    this.poseTimers = [];
    this.setPose('blink');
    this.poseTimers.push(window.setTimeout(() => this.setPose(this.base), 160));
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
    window.clearTimeout(this.lookTimer);
    this.view.watch(null);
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

/** A plant of her bush, moved so it never covers her face (plantClearOfFace). */
function clear(r: Rect, face: Rect, maxShift: number): Rect {
  const { dx, dy } = plantClearOfFace({ x: r.x + r.w / 2, bottom: r.y + r.h, w: r.w, h: r.h }, face, maxShift);
  return { ...r, x: r.x + dx, y: r.y + dy };
}
