/**
 * What dresses the title sign on the first screen (docs/TRAILER_POLISH.md decision 24): the leaves
 * over the knots where its vines meet the branch, the hibiscus on its corner and the hummingbird
 * that comes for it. None of it takes a touch.
 */
import { ASSETS, assetUrl } from '../game/assets';
import { h } from './dom';
import { hibiscus, sunbird } from './sunbird';

/** The sprig over each knot: how far it is turned (degrees), and beside the vine (share of the sign's width). */
const KNOTS = [[188, -0.008], [152, 0]] as const;

export class SignDressing {
  private readonly knots: HTMLImageElement[];
  private readonly flower: HTMLElement;
  private readonly bird: HTMLElement;
  private readonly tilt: HTMLElement;
  /** How the bird stands at the flower (degrees). */
  private turn = 43;

  constructor(
    private readonly sign: HTMLElement,
    card: HTMLElement,
    private readonly still: () => boolean,
  ) {
    const sprig = ASSETS.entry.leaves[5] as { image: string };
    this.knots = KNOTS.map(([turn]) => h('img', { class: 'knot', src: assetUrl(sprig.image), alt: '', draggable: 'false', style: `rotate:${turn}deg` }));
    this.flower = hibiscus('sign-flower');
    this.tilt = h('div', { class: 'tilt' }, sunbird(true));
    this.bird = h('div', { class: 'sign-bird' }, h('div', { class: 'hover' }, this.tilt));
    sign.append(this.flower);
    card.append(...this.knots, this.bird);
  }

  /** `at`: where each vine meets the branch, in the card; null: they come from above the screen. `buttons`: the corner's, which lie over the branch. */
  place(cardLeft: number, at: Array<{ x: number; y: number }> | null, buttons: DOMRect): void {
    const w = this.sign.offsetWidth;
    const phone = cardLeft < 60;
    const knot = w * (phone ? 0.131 : 0.105);
    this.knots.forEach((k, i) => {
      const p = at?.[i];
      k.hidden = !p || (cardLeft + p.x > buttons.x - knot / 2 && cardLeft + p.x < buttons.right);
      if (p) Object.assign(k.style, { width: `${knot}px`, left: `${p.x - knot / 2 + w * (KNOTS[i] as readonly [number, number])[1]}px`, top: `${p.y}px` });
    });
    // On the sign's corner, and all of it on the screen.
    const flower = w * 0.18;
    const x = Math.max(w * 0.055, 17 + flower / 2 - cardLeft);
    const y = w * 0.1366;
    Object.assign(this.flower.style, { width: `${flower}px`, left: `${x}px`, top: `${y}px` });
    // Beside the flower where the sign leaves room for it, over it where the sign takes the whole width.
    const [dx, dy, size, turn] = phone ? [-0.09, -0.846, 0.985, 55] : [-0.574, -0.556, 0.815, 43];
    this.turn = turn;
    Object.assign(this.bird.style, { width: `${flower * size}px`, left: `${x + dx * flower}px`, top: `${y + dy * flower}px` });
    this.tilt.style.rotate = `${turn}deg`;
  }

  /** The sign is on its way down: the leaves close over the knots as it comes to rest. */
  tie(ms: number): void {
    for (const k of this.knots) {
      k.classList.add('shown');
      if (ms > 0 && !this.still()) k.animate([{ scale: 0, opacity: 0 }, { opacity: 1, offset: 0.3 }, { scale: 1.12, offset: 0.7 }, { scale: 1 }], { duration: 340, delay: ms * 0.5, easing: 'ease-out', fill: 'backwards' });
    }
  }

  /** In from the edge of the screen to the flower. */
  arrive(ms: number): void {
    this.bird.classList.add('shown');
    if (ms <= 0 || this.still()) return;
    const r = this.bird.getBoundingClientRect();
    const far = r.right + 20;
    const up = Math.min(far * 0.35, 120) + 24;
    const path = Array.from({ length: 21 }, (_, i) => {
      const u = i / 20;
      // Quick through the air, then it stands: hummingbirds stop on the spot, a touch too high, and settle.
      const go = 1 - (1 - Math.min(1, u / 0.82)) ** 2.4;
      const settle = u > 0.6 ? Math.sin(((u - 0.6) / 0.4) * Math.PI) * -7 : 0;
      return { transform: `translate(${((go - 1) * far).toFixed(1)}px, ${((go - 1) * up + settle).toFixed(1)}px)` };
    });
    this.bird.animate(path, { duration: ms });
    this.tilt.animate([{ rotate: '12deg' }, { rotate: '16deg', offset: 0.55 }, { rotate: `${this.turn + 7}deg`, offset: 0.84 }, { rotate: `${this.turn}deg` }], { duration: ms, easing: 'ease-in-out' });
  }

  /** It drinks: the beak goes in twice, and the flower gives a little. */
  sip(): void {
    if (this.still() || !this.bird.offsetParent) return;
    const far = this.bird.offsetWidth * 0.13;
    const [x, y] = [Math.cos((this.turn * Math.PI) / 180) * far, Math.sin((this.turn * Math.PI) / 180) * far];
    const at = (k: number, offset: number): Keyframe => ({ transform: `translate(${(x * k).toFixed(1)}px, ${(y * k).toFixed(1)}px)`, offset, easing: 'ease-in-out' });
    this.bird.animate([at(0, 0), at(1, 0.2), at(0.45, 0.38), at(1, 0.54), at(1, 0.7), at(0, 1)], { duration: 1700 });
    this.flower.animate([{ rotate: '4deg' }, { rotate: '6.5deg', offset: 0.24 }, { rotate: '5deg', offset: 0.4 }, { rotate: '6.5deg', offset: 0.6 }, { rotate: '4deg' }], { duration: 1900, easing: 'ease-in-out' });
  }

  /** The opening is over, or cut short: everything is where it belongs. */
  finish(): void {
    for (const el of [this.bird, this.tilt, ...this.knots]) {
      el.classList.add('shown');
      for (const a of el.getAnimations()) if (!(a instanceof CSSAnimation)) a.finish();
    }
  }
}
