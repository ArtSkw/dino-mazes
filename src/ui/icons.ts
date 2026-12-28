/**
 * Two tiers of icons.
 *
 * Navigation glyphs (home, settings, back, next, close, play) are the game's
 * own set, direction A of the icon round (owner, 7 December 2026,
 * TRAILER_POLISH.md decision 14): solid, chunky, rounded shapes like stamped wood, a soft
 * top-left highlight, one cream cut-out, and a separate part that moves
 * (the door, the cog, the arrow). They sit beside the painted chest, the one
 * fully painted button. Drawn on a 24 px grid; `currentColor` is the ink.
 *
 * Everything else (the parents' settings) stays Phosphor Icons (MIT), "bold".
 *
 * Bold matches the bold (700) Baloo 2 labels they sit beside (≈2.25 px
 * stroke on a 24 px grid), and Phosphor's rounded terminals suit the soft,
 * cartoon UI. Icons are inlined as SVG strings (Vite `?raw`), so only the
 * glyphs listed here are bundled and every icon inherits `currentColor`.
 * Never mix in another icon family on the same surface.
 */
import arrowCounterClockwise from '@phosphor-icons/core/assets/bold/arrow-counter-clockwise-bold.svg?raw';
import pawPrint from '@phosphor-icons/core/assets/bold/paw-print-bold.svg?raw';
import musicNotes from '@phosphor-icons/core/assets/bold/music-notes-bold.svg?raw';
import userSound from '@phosphor-icons/core/assets/bold/user-sound-bold.svg?raw';
import sparkle from '@phosphor-icons/core/assets/bold/sparkle-bold.svg?raw';
import speakerHigh from '@phosphor-icons/core/assets/bold/speaker-high-bold.svg?raw';
import speakerSlash from '@phosphor-icons/core/assets/bold/speaker-slash-bold.svg?raw';
import translate from '@phosphor-icons/core/assets/bold/translate-bold.svg?raw';
import warning from '@phosphor-icons/core/assets/bold/warning-bold.svg?raw';
import treasureChest from '@phosphor-icons/core/assets/bold/treasure-chest-bold.svg?raw';

/** Decorative by default: the button that holds an icon carries the accessible name. */
const decorative = (svg: string): string => svg.replace('<svg ', '<svg aria-hidden="true" focusable="false" ');

const glyph = (cls: string, body: string): string =>
  `<svg class="glyph ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
const HL = 'class="hl" fill="none" stroke-linecap="round"';

/** A house; its cream door swings open on its left hinge (hover, press). */
const homeGlyph = glyph(
  'g-home',
  '<path d="M12 3.4 21 11.1h-2.3v7.6a2.2 2.2 0 0 1-2.2 2.2h-9a2.2 2.2 0 0 1-2.2-2.2v-7.6H3z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    `<path ${HL} d="M5 10.3 12 4.6"/>` +
    '<rect class="doorway" x="9.7" y="13.4" width="4.6" height="7.5" rx="1.7"/>' +
    '<g class="door"><rect x="9.7" y="13.4" width="4.6" height="7.5" rx="1.7"/><circle class="knob" cx="13" cy="17.4" r=".65"/></g>',
);

/** A cog of eight fat teeth around a cream hole; the whole cog turns. */
const cogTeeth = Array.from({ length: 8 }, (_, i) => `<rect x="10.05" y="2.2" width="3.9" height="5" rx="1.4" transform="rotate(${i * 45} 12 12)"/>`).join('');
const gearGlyph = glyph(
  'g-gear',
  `<g class="cog"><g fill="currentColor">${cogTeeth}<circle cx="12" cy="12" r="6.9"/></g>` +
    '<circle class="cut" cx="12" cy="12" r="2.8"/></g>' +
    // The light stays put at the top left while the cog turns.
    `<path ${HL} d="M7.4 9.6a5.3 5.3 0 0 1 3.4-3"/>`,
);

/** Thick arrows for the wooden buttons, in their label's ink with its light emboss below. */
const inlay = (cls: string, d: string): string =>
  glyph(cls, `<g class="arrow" fill="none" stroke-linecap="round" stroke-linejoin="round"><path class="inlay-edge" d="${d}" stroke-width="3.6"/><path class="inlay" d="${d}" stroke-width="3.4"/></g>`);

export const ICONS = {
  /** Curved return arrow for "Wróć / Start over" (PRD §6): it winds back when pressed. */
  restart: inlay('g-back', 'M18.6 19.4v-5.2a5.4 5.4 0 0 0-5.4-5.4H5.6M9.4 4.8 5.4 8.8l4 4'),
  soundOn: decorative(speakerHigh),
  soundOff: decorative(speakerSlash),
  music: decorative(musicNotes),
  voices: decorative(userSound),
  gear: gearGlyph,
  close: glyph('g-close', '<path class="x" d="M6.8 6.8 17.2 17.2M17.2 6.8 6.8 17.2" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/>'),
  next: inlay('g-next', 'M4.8 12h13.4M13.4 6.8l5.2 5.2-5.2 5.2'),
  home: homeGlyph,
  /** Treasure chest for "Moje skarby" (a basket read as a shopping cart). */
  chest: decorative(treasureChest),
  play: glyph('g-play', '<path class="tri" d="M7.2 5.6 17 12l-9.8 6.4z" fill="currentColor" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>'),
  language: decorative(translate),
  motion: decorative(sparkle),
  warning: decorative(warning),
  /** "Zacznij grę od nowa" (whole game, not the maze path). */
  newGame: decorative(arrowCounterClockwise),
  /** The parents' trial switch: the friend runs the solved path. */
  pawPrint: decorative(pawPrint),
} as const;

export type IconName = keyof typeof ICONS;
