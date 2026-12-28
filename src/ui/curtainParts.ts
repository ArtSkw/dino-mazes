/**
 * The leaves of the leaf curtain on the page (ui.ts leads them; where they stand: platform/leafCurtain.ts,
 * docs/TRAILER_POLISH.md decision 25), the hibiscus on the banana leaf with the hummingbird at it, and the
 * place seen softly between the leaves on an upright screen.
 */
import type { LeafPose } from '../game/openingHill';
import { ASSETS, CURTAIN_LEAVES, assetUrl, type CurtainLeaf } from '../game/assets';
import { guestAt, late, leafBox, leafGone, leafPlace, type LeafPlace } from '../platform/leafCurtain';
import { h } from './dom';
import { hibiscus, sunbird } from './sunbird';

const px = (v: number): string => `${v.toFixed(2)}px`;

/** The nine leaves, back to front, and on top of the banana leaf its guests: the same box, the same moves. */
export class CurtainLeaves {
  readonly guest = new CurtainGuest();
  readonly els: HTMLElement[];
  private readonly leaves: Array<{ name: CurtainLeaf; el: HTMLElement }>;
  private dressed = '';
  /** Led by the opening: how far each was swaying, and followed the mouse, as it took over. */
  private held: Array<{ x: number; y: number; r: number; at: readonly [number, number, number] }> | null = null;

  /** `wanted`: an opening shows them. Without one (test hooks) they are fetched later (`fetch`). */
  constructor(wanted: boolean) {
    const imgs = CURTAIN_LEAVES.map((name) => ({ name, el: h('img', { class: `curtain-leaf leaf-${name}`, ...(wanted ? { src: assetUrl(ASSETS.curtain[name].image), fetchpriority: 'high' } : {}), alt: '', draggable: 'false' }) }));
    this.els = [...imgs.map((l) => l.el), this.guest.el];
    this.leaves = [...imgs, { name: 'banana', el: this.guest.el }];
    for (const { name, el } of this.leaves) el.style.setProperty('--late', String(late(name)));
  }

  /** Fetched and unpacked. */
  fetch(): Promise<void> {
    const imgs = this.leaves.filter((l) => l.el instanceof HTMLImageElement) as Array<{ name: CurtainLeaf; el: HTMLImageElement }>;
    for (const { name, el } of imgs) if (!el.src) el.src = assetUrl(ASSETS.curtain[name].image);
    return Promise.all([...imgs.map((l) => l.el), this.guest.flower].map((img) => img.decode().catch(() => undefined))).then(() => undefined);
  }

  /** Everybody to their places for this screen: across it, or a little apart while the game waits. */
  dress(state: 'shut' | 'waiting', vw: number, vh: number): void {
    const key = `${state} ${vw} ${vh}`;
    if (key === this.dressed) return;
    this.dressed = key;
    for (const { name, el } of this.leaves) {
      const at = leafPlace(name, state, vw, vh);
      const gone = leafGone(name, at, vw, vh);
      const box = leafBox(name, at.w);
      Object.assign(el.style, { width: px(box.width), height: px(box.height), transformOrigin: `${px(box.x)} ${px(box.y)}` });
      const put = (a: string, p: LeafPlace): void => {
        el.style.setProperty(`--${a}x`, px(p.x - box.x));
        el.style.setProperty(`--${a}y`, px(p.y - box.y));
        el.style.setProperty(`--${a}r`, `${p.r.toFixed(2)}deg`);
      };
      put('in-', at);
      put('out-', gone);
    }
    this.guest.sit(state, vw, vh);
  }

  /** Apply mouse parallax directly on the leaf elements (avoids invalidating inherited variables on motes/spinner). */
  setParallax(px: string, py: string): void {
    for (const { el } of this.leaves) {
      el.style.setProperty('--px', px);
      el.style.setProperty('--py', py);
    }
  }

  /** The opening takes them over where they are, and there they stand until it leads them. */
  hold(): void {
    this.held = this.leaves.map(({ el }) => {
      const cs = getComputedStyle(el);
      const m = new DOMMatrixReadOnly(cs.transform);
      const [x = 0, y = 0] = cs.translate.split(' ').map((v) => parseFloat(v) || 0);
      const at = (v: string): number => parseFloat(el.style.getPropertyValue(v)) || 0;
      return { x: x - at('--in-x'), y: y - at('--in-y'), r: (Math.atan2(m.b, m.a) * 180) / Math.PI, at: [x, y, at('--in-r')] as const };
    });
    this.leaves.forEach(({ el }, i) => {
      const { r, at } = this.held![i]!;
      el.style.translate = `${px(at[0])} ${px(at[1])}`;
      el.style.rotate = `${(at[2] + r).toFixed(3)}deg`;
    });
  }

  /** `poses`: one per leaf; `held` (1..0): how much of what they were doing before the tap is still in them. null: let go. */
  lead(poses: readonly LeafPose[] | null, held: number, vw: number, vh: number): void {
    if (!poses) {
      this.held = null;
      for (const { el } of this.leaves) el.style.translate = el.style.rotate = '';
      return;
    }
    if (!this.held) this.hold();
    this.dress('waiting', vw, vh);
    this.leaves.forEach(({ name, el }, i) => {
      const p = poses[CURTAIN_LEAVES.indexOf(name)] as LeafPose;
      const box = leafBox(name, leafPlace(name, 'waiting', vw, vh).w);
      const was = this.held![i]!;
      el.style.translate = `${px(p.x - box.x + was.x * held)} ${px(p.y - box.y + was.y * held)}`;
      el.style.rotate = `${(p.r + was.r * held).toFixed(3)}deg`;
    });
  }
}

class CurtainGuest {
  readonly el: HTMLElement;
  readonly flower = hibiscus('guest-flower') as HTMLImageElement;
  private readonly bird: HTMLElement;

  constructor() {
    this.bird = h('div', { class: 'guest-bird' }, h('div', { class: 'sipping' }, h('div', { class: 'hover' }, h('div', { class: 'tilt' }, sunbird()))));
    this.el = h('div', { class: 'curtain-leaf guest' }, this.flower, this.bird);
  }

  sit(state: 'shut' | 'waiting', vw: number, vh: number): void {
    for (const [who, el] of [['flower', this.flower], ['bird', this.bird]] as const) {
      const at = guestAt(who, state, vw, vh);
      Object.assign(el.style, { left: px(at.x), top: px(at.y), width: px(at.w) });
      el.style.setProperty('--turn', `${at.r.toFixed(2)}deg`);
    }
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
    this.flower.animate([{ transform: 'none' }, { transform: 'rotate(6deg)', offset: 0.25, easing: 'ease-in-out' }, { transform: 'rotate(-2deg)', offset: 0.6, easing: 'ease-in-out' }, { transform: 'none' }], { duration: 620, easing: 'ease-out' });
  }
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
