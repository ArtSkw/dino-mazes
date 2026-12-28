/**
 * The hummingbird, the first screen's guest: one picture, cut in two by its own shape so that the
 * wings beat (styles.css). It looks to the left; `right`: turned over.
 */
import { ASSETS, assetUrl } from '../game/assets';
import { h } from './dom';

export function sunbird(right = false): HTMLElement {
  const { sunbird: art } = ASSETS.welcome;
  const part = (name: string): HTMLElement => h('img', { class: name, src: assetUrl(art.image), alt: '', draggable: 'false' });
  return h('div', { class: `sunbird${right ? ' right' : ''}`, style: `aspect-ratio:${art.width}/${art.height}` }, part('body'), part('wings'));
}

/** Its flower. */
export const hibiscus = (name: string): HTMLElement => h('img', { class: name, src: assetUrl(ASSETS.welcome.hibiscus.image), alt: '', draggable: 'false' });
