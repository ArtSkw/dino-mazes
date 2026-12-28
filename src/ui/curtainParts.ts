/**
 * What the leaf curtains (ui.ts) got for the first screen (docs/TRAILER_POLISH.md decisions 24 and 25): the
 * hibiscus on the upper left leaf with the hummingbird at it, the place seen softly between the
 * leaves on an upright screen, and more leaves in the middle for the passages, where nothing may
 * show through.
 */
import { ASSETS } from '../game/assets';
import { h } from './dom';
import { hibiscus, sunbird } from './sunbird';

export class CurtainGuest {
  /** Rides on the left front leaf: the same box, the same moves. */
  readonly el: HTMLElement;
  private readonly bird: HTMLElement;

  constructor(leafBox: string) {
    this.bird = h('div', { class: 'guest-bird' }, h('div', { class: 'sipping' }, h('div', { class: 'hover' }, h('div', { class: 'tilt' }, sunbird()))));
    this.el = h('div', { class: 'layer layer-front-top guest', style: leafBox }, hibiscus('guest-flower'), this.bird);
  }

  /** The first touch: it dips with the leaf, lets go of it and is up and away over the top of the screen. */
  liftOff(): void {
    const { bird } = this;
    const r = bird.getBoundingClientRect();
    const s = r.width / 110;
    // From here on it flies by itself: the leaf goes its own way.
    this.el.closest('.curtains')?.append(bird);
    Object.assign(bird.style, { left: `${r.x + r.width / 2}px`, top: `${r.y + r.height / 2}px`, width: `${r.width}px` });
    const at = (x: number, y: number, turn: number, offset: number, easing: string): Keyframe => ({ transform: `translate(${(x * s).toFixed(1)}px, ${(y * s).toFixed(1)}px) rotate(${turn}deg)`, offset, easing });
    const over = -(r.bottom + 24) / s;
    bird
      .animate([at(0, 0, 0, 0, 'ease-out'), at(-9, 13, -4, 0.18, 'ease-in-out'), at(20, -20, 12, 0.42, 'cubic-bezier(0.5, 0, 0.9, 0.6)'), at(120 - over * 0.25, over, 30, 1, 'linear')], { duration: 560, fill: 'forwards' })
      .finished.then(() => bird.remove(), () => undefined);
    this.el.querySelector('.guest-flower')?.animate([{ rotate: '-9deg' }, { rotate: '-3deg', offset: 0.25, easing: 'ease-in-out' }, { rotate: '-11deg', offset: 0.6, easing: 'ease-in-out' }, { rotate: '-9deg' }], { duration: 620, easing: 'ease-out' });
  }
}

/** Behind both sides: the far leaves again, where the two sides do not meet. */
export function middleLeaves(): HTMLElement[] {
  return (['left', 'right'] as const).map((side) => h('div', { class: `fill ${side}` }, ...['back', 'mid'].map((name) => h('img', { class: `fill-${name}`, 'data-src': ASSETS.entry[side].find((l) => l.name === name)?.image ?? '', alt: '', draggable: 'false' }))));
}

/** The place behind the leaves, out of focus: drawn small and grown again, so it costs next to nothing. */
export function softView(picture: HTMLImageElement): HTMLCanvasElement | null {
  let last: HTMLImageElement | HTMLCanvasElement = picture;
  const k = 150 / picture.naturalHeight;
  for (const step of [2, 1, 2, 4]) {
    const c = h('canvas', { class: 'curtain-view' });
    c.width = Math.round(picture.naturalWidth * k * step);
    c.height = Math.round(picture.naturalHeight * k * step);
    const g = c.getContext('2d');
    if (!g) return null;
    g.imageSmoothingQuality = 'high';
    g.drawImage(last, 0, 0, c.width, c.height);
    last = c;
  }
  return last as HTMLCanvasElement;
}
