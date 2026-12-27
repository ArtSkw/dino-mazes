/**
 * Accessible DOM overlay: welcome, quest intro, controls, collection, settings.
 * All labels are live text (Polish/English); hit targets ≥ 56 CSS px.
 * The UI renders controller state and sends commands; it owns no game state.
 */
import type { Controller, GameEvent, Reward } from '../app/controller';
import { ALL_TREASURE_IDS, CHARACTERS, GIGANTO_TREASURE_ORDER, TREASURES, TREASURE_AGAIN, TREASURE_ORDER, treasureHasArt } from '../data/content';
import type { StringKey } from '../data/i18n';
import type { CharacterId, Lang, TreasureId } from '../domain/types';
import { ASSETS, assetUrl, friendFrame } from '../game/assets';
import type { UiBridge } from '../game/scene';
import type { OpeningStep } from '../game/opening';
import type { LeafPose } from '../game/openingHill';
import { bannerRect, clusterSpec, collectionFrame, introCardRect, isPhone, orientationOf, toScreen, type Layout, type Rect } from '../platform/layout';
import { flash, h, place, show } from './dom';
import { CollectionLife, TRAILER_ART, type ArtRef, type FriendFrames } from './collectionLife';
import { ICONS, type IconName } from './icons';
import { VineSpinner } from './vineSpinner';

type Translatable = { el: HTMLElement; key: StringKey; attr?: 'aria-label' | 'title' | 'text' };

export class Ui implements UiBridge {
  private ctrl: Controller;
  private root: HTMLElement;
  private i18n: Translatable[] = [];
  private badgeHold = false;
  private bubbleTimer = 0;
  private bubbleHideTimer = 0;
  private bannerTimer = 0;
  private hintTimer = 0;
  private lastFocus: HTMLElement | null = null;
  private rotateDismissed = false;
  /** Screen rect of the companion's frame (from the renderer), or null when hidden. */
  private companionRect: Rect | null = null;
  private castBoxes: Rect[] = [];
  private castIds: CharacterId[] = [];
  private castBubble!: HTMLElement;
  private castBubbleText!: HTMLElement;
  private castBubbleTimer = 0;
  /** Vine-ring loaders: the loading screen and the closed-curtain loader. */
  private spinners = [new VineSpinner(80), new VineSpinner(80, 'curtain-spinner')];
  private shownScreen = '';
  private narrateTimer = 0;
  surface!: HTMLDivElement;

  // Elements
  private loading!: HTMLElement;
  private loadingText!: HTMLElement;
  private loadError!: HTMLElement;
  private welcome!: HTMLElement;
  private welcomeCard!: HTMLElement;
  private signEl!: HTMLElement;
  private vines: HTMLElement[] = [];
  private sproutImgs: HTMLImageElement[] = [];
  private curtains!: HTMLElement;
  private curtainsOpened = false;
  private curtainsReady: Promise<void> | null = null;
  private openingSkip!: HTMLButtonElement;
  private startBtn!: HTMLButtonElement;
  private starting = false;
  private openingTimers: number[] = [];
  private playBtn!: HTMLButtonElement;
  private playLabel!: HTMLElement;
  private castLayer!: HTMLElement;
  private intro!: HTMLElement;
  private introPrompt!: HTMLElement;
  private introTreasure!: HTMLImageElement;
  private introTreasureName!: HTMLElement;
  /** Where the quest card's treasure was when "Szukajmy!" was tapped (it flies on into the maze). */
  private questTreasureRect: DOMRect | null = null;
  private introLeaving = 0;
  private introRibbon!: HTMLElement;
  private goBtn!: HTMLButtonElement;
  private hud!: HTMLElement;
  private companionBtn!: HTMLButtonElement;
  private bubble!: HTMLElement;
  private bubbleText!: HTMLElement;
  private bubbleTail!: SVGSVGElement;
  private tailFill!: SVGPathElement;
  private tailEdge!: SVGPathElement;
  private cluster!: HTMLElement;
  private collectionBtn!: HTMLButtonElement;
  private badge!: HTMLElement;
  private settingsBtn!: HTMLButtonElement;
  private homeBtn!: HTMLButtonElement;
  private resetBtn!: HTMLButtonElement;
  private resetLabel!: HTMLElement;
  private hintBtn!: HTMLButtonElement;
  private nextBtn!: HTMLButtonElement;
  private skipLayer!: HTMLButtonElement;
  private banner!: HTMLElement;
  private collection!: HTMLElement;
  private collectionTitle!: HTMLElement;
  private collectionNext!: HTMLButtonElement;
  /** The collection's art waits a moment after the first maze starts (render). */
  private collectionArtTimer = 0;
  /** The board and its scene are fetched a few seconds into the welcome screen (render). */
  private sceneTimer = 0;
  /** The chest was tapped and the collection opens as soon as its board is ready. */
  private opening = false;
  /** The collection's motion: opening out of a chest, the reward journey, its friend and its quiet life. */
  private life!: CollectionLife;
  private slots: Array<{ id: TreasureId; btn: HTMLButtonElement; art: HTMLElement; img: HTMLImageElement; name: HTMLElement; count: HTMLElement; giganto: boolean }> = [];
  private classicSlots!: HTMLElement;
  private gigantoSlots: HTMLElement | null = null;
  private settings!: HTMLElement;
  private settingsLang!: HTMLButtonElement[];
  private settingsSound!: HTMLButtonElement[];
  private settingsMusic!: HTMLButtonElement[];
  private settingsVoices!: HTMLButtonElement[];
  private settingsMotion!: HTMLButtonElement[];
  private settingsFriendRuns!: HTMLButtonElement[];
  private easierRow!: HTMLElement;
  private restartRow!: HTMLElement;
  private confirm!: HTMLElement;
  private live!: HTMLElement;
  private rotateToast!: HTMLElement;
  private debug: HTMLElement | null = null;

  constructor(root: HTMLElement, ctrl: Controller) {
    this.root = root;
    this.ctrl = ctrl;
    this.build();
    ctrl.on((e) => this.onEvent(e));
    // A new world with nobody in it yet: a tap anywhere goes on.
    document.addEventListener('pointerdown', () => this.ctrl.skipArrival(), { capture: true });
    document.addEventListener('keydown', (e) => {
      this.ctrl.skipArrival();
      if (this.ctrl.state.awaitingTap) {
        this.pressStart();
        return;
      }
      if (this.ctrl.state.opening) {
        // The second tap of an excited child is still the first one.
        if (!this.starting) this.ctrl.skipOpening();
        return;
      }
      if (e.key === 'Escape') {
        // A chest tap still waiting for the board's art is called off.
        this.opening = false;
        if (!this.confirm.hidden) this.closeConfirm();
        else if (this.ctrl.state.overlay) this.closeOverlay();
      }
    });
    this.render();
  }

  // ---------------------------------------------------------------------------
  // Construction

  private tr(el: HTMLElement, key: StringKey, attr: Translatable['attr'] = 'text'): HTMLElement {
    this.i18n.push({ el, key, attr });
    return el;
  }

  private button(cls: string, onClick: () => void, ...children: Array<Node | string>): HTMLButtonElement {
    const b = h('button', { class: cls, type: 'button' }, ...children);
    // One gesture per tap (styles.css, navigation glyphs): restarted on a quick second tap.
    let tap = 0;
    b.addEventListener('click', () => {
      if (b.querySelector('.glyph')) {
        b.classList.remove('tapped');
        void b.offsetWidth;
        b.classList.add('tapped');
        window.clearTimeout(tap);
        tap = window.setTimeout(() => b.classList.remove('tapped'), 600);
      }
      this.ctrl.gesture();
      onClick();
    });
    return b;
  }

  /**
   * The painted chest on the collection button (art/CLAUDE_HANDOFF_MOTION.md):
   * base and lid closed, the open pose on top for the moment a treasure drops
   * in (styles.css, .collection-btn.pulse). The icon until the art exists.
   */
  private chestOrIcon(): HTMLElement {
    const c = ASSETS.chest;
    if (!c?.base || !c.lid || !c.open || !c.width || !c.height) return this.icon('chest');
    const [hx, hy] = c.lidPivot ?? [0.8, 0.4];
    const img = (cls: string, src: string): HTMLImageElement => h('img', { class: cls, src: assetUrl(src), alt: '', draggable: 'false' });
    return h(
      'span',
      { class: 'chest', 'aria-hidden': 'true', style: `aspect-ratio:${c.width}/${c.height};--hinge:${(hx * 100).toFixed(1)}% ${(hy * 100).toFixed(1)}%` },
      img('chest-base', c.base),
      img('chest-lid', c.lid),
      img('chest-open', c.open),
    );
  }

  private icon(name: IconName): HTMLElement {
    return h('span', { class: 'icon', html: ICONS[name] });
  }

  private build(): void {
    const c = this.ctrl;
    // Loading / error
    this.loadingText = this.tr(h('p', { class: 'loading-text' }), 'loading');
    this.loadError = h(
      'div',
      { class: 'load-error', hidden: true },
      this.tr(h('p'), 'loadError'),
      this.tr(this.button('btn btn-leaf', () => window.location.reload()), 'retry'),
    );
    this.loading = h('div', { class: 'screen loading' }, this.spinners[0]!.el, this.loadingText, this.loadError);

    // Welcome
    this.playLabel = h('span', { class: 'label' });
    this.playBtn = this.button('btn btn-leaf btn-play', () => {
      c.sfx('ui-leaf');
      c.play();
    }, this.icon('play'), this.playLabel);
    this.castLayer = h('div', { class: 'cast-layer' });
    // Title on a wooden sign hanging from two vines (live, localized text),
    // "Graj" below it; during the opening the button sprouts from a seedling.
    const signArt = ASSETS.intro.titleSign;
    // Each vine: its looped end at its own size, the stem repeating above it to the top of the screen.
    const stemUrl = new URL(assetUrl(ASSETS.intro.vine.stem.image), document.baseURI).href;
    this.vines = signArt.loops.map(() =>
      h(
        'div',
        { class: 'vine' },
        h('div', { class: 'vine-stem', style: `background-image:url("${stemUrl}")` }),
        h('img', { class: 'vine-loop', src: assetUrl(ASSETS.intro.vine.image), alt: '', draggable: 'false' }),
      ),
    );
    this.signEl = h(
      'div',
      { class: 'sign', style: `aspect-ratio:${signArt.width}/${signArt.height}` },
      ...this.vines,
      h('img', { class: 'sign-board', src: assetUrl(signArt.image), alt: '', draggable: 'false' }),
      h(
        'div',
        { class: 'sign-text', style: `top:${(signArt.plank.top * 100).toFixed(1)}%;bottom:${((1 - signArt.plank.bottom) * 100).toFixed(1)}%` },
        this.tr(h('h1', { class: 'title' }), 'appTitle'),
        this.tr(h('p', { class: 'tagline' }), 'tagline'),
      ),
    );
    this.sproutImgs = ASSETS.intro.sprout.stages.map((src) => h('img', { class: 'sprout', src: assetUrl(src), alt: '', hidden: true, draggable: 'false' }));
    this.welcomeCard = h('div', { class: 'welcome-card' }, this.signEl, h('div', { class: 'play-wrap' }, ...this.sproutImgs, this.playBtn));
    this.castBubbleText = h('span');
    this.castBubble = h('div', { class: 'cast-bubble', hidden: true, 'aria-hidden': 'true' }, this.castBubbleText);
    this.welcome = h('div', { class: 'screen welcome' }, this.castLayer, this.welcomeCard, this.castBubble);

    // Opening: closed leaf curtains (also the loading screen) and a tap-to-skip layer.
    // Each curtain is four painted layers on one canvas (back, mid, front-top,
    // front-bottom), placed by their canvas offsets; a glowing clearing shows behind.
    const E = ASSETS.entry;
    const [cw, ch] = E.canvas;
    // Only an opening shows the curtains: without one (test hooks) they are never fetched.
    const wanted = !!ctrlPlan(this.ctrl);
    const pct = (v: number, of: number): string => `${((v / of) * 100).toFixed(3)}%`;
    const curtain = (side: 'left' | 'right'): HTMLElement =>
      h(
        'div',
        { class: `curtain ${side}` },
        ...E[side].map((l) =>
          h('img', { class: `layer layer-${l.name}`, ...(wanted ? { src: assetUrl(l.image), fetchpriority: 'high' } : {}), alt: '', draggable: 'false', style: `left:${pct(l.x, cw)};top:${pct(l.y, ch)};width:${pct(l.w, cw)};height:${pct(l.h, ch)}` }),
        ),
      );
    const backing = new URL(assetUrl(E.backing.image), document.baseURI).href;
    this.curtains = h(
      'div',
      { class: 'curtains', hidden: true, 'aria-hidden': 'true', style: `--scan:${(E.overscan / ch).toFixed(5)};--ar:${cw} / ${ch}` },
      h('div', { class: 'curtain-backing', ...(wanted ? { style: `background-image:url("${backing}")` } : {}) }),
      curtain('left'),
      curtain('right'),
      this.spinners[1]!.el,
      // Pollen drifting in the light between the leaves while the game waits for the first tap.
      ...Array.from({ length: 10 }, (_, i) =>
        h('span', { class: 'mote', style: `--x:${(7 + ((i * 37) % 86)).toFixed(0)}%;--y:${(18 + ((i * 53) % 70)).toFixed(0)}%;--d:${(5 + (i % 5) * 1.3).toFixed(1)}s;--delay:${(-(i * 0.9) % 7).toFixed(1)}s` }),
      ),
    );
    // Before the opening: a tap anywhere on the closed curtains starts it (and allows sound).
    this.startBtn = this.button(
      'tap-start',
      () => this.pressStart(),
      h('span', { class: 'btn btn-leaf start-pill', 'aria-hidden': 'true' }, this.icon('play'), this.tr(h('span', { class: 'label' }), 'tapToStart')),
    );
    this.tr(this.startBtn, 'tapToStart', 'aria-label');
    window.addEventListener('pointermove', this.parallax, { passive: true });
    show(this.startBtn, false);
    this.openingSkip = this.button('opening-skip', () => c.skipOpening());
    this.tr(this.openingSkip, 'skip', 'aria-label');
    show(this.openingSkip, false);

    // Quest intro
    this.introRibbon = this.tr(h('div', { class: 'ribbon', hidden: true }), 'specialGuest');
    this.introPrompt = h('p', { class: 'intro-prompt', id: 'quest-prompt' });
    this.introTreasure = h('img', { class: 'intro-treasure', alt: '' });
    this.introTreasureName = h('p', { class: 'intro-treasure-name' });
    this.goBtn = this.button('btn btn-leaf btn-go', () => {
      c.sfx('ui-leaf');
      this.questTreasureRect = this.introTreasure.getBoundingClientRect();
      c.reveal();
      window.setTimeout(() => this.surface.focus({ preventScroll: true }), 50);
    });
    this.intro = h(
      'div',
      { class: 'screen intro', role: 'dialog', 'aria-labelledby': 'quest-prompt' },
      h(
        'div',
        { class: 'intro-card panel' },
        this.introRibbon,
        h('div', { class: 'intro-treasure-wrap' }, h('div', { class: 'treasure-halo' }), this.introTreasure),
        this.introTreasureName,
        this.introPrompt,
        this.goBtn,
      ),
    );

    // Drawing surface (the only element with touch-action: none)
    this.surface = h('div', { class: 'play-surface', tabindex: 0, role: 'application' });
    this.tr(this.surface, 'mazeLabel', 'aria-label');

    // HUD. The quest friend in the corner is the quest reminder: tapping it
    // makes it react and say a short line in a speech bubble (the quest first,
    // then friendly lines). No badge or extra emblem sits on the artwork.
    this.companionBtn = this.button('companion-btn', () => this.talk());
    this.bubbleText = h('span', { class: 'bubble-text' });
    // The tail is drawn as an SVG wedge from the bubble's edge to the friend's
    // head, so it always points at the speaker, whatever sits in between.
    const NS = 'http://www.w3.org/2000/svg';
    this.bubbleTail = document.createElementNS(NS, 'svg');
    this.bubbleTail.setAttribute('class', 'bubble-tail');
    this.tailFill = document.createElementNS(NS, 'path');
    this.tailFill.setAttribute('class', 'fill');
    this.tailEdge = document.createElementNS(NS, 'path');
    this.tailEdge.setAttribute('class', 'edge');
    this.bubbleTail.append(this.tailFill, this.tailEdge);
    this.bubble = h('div', { class: 'bubble', hidden: true, 'aria-hidden': 'true' }, this.bubbleText);
    this.bubble.append(this.bubbleTail);

    this.badge = h('span', { class: 'badge', 'aria-hidden': 'true' });
    this.collectionBtn = this.button('btn-round collection-btn', () => {
      // During the ceremony the chest is a skip: a new treasure goes straight to act 2 (which
      // opens the collection itself); a repeat find ends and the collection opens as usual.
      if (c.state.celebrating) {
        c.skipCelebration();
        if (c.state.overlay) return;
      }
      if (this.opening) return;
      c.sfx('ui-wood');
      // The board never opens without its frame and scene: the lid lifts at once, and the
      // collection grows out of it when they are decoded: at once when the welcome screen or
      // the maze has fetched them; on a very first launch's first seconds, as they arrive.
      const open = (): void => {
        hydrateArt(this.collection);
        this.openOverlay('collection');
        this.life.openFrom(this.chestPoint());
      };
      if (collectionSceneDecoded) return open();
      this.opening = true;
      this.collectionBtn.classList.add('lid-open');
      const screen = c.state.screen;
      const timeout = new Promise<void>((r) => window.setTimeout(r, 4000));
      void Promise.race([prefetchCollectionScene(), timeout]).then(() => {
        // Called off (Escape), or the game moved on meanwhile: the lid just closes.
        const still = this.opening && !c.state.overlay && c.state.screen === screen;
        this.opening = false;
        if (still) open();
        else this.collectionBtn.classList.remove('lid-open');
      });
    }, this.chestOrIcon(), this.badge);
    this.tr(this.collectionBtn, 'myTreasures', 'aria-label');
    this.settingsBtn = this.button('btn-round settings-btn', () => {
      c.sfx('ui-wood');
      this.openOverlay('settings');
    }, this.icon('gear'));
    this.tr(this.settingsBtn, 'settings', 'aria-label');
    this.cluster = h('div', { class: 'cluster' }, this.collectionBtn, this.settingsBtn);
    // Back to the welcome screen: beside the cluster on maze screens only
    // (never inside settings, never on the welcome screen itself).
    this.homeBtn = this.button('btn-round home-btn', () => {
      c.sfx('ui-wood');
      c.goHome();
    }, this.icon('home'));
    this.tr(this.homeBtn, 'home', 'aria-label');

    this.resetLabel = this.tr(h('span', { class: 'label' }), 'startOver');
    this.resetBtn = this.button('btn btn-wood reset-btn', () => {
      c.sfx('ui-wood');
      c.resetTrail();
    }, this.icon('restart'), this.resetLabel);
    this.tr(this.resetBtn, 'startOverA11y', 'aria-label');
    this.hintBtn = this.button('btn-round hint-btn', () => c.hint(), h('img', { src: assetUrl(ASSETS.foliage['butterfly']?.image ?? ''), alt: '' }));
    this.tr(this.hintBtn, 'hint', 'aria-label');
    this.nextBtn = this.button('btn btn-wood next-btn', () => {
      c.sfx('ui-wood');
      c.next();
    }, this.tr(h('span', { class: 'label' }), 'next'), this.icon('next'));
    this.skipLayer = this.button('skip-layer', () => c.skipCelebration());
    this.tr(this.skipLayer, 'skip', 'aria-label');
    this.banner = h('div', { class: 'banner', hidden: true, 'aria-hidden': 'true' });
    this.hud = h('div', { class: 'hud' }, this.companionBtn, this.bubble, this.resetBtn, this.hintBtn, this.nextBtn, this.skipLayer, this.banner);

    // Collection overlay: the classic treasures, then Giganto's own in a
    // golden box (owner request, 14 Oct 2026). A treasure appears once its
    // art is in the game (treasureHasArt).
    const makeSlot = (id: TreasureId, giganto: boolean): HTMLButtonElement => {
      // Fetched with the nests (hydrateArt), never at boot: the first screen loads no treasure.
      const img = h('img', { 'data-src': assetUrl(ASSETS.treasures[id]?.image ?? ''), alt: '', draggable: 'false' });
      // Found treasures breathe, each on its own phase (TRAILER_POLISH addendum §5).
      const i = this.slots.length;
      const art = h('span', { class: 'slot-art', style: `--bd:${(3 + ((i * 0.37) % 1)).toFixed(2)}s;--bdl:${(-((i * 1.13) % 3)).toFixed(2)}s` }, img);
      const name = h('span', { class: 'slot-name' });
      const count = h('span', { class: 'slot-count' });
      const btn = this.button(giganto ? 'slot slot-giganto' : 'slot', () => this.tapSlot(id), nestFor(giganto), art, name, count);
      this.slots.push({ id, btn, art, img, name, count, giganto });
      return btn;
    };
    this.classicSlots = h('div', { class: 'slots slots-classic' }, ...TREASURE_ORDER.filter(treasureHasArt).map((id) => makeSlot(id, false)));
    const gigantoIds = GIGANTO_TREASURE_ORDER.filter(treasureHasArt);
    let gigantoBox: HTMLElement | null = null;
    if (gigantoIds.length) {
      this.gigantoSlots = h('div', { class: 'slots slots-giganto' }, ...gigantoIds.map((id) => makeSlot(id, true)));
      gigantoBox = h(
        'section',
        { class: 'giganto-box', 'aria-labelledby': 'giganto-title' },
        h(
          'h3',
          { class: 'giganto-title', id: 'giganto-title' },
          // Codex's painted badge once delivered; a drawn footprint until then.
          ASSETS.ui['giganto-emblem']
            ? h('img', { class: 'footprint emblem', src: assetUrl(ASSETS.ui['giganto-emblem'].image), alt: '', draggable: 'false' })
            : h('span', { class: 'footprint', 'aria-hidden': 'true', html: FOOTPRINT_SVG }),
          this.tr(h('span'), 'gigantoTreasures'),
        ),
        this.gigantoSlots,
      );
    }
    const closeCollection = this.button('btn-round close-btn', () => this.closeOverlay(), this.icon('close'));
    this.tr(closeCollection, 'close', 'aria-label');
    // The reward journey's way on: the same wooden button, size and corner as on the solved maze.
    this.collectionNext = this.button('btn btn-wood next-btn collection-next', () => {
      c.sfx('ui-wood');
      this.life.close(this.chestPoint(), () => c.next());
    }, this.tr(h('span', { class: 'label' }), 'next'), this.icon('next'));
    this.collectionNext.hidden = true;
    // Title: "Moje skarby", or "Nowy skarb: …!" for the visit the reward journey opens.
    this.collectionTitle = h('h2', { id: 'collection-title' });
    // The scene behind the board (one per orientation, styles.css).
    const collectionBg = h('div', { class: 'collection-bg' });
    this.collection = h(
      'div',
      { class: 'overlay collection', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'collection-title', hidden: true },
      collectionBg,
      h(
        'div',
        { class: 'collection-inner' },
        this.collectionTitle,
        h('div', { class: `collection-body${gigantoBox ? ' with-giganto' : ''}` }, this.classicSlots, gigantoBox),
        // Pinned to the board's top-right corner: part of the board, wherever it stands.
        closeCollection,
      ),
      this.collectionNext,
    );
    this.life = new CollectionLife({
      root: this.root,
      overlay: this.collection,
      ctrl: this.ctrl,
      slots: this.slots,
      next: this.collectionNext,
      chest: this.collectionBtn,
      rerender: () => this.render(),
    });

    // Settings overlay (for parents). The single place for language, sound,
    // difficulty and motion; nothing is duplicated on the play screens.
    const seg = (items: Array<[StringKey, () => void, IconName?]>): HTMLButtonElement[] =>
      items.map(([key, fn, icon]) => {
        const label = this.tr(h('span', { class: 'label' }), key);
        return this.button('seg', fn, ...(icon ? [this.icon(icon)] : []), label);
      });
    this.settingsLang = seg([
      ['polish', () => this.setLang('pl')],
      ['english', () => this.setLang('en')],
    ]);
    this.settingsSound = seg([
      ['on', () => c.setMuted(false), 'soundOn'],
      ['off', () => c.setMuted(true), 'soundOff'],
    ]);
    const toggle = (fn: () => void): (() => void) => () => {
      c.sfx('ui-wood', 0.7);
      fn();
    };
    this.settingsMusic = seg([
      ['on', toggle(() => c.setMusic(true))],
      ['off', toggle(() => c.setMusic(false))],
    ]);
    this.settingsVoices = seg([
      ['on', toggle(() => c.setVoices(true))],
      ['off', toggle(() => c.setVoices(false))],
    ]);
    this.settingsMotion = seg([
      ['motionSystem', () => c.setMotion('system')],
      ['motionReduced', () => c.setMotion('reduced')],
    ]);
    this.settingsFriendRuns = seg([
      ['on', toggle(() => c.setFriendRuns(true))],
      ['off', toggle(() => c.setFriendRuns(false))],
    ]);
    const group = (label: StringKey, buttons: HTMLButtonElement[]): HTMLElement => {
      const g = h('div', { class: 'segmented', role: 'group' }, ...buttons);
      this.tr(g, label, 'aria-label');
      return g;
    };
    const row = (icon: IconName, label: StringKey, ...content: Node[]): HTMLElement =>
      h(
        'div',
        { class: 'setting-row' },
        h('span', { class: 'setting-label' }, this.icon(icon), this.tr(h('span'), label)),
        h('div', { class: 'setting-control' }, ...content),
      );
    const easierBtn = this.tr(this.button('btn btn-wood small', () => c.easierMaze()), 'easierMaze');
    this.easierRow = h('div', { class: 'setting-row easier', hidden: true }, easierBtn, this.tr(h('p', { class: 'note' }), 'easierMazeNote'));
    const restartBtn = this.button('link-danger', () => this.openConfirm(), this.icon('newGame'), this.tr(h('span'), 'restartGame'));
    // Only offered while a maze adventure is open (not from the welcome screen).
    this.restartRow = h('div', { class: 'setting-row actions' }, restartBtn);
    const closeSettings = this.button('btn-round small close-btn', () => this.closeOverlay(), this.icon('close'));
    this.tr(closeSettings, 'close', 'aria-label');
    this.settings = h(
      'div',
      { class: 'overlay settings', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'settings-title', hidden: true },
      h(
        'div',
        { class: 'settings-panel panel' },
        h('div', { class: 'panel-head' }, this.tr(h('h2', { id: 'settings-title' }), 'forParents'), closeSettings),
        h(
          'div',
          { class: 'settings-body' },
          row('language', 'language', group('language', this.settingsLang)),
          row('soundOn', 'sound', group('sound', this.settingsSound)),
          row('music', 'music', group('music', this.settingsMusic)),
          row('voices', 'voices', group('voices', this.settingsVoices)),
          row('motion', 'motion', group('motion', this.settingsMotion)),
          row('pawPrint', 'friendRuns', group('friendRuns', this.settingsFriendRuns)),
          this.easierRow,
          this.restartRow,
          this.tr(h('p', { class: 'note' }), 'parentHelp'),
          this.tr(h('p', { class: 'note' }), 'privacyNote'),
        ),
      ),
    );

    // Confirmation for clearing the collection
    this.confirm = h(
      'div',
      { class: 'overlay confirm', role: 'alertdialog', 'aria-modal': 'true', hidden: true },
      h(
        'div',
        { class: 'confirm-panel panel' },
        this.tr(h('p'), 'restartGameConfirm'),
        h(
          'div',
          { class: 'confirm-actions' },
          this.tr(this.button('btn btn-wood small', () => this.closeConfirm()), 'cancel'),
          this.tr(this.button('btn btn-danger small', () => {
            show(this.confirm, false);
            c.restartGame();
          }), 'yesRestart'),
        ),
      ),
    );

    this.rotateToast = h('div', { class: 'toast rotate', hidden: true }, this.tr(h('span'), 'rotate'));
    const dismiss = this.button('toast-close', () => {
      this.rotateDismissed = true;
      this.render();
    }, this.icon('close'));
    this.tr(dismiss, 'close', 'aria-label');
    this.rotateToast.append(dismiss);

    this.live = h('div', { class: 'sr-only', 'aria-live': 'polite', role: 'status' });

    this.root.append(this.loading, this.welcome, this.intro, this.surface, this.hud, this.cluster, this.homeBtn, this.collection, this.settings, this.confirm, this.rotateToast, this.curtains, this.startBtn, this.openingSkip, this.live);

    if (new URLSearchParams(window.location.search).has('debug')) {
      this.debug = h('pre', { class: 'debug' });
      this.root.append(this.debug);
      window.setInterval(() => this.renderDebug(), 500);
    }
  }

  // ---------------------------------------------------------------------------
  // Commands

  private setLang(lang: Lang): void {
    this.ctrl.sfx('ui-wood', 0.7);
    this.ctrl.setLang(lang);
  }

  private openOverlay(o: 'collection' | 'settings'): void {
    this.lastFocus = document.activeElement as HTMLElement | null;
    this.ctrl.openOverlay(o);
    const target = o === 'collection' ? this.collection : this.settings;
    // Only if it is still open: a quick Escape must not pull focus back into a closing overlay.
    window.setTimeout(() => {
      if (this.ctrl.state.overlay === o) target.querySelector<HTMLElement>('.close-btn')?.focus();
    }, 30);
  }

  private closeOverlay(): void {
    this.ctrl.sfx('ui-wood');
    // The collection folds back into the chest on its button (240 ms), leaving the maze as it was.
    if (this.ctrl.state.overlay === 'collection') this.life.close(this.chestPoint());
    else this.ctrl.closeOverlay();
    this.lastFocus?.focus?.({ preventScroll: true });
  }

  /** Centre of the chest on the collection button (where the collection opens from and folds into). */
  private chestPoint(): { x: number; y: number } {
    const el = this.collectionBtn.querySelector<HTMLElement>('.chest') ?? this.collectionBtn;
    const r = el.getBoundingClientRect();
    if (!r.width) return { x: window.innerWidth - 50, y: 44 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  private openConfirm(): void {
    show(this.confirm, true);
    window.setTimeout(() => this.confirm.querySelector<HTMLElement>('button')?.focus(), 30);
  }

  private closeConfirm(): void {
    show(this.confirm, false);
    this.settings.querySelector<HTMLElement>('.link-danger')?.focus();
  }

  private tapSlot(id: TreasureId): void {
    const save = this.ctrl.store.get();
    const slot = this.slots.find((s) => s.id === id);
    // A hidden treasure is "not yet", never "no": its nest wiggles and the leaves rustle.
    if (!(save.collection[id]?.count ?? 0)) {
      if (slot) this.life.notYet(slot.btn);
      return;
    }
    if (slot) flash(slot.img, `motion-${TREASURES[id].motion}`, 1000);
    this.ctrl.tapTreasure(id);
  }

  /** Tap on the corner friend: it says one short line in a speech bubble. */
  private talk(): void {
    const text = this.ctrl.talk();
    if (!text) return;
    this.say(text);
    this.announce(`${this.ctrl.characterName()}: ${text}`);
  }

  private say(text: string): void {
    window.clearTimeout(this.bubbleTimer);
    window.clearTimeout(this.bubbleHideTimer);
    this.bubbleText.textContent = text;
    this.bubble.classList.remove('leaving');
    show(this.bubble, true);
    this.placeBubble();
    flash(this.bubble, 'bubble-in', 320);
    // Long enough for a parent to read it aloud, and never shorter than the spoken line.
    const ms = Math.max(Math.min(7000, Math.max(3600, 2400 + text.length * 55)), this.ctrl.talkMs + 700);
    this.bubbleTimer = window.setTimeout(() => this.hideBubble(), ms);
  }

  private hideBubble(immediate = false): void {
    window.clearTimeout(this.bubbleTimer);
    window.clearTimeout(this.bubbleHideTimer);
    if (this.bubble.hidden) return;
    if (immediate || this.ctrl.state.reducedMotion) {
      show(this.bubble, false);
      return;
    }
    // Exit is softer and shorter than the entrance.
    this.bubble.classList.add('leaving');
    this.bubbleHideTimer = window.setTimeout(() => {
      this.bubble.classList.remove('leaving');
      show(this.bubble, false);
    }, 160);
  }

  /** Place the companion's hit area over the painted friend, and its speech bubble. */
  private placeCompanion(): void {
    const L = this.ctrl.state.layout;
    if (!this.companionRect || !L) {
      show(this.companionBtn, false);
      return;
    }
    // Hit area: the friend's painted upper body, kept on screen and off the board.
    const v = L.friendVisible;
    const vh = window.innerHeight;
    const hit = { x: v.x, y: v.y, w: v.w, h: Math.min(v.h * 0.85, vh - v.y - 4) };
    if (L.orientation === 'landscape') {
      if (L.corner === 'left') hit.w = Math.min(hit.w, L.board.x - 6 - hit.x);
      else {
        const right = hit.x + hit.w;
        hit.x = Math.max(hit.x, L.board.x + L.board.w + 6);
        hit.w = right - hit.x;
      }
    } else {
      const bottom = hit.y + hit.h;
      hit.y = Math.max(hit.y, L.board.y + L.board.h + 6);
      hit.h = bottom - hit.y;
    }
    hit.x = Math.max(0, hit.x);
    hit.w = Math.max(56, hit.w);
    hit.h = Math.max(56, hit.h);
    place(this.companionBtn, hit);
    show(this.companionBtn, true);
    if (!this.bubble.hidden) this.placeBubble();
  }

  private placeBubble(): void {
    const L = this.ctrl.state.layout;
    const session = this.ctrl.state.session;
    if (!this.companionRect || !L) return;
    const r = L.friendVisible;
    if (session) this.bubble.style.setProperty('--accent', CHARACTERS[session.characterId].accent);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const area = L.speech;
    const headTop = Math.min(r.y + r.h * 0.04, area.y + area.h);
    const headX = Math.min(area.x + area.w - 20, Math.max(area.x + 20, r.x + r.w * (L.corner === 'left' ? 0.6 : 0.4)));
    const b = this.bubble;
    b.style.right = '';
    b.style.bottom = '';
    b.style.top = '';
    const beside = area.side === 'beside' && area.w >= 170;
    if (beside) {
      const w = Math.min(320, area.w);
      b.style.maxWidth = '';
      b.style.width = `${Math.round(w)}px`;
      b.style.left = `${Math.round(L.corner === 'left' ? area.x : area.x + area.w - w)}px`;
      b.style.top = `${Math.round(Math.max(area.y, Math.min(r.y + r.h * 0.1, area.y + area.h - b.offsetHeight, vh - b.offsetHeight - 12)))}px`;
    } else {
      // Shrink-wrap the text, then keep the bubble inside the friend's strip. A
      // portrait phone's strip beside the friend is too narrow, so the bubble
      // stands above the friend's head and may use the screen's width.
      const maxW = area.side === 'beside' ? Math.min(300, vw - 24) : Math.max(150, Math.min(300, area.w));
      b.style.width = 'max-content';
      b.style.maxWidth = `${Math.round(maxW)}px`;
      b.style.left = '0px';
      const w = b.offsetWidth;
      const minX = area.w >= w ? area.x : Math.max(12, L.corner === 'left' ? 12 : vw - w - 12);
      const maxX = area.w >= w ? area.x + area.w - w : minX;
      const left = Math.min(maxX, Math.max(minX, headX - w / 2));
      b.style.left = `${Math.round(left)}px`;
      b.style.bottom = `${Math.round(vh - headTop + 16)}px`;
    }
    this.drawTail(beside, L.corner, r);
  }

  /** Wedge from the bubble's edge to the friend's head, passing beside the butterfly. */
  private drawTail(beside: boolean, corner: 'left' | 'right', head: Rect): void {
    const box = this.bubble.getBoundingClientRect();
    const half = 11;
    let tip: { x: number; y: number };
    let a: { x: number; y: number };
    let c: { x: number; y: number };
    if (beside) {
      tip = { x: corner === 'left' ? head.x + head.w * 0.85 : head.x + head.w * 0.15, y: head.y + head.h * 0.15 };
      const ex = corner === 'left' ? box.left : box.right;
      const by = Math.min(box.bottom - 22, Math.max(box.top + 22, tip.y));
      a = { x: ex, y: by - half };
      c = { x: ex, y: by + half };
    } else {
      tip = { x: head.x + head.w * (corner === 'left' ? 0.6 : 0.4), y: head.y + head.h * 0.05 };
      let bx = Math.min(box.right - 26, Math.max(box.left + 26, tip.x));
      // Keep the wedge's base off the butterfly so it clearly comes from the friend.
      if (!this.hintBtn.hidden) {
        const hb = this.hintBtn.getBoundingClientRect();
        if (bx > hb.left - 16 && bx < hb.right + 16) {
          const toRight = hb.left + hb.width / 2 < box.left + box.width / 2;
          bx = toRight ? Math.min(box.right - 26, hb.right + 18) : Math.max(box.left + 26, hb.left - 18);
        }
      }
      a = { x: bx - half, y: box.bottom };
      c = { x: bx + half, y: box.bottom };
    }
    // Local coordinates inside the bubble (the SVG overflows it).
    const ox = box.left;
    const oy = box.top;
    const pts = [a, tip, c].map((p) => `${(p.x - ox).toFixed(1)},${(p.y - oy).toFixed(1)}`);
    // The fill starts 3px inside the bubble to hide the ring under the wedge's base.
    const inset = beside ? (corner === 'left' ? 3 : -3) : 0;
    const a0 = beside ? `${(a.x - ox + inset).toFixed(1)},${(a.y - oy).toFixed(1)}` : `${(a.x - ox).toFixed(1)},${(a.y - oy - 3).toFixed(1)}`;
    const c0 = beside ? `${(c.x - ox + inset).toFixed(1)},${(c.y - oy).toFixed(1)}` : `${(c.x - ox).toFixed(1)},${(c.y - oy - 3).toFixed(1)}`;
    this.tailFill.setAttribute('d', `M${a0} L${pts[0]} L${pts[1]} L${pts[2]} L${c0} Z`);
    this.tailEdge.setAttribute('d', `M${pts[0]} L${pts[1]} L${pts[2]}`);
  }

  /**
   * Centre the welcome card in the empty space the child sees: between the top
   * controls (and the backdrop's top foliage) and the highest painted friend.
   */
  private placeWelcomeCard(): void {
    if (this.welcome.hidden) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const card = this.welcomeCard;
    const cluster = this.cluster.getBoundingClientRect();
    const regionTop = Math.max(cluster.bottom + 12, vh * 0.09);
    // Size the sign so sign + button fit between the top and the friends' heads.
    const lowestHead = this.castBoxes.length ? Math.min(...this.castBoxes.map((b) => b.y)) - 12 : vh - 16;
    const art = ASSETS.intro.titleSign;
    const buttonH = this.playBtn.offsetHeight || 84;
    const fitW = ((lowestHead - regionTop - buttonH - 12) * art.width) / art.height;
    // A phone's sign takes most of the width, so it outweighs the button under it.
    card.style.width = `${Math.round(Math.max(260, Math.min(600, vw * (vw < 600 ? 0.92 : 0.74), fitW)))}px`;
    const ch = card.offsetHeight;
    const cw = card.offsetWidth;
    const cardX0 = (vw - cw) / 2;
    const cardX1 = cardX0 + cw;
    // The empty space ends at the heads of the friends standing under the card.
    const under = this.castBoxes.filter((b) => {
      const cx = b.x + b.w / 2;
      return cx > cardX0 && cx < cardX1;
    });
    const heads = under.length ? under : this.castBoxes;
    const regionBottom = heads.length ? Math.min(...heads.map((b) => b.y)) - 12 : vh - 16;
    let top = regionTop + Math.max(0, (regionBottom - regionTop - ch) / 2);
    // Never touch any painted friend (e.g. a big neighbour reaching under a corner).
    for (const b of this.castBoxes) {
      if (b.x < cardX1 + 8 && b.x + b.w > cardX0 - 8) top = Math.min(top, Math.max(regionTop, b.y - 12 - ch));
    }
    card.style.top = `${Math.round(top)}px`;
    this.placeVines(Math.round(top));
  }

  /** Vines run from above the screen edge down to the sign's rope loops. */
  private placeVines(cardTop: number): void {
    const signW = this.signEl.offsetWidth;
    const signH = this.signEl.offsetHeight;
    if (!signW || !signH) return;
    this.signEl.style.setProperty('--sign-w', `${signW}px`);
    const art = ASSETS.intro.vine;
    const vineW = signW * 0.085;
    // The looped end at its own proportions; the stem tiles cover the rest (no stretching, no cropping).
    const natural = (vineW * art.height) / art.width;
    ASSETS.intro.titleSign.loops.forEach((loop, i) => {
      const v = this.vines[i];
      if (!v) return;
      const bottom = loop.y * signH + signH * 0.05;
      const needed = cardTop + bottom + 12;
      const height = Math.max(natural, needed);
      const stem = v.firstElementChild as HTMLElement | null;
      if (stem) stem.style.height = `${Math.max(0, height - natural + 1)}px`;
      v.style.width = `${vineW}px`;
      v.style.height = `${height}px`;
      v.style.left = `${loop.x * signW - vineW * art.bottomX}px`;
      v.style.top = `${bottom - height}px`;
    });
  }


  private announce(text: string): void {
    this.live.textContent = '';
    window.setTimeout(() => {
      this.live.textContent = text;
    }, 30);
  }

  // ---------------------------------------------------------------------------
  // UiBridge (used by the renderer)

  rectOf(name: 'collection' | 'chest' | 'reset' | 'hint' | 'quest-treasure'): DOMRect | null {
    // The card is gone by the time the maze is revealed: its treasure's last rect.
    if (name === 'quest-treasure') return this.questTreasureRect;
    if (name === 'chest') {
      const btn = this.rectOf('collection');
      const r = btn && this.collectionBtn.querySelector<HTMLElement>('.chest')?.getBoundingClientRect();
      if (!btn || !r) return btn;
      // Where the chest sits at rest: undo the button's own scale and lift (the
      // empty disc steps back while the chest is away; the hover lifts it).
      const cs = getComputedStyle(this.collectionBtn);
      const scale = cs.scale || 'none';
      const k = scale === 'none' ? 1 : Number.parseFloat(scale) || 1;
      const shift = cs.translate || 'none';
      const [tx = 0, ty = 0] = shift === 'none' ? [] : shift.split(' ').map((v) => Number.parseFloat(v) || 0);
      const ox = btn.x + btn.width / 2 - tx;
      const oy = btn.y + btn.height / 2 - ty;
      const x = ox + (r.x - ox - tx) / k;
      const y = oy + (r.y - oy - ty) / k;
      return new DOMRect(x, y, r.width / k, r.height / k);
    }
    const el = name === 'collection' ? this.collectionBtn : name === 'reset' ? this.resetBtn : this.hintBtn;
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return null;
    return el.getBoundingClientRect();
  }

  pulse(name: 'collection' | 'reset'): void {
    if (name === 'collection') {
      this.badgeHold = false;
      this.renderBadge();
      flash(this.collectionBtn, 'pulse', 900);
    } else flash(this.resetBtn, 'pulse-glow', 2200);
  }

  setCastRects(rects: Array<{ id: CharacterId; rect: Rect }>): void {
    this.castLayer.replaceChildren(
      ...rects.map(({ id, rect }) => {
        const b = this.button('cast-btn', () => {
          this.ctrl.wave(id);
          this.castSay(id);
        });
        b.dataset['id'] = id;
        b.setAttribute('aria-label', CHARACTERS[id].name[this.ctrl.lang]);
        // Hit area: the painted upper body, not the foliage strip.
        const c = ASSETS.characters[id].content;
        place(b, { x: Math.max(0, rect.x + rect.w * (c.x + c.w * 0.1)), y: rect.y + 8 + rect.h * c.y, w: rect.w * c.w * 0.8, h: rect.h * c.h * 0.72 });
        return b;
      }),
    );
    // Painted boxes of the cast (sprites sit 8px below their slots).
    this.castIds = rects.map(({ id }) => id);
    if (!rects.length) show(this.castBubble, false);
    this.castBoxes = rects.map(({ id, rect }) => {
      const c = ASSETS.characters[id].content;
      return { x: rect.x + rect.w * c.x, y: rect.y + 8 + rect.h * c.y, w: rect.w * c.w, h: rect.h * c.h };
    });
    this.placeWelcomeCard();
  }

  /** A tapped friend on the welcome screen says hello in a bubble above its head. */
  private castSay(id: CharacterId): void {
    const i = this.castIds.indexOf(id);
    const box = this.castBoxes[i];
    if (!box) return;
    const text = this.ctrl.greet(id);
    const b = this.castBubble;
    this.castBubbleText.textContent = text;
    show(b, true);
    b.style.width = 'max-content';
    b.style.maxWidth = '260px';
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    const headX = box.x + box.w * 0.5;
    let left = Math.min(vw - w - 12, Math.max(12, headX - w / 2));
    let top = box.y - h - 18;
    // Keep "Graj" visible: first tuck the bubble just under the button (it may
    // touch the friend's forehead), only then slide it sideways.
    const play = this.playBtn.getBoundingClientRect();
    const hits = (): boolean => left < play.right + 6 && left + w > play.left - 6 && top < play.bottom + 4 && top + h > play.top;
    if (hits()) top = Math.max(top, play.bottom + 8);
    if (hits() || top + h > box.y + box.h * 0.2) {
      top = box.y - h - 18;
      left = headX < play.left + play.width / 2 ? Math.max(12, play.left - 8 - w) : Math.min(vw - w - 12, play.right + 8);
    }
    b.style.left = `${Math.round(left)}px`;
    b.style.top = `${Math.round(Math.max(8, Math.min(top, vh - h - 8)))}px`;
    b.style.setProperty('--tail-x', `${Math.round(Math.min(w - 22, Math.max(22, headX - left)))}px`);
    b.style.setProperty('--accent', CHARACTERS[id].accent);
    flash(b, 'bubble-in', 320);
    window.clearTimeout(this.castBubbleTimer);
    // Long enough to read, and never shorter than the spoken line.
    const read = Math.min(6000, Math.max(3000, 1800 + text.length * 55));
    this.castBubbleTimer = window.setTimeout(() => show(b, false), Math.max(read, this.ctrl.greetMs + 700));
    this.announce(`${CHARACTERS[id].name[this.ctrl.lang]}: ${text}`);
  }

  hintLanded(): void {
    window.clearTimeout(this.hintTimer);
    if (!this.hintBtn.classList.contains('hint-waiting')) return;
    this.hintBtn.classList.remove('hint-waiting');
    flash(this.hintBtn, 'hint-arrive', 500);
  }

  /**
   * The start tap: the leaf button squashes, pops into a handful of leaves and
   * the curtains rustle; then the opening starts (and the curtains part).
   */
  private pressStart(): void {
    if (this.starting || !this.ctrl.state.awaitingTap) return;
    if (this.ctrl.state.openingPlan?.startsWith('hill')) return this.pressHill();
    this.starting = true;
    this.ctrl.sfx('ui-leaf');
    this.startBtn.classList.add('starting');
    this.curtains.classList.add('rustle');
    const leaves = ASSETS.entry.leaves;
    const burst = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2 + 0.3;
      const r = 170 + (i % 3) * 60;
      const leaf = leaves[i % leaves.length] as { image: string };
      return h('img', { class: 'start-leaf', src: assetUrl(leaf.image), alt: '', style: `--dx:${Math.round(Math.cos(a) * r * 1.6)}px;--dy:${Math.round(Math.sin(a) * r)}px;--rot:${(i % 2 ? 1 : -1) * (120 + i * 25)}deg;--s:${(0.75 + (i % 4) * 0.12).toFixed(2)}` });
    });
    this.startBtn.append(...burst);
    window.setTimeout(() => {
      this.ctrl.start();
      this.startBtn.classList.remove('starting');
      this.curtains.classList.remove('rustle');
      this.starting = false;
    }, 420);
    window.setTimeout(() => burst.forEach((b) => b.remove()), 1000);
  }

  /** The hill's own start: the picture moves from the very tap, the leaf gives under the finger and lets go; it takes further taps for as long as the other openings do. */
  private pressHill(): void {
    this.starting = true;
    this.ctrl.sfx('ui-leaf');
    this.holdLeaves();
    this.startBtn.classList.add('starting', 'letting-go');
    this.ctrl.start();
    window.setTimeout(() => {
      this.starting = false;
      this.startBtn.classList.remove('starting', 'letting-go');
      this.render();
    }, 420);
  }

  /** The curtain's layers, back to front, left then right, with the sway they had when the opening took them over. */
  private led: Array<{ el: HTMLElement; x: number; y: number; r: number }> | null = null;

  private joint: HTMLElement | null = null;

  private holdLeaves(): void {
    this.led = [...this.curtains.querySelectorAll<HTMLElement>('.layer')].map((el) => {
      const cs = getComputedStyle(el);
      const m = new DOMMatrixReadOnly(cs.transform);
      const [px = 0, py = 0] = cs.translate.split(' ').map((v) => parseFloat(v) || 0);
      return { el, x: m.e + px, y: m.f + py, r: (Math.atan2(m.b, m.a) * 180) / Math.PI };
    });
    this.curtains.classList.add('led');
    for (const l of this.led) l.el.style.transform = `translate3d(${l.x}px, ${l.y}px, 0) rotate(${l.r}deg)`;
  }

  /**
   * The opening leads the leaves itself, frame by frame (openingHill.ts); `held` is how much of the
   * sway from before the tap is still in them. As both sides cross the screen in one sweep, `joint`
   * is where they meet (px): big leaves in front cover it. null: they are gone.
   */
  openingLeaves(poses: readonly LeafPose[] | null, held = 0, joint?: number): void {
    if (!poses) {
      this.joint?.remove();
      this.joint = null;
      for (const l of this.led ?? []) l.el.style.transform = '';
      this.led = null;
      this.curtains.classList.remove('led', 'playing');
      this.curtainsOpened = true;
      show(this.curtains, false);
      return;
    }
    if (!this.led) this.holdLeaves();
    this.curtains.classList.add('playing');
    if (joint !== undefined) {
      if (!this.joint) {
        const leaves = ASSETS.entry.leaves;
        this.joint = h('div', { class: 'curtain-joint' }, ...[0, 3, 1, 4, 2].map((n, i) => h('img', { src: assetUrl((leaves[n] as { image: string }).image), alt: '', style: `top:${i * 25 - 12}%;rotate:${[-20, 24, -8, 38, 6][i]}deg;margin-left:${[-6, 5, -8, 7, -3][i]}vh` })));
        this.curtains.append(this.joint);
      }
      this.joint.style.transform = `translate3d(${joint.toFixed(1)}px, 0, 0)`;
    }
    this.led?.forEach((l, i) => {
      const p = poses[i] as LeafPose;
      l.el.style.transform = `translate3d(${(p.x + l.x * held).toFixed(2)}px, ${(p.y + l.y * held).toFixed(2)}px, 0) rotate(${(p.r + l.r * held).toFixed(3)}deg)`;
    });
  }

  /** Leaves loosened by the parting curtains drift down across the screen; only along its `sides` where a quest is being read. */
  private fallingLeaves(ms: number, sides = false): void {
    const leaves = ASSETS.entry.leaves;
    const layer = h('div', { class: 'falling-leaves', 'aria-hidden': 'true' });
    for (let i = 0; i < (sides ? 6 : 9); i++) {
      const leaf = leaves[(i * 2 + 1) % leaves.length] as { image: string };
      const x = sides ? (i % 2 ? 94 - i : i) : 8 + ((i * 41) % 84);
      layer.append(
        h('img', {
          src: assetUrl(leaf.image),
          alt: '',
          style: `left:${x}%;--d:${(1.8 + (i % 4) * 0.35).toFixed(2)}s;--delay:${((i * 0.11) % 0.6).toFixed(2)}s;--sway:${(i % 2 ? 1 : -1) * (sides ? 12 : 40 + i * 9)}px;--rot:${(i % 2 ? 1 : -1) * (200 + i * 30)}deg;--s:${(0.6 + (i % 3) * 0.2).toFixed(2)}`,
        }),
      );
    }
    this.root.append(layer);
    window.setTimeout(() => layer.remove(), ms + 3200);
  }

  /** The curtains' pictures, fetched and decoded (an opening has them already; otherwise the first journey asks). */
  prepareCurtains(): Promise<void> {
    if (this.curtainsReady) return this.curtainsReady;
    const E = ASSETS.entry;
    const imgs = [...this.curtains.querySelectorAll<HTMLImageElement>('.layer')];
    [...E.left, ...E.right].forEach((l, i) => {
      const img = imgs[i];
      if (img && !img.src) img.src = assetUrl(l.image);
    });
    const url = new URL(assetUrl(E.backing.image), document.baseURI).href;
    const behind = this.curtains.querySelector<HTMLElement>('.curtain-backing');
    behind?.style.setProperty('background-image', `url("${url}")`);
    behind?.style.removeProperty('display');
    const backing = new Image();
    backing.src = url;
    this.curtainsReady = Promise.all([...imgs, backing].map((img) => img.decode().catch(() => undefined))).then(() => undefined);
    return this.curtainsReady;
  }

  /** Puts the curtains away once they have parted. */
  private curtainsAway = 0;

  /** The leaf curtains on the way to another world (the renderer's timeline, scene.ts `travel`). */
  travelCurtains(step: 'close' | 'wait' | 'open', ms: number): void {
    const c = this.curtains;
    const away = this.ctrl.state.reducedMotion ? 'fade' : 'open';
    if (step === 'wait') {
      // The new world's pictures are slow: the vine ring turns, as at the start.
      c.classList.add('slow');
      this.render();
      return;
    }
    if (step === 'close') {
      // A child quick enough to leave while the last ones still part.
      window.clearTimeout(this.curtainsAway);
      c.style.setProperty('--ms', '0ms');
      c.classList.add('travel', 'closing', away);
      show(c, true);
      void c.offsetWidth;
      // The slowest layer starts 0.16 of the way in: together they take `ms`.
      c.style.setProperty('--ms', `${Math.round(ms / 1.16)}ms`);
      void c.offsetWidth;
      c.classList.remove(away);
      return;
    }
    c.classList.remove('slow', 'closing');
    c.style.setProperty('--ms', `${Math.round(ms / 1.16)}ms`);
    void c.offsetWidth;
    c.classList.add(away);
    if (away === 'open') this.fallingLeaves(ms, true);
    this.curtainsAway = window.setTimeout(() => {
      c.classList.remove('travel', 'open', 'fade');
      show(c, false);
    }, ms + 60);
  }

  /**
   * One of Giganto's steps behind the shut curtains: the leaves answer it. The
   * front ones on his side swing most, the far ones and the other side less and
   * a moment later, like a knock running through a hedge.
   */
  travelFootstep(k: number, side: 'left' | 'right'): void {
    const swing: ReadonlyArray<readonly [number, number]> = [[0, 0], [0.11, 1], [0.31, -0.6], [0.52, 0.34], [0.73, -0.16], [0.88, 0.06], [1, 0]];
    for (const curtain of this.curtains.querySelectorAll<HTMLElement>('.curtain')) {
      const left = curtain.classList.contains('left');
      const near = left === (side === 'left');
      const out = left ? -1 : 1;
      for (const [name, amp, delay] of [['front-bottom', 1, 0], ['front-top', 0.85, 25], ['mid', 0.5, 50], ['back', 0.22, 75]] as const) {
        const layer = curtain.querySelector<HTMLElement>(`.layer-${name}`);
        const a = amp * k * (near ? 1 : 0.45);
        layer?.animate(
          swing.map(([offset, v]) => ({ offset, translate: `${(out * 22 * a * v).toFixed(1)}px ${(15 * a * v).toFixed(1)}px`, rotate: `${(out * 1.5 * a * v).toFixed(2)}deg`, easing: 'ease-in-out' })),
          { duration: 700, delay: delay + (near ? 0 : 90), composite: 'add' },
        );
      }
    }
  }

  /** His shadow walks past, left to right: clear in the light between the leaves, faint across them. It is gone at `end`. */
  travelShadow(outline: HTMLCanvasElement | null, start: number, end: number): void {
    if (!outline) return;
    for (const place of ['behind', 'across'] as const) {
      const s = document.createElement('canvas');
      s.className = `travel-shadow ${place}`;
      s.width = outline.width;
      s.height = outline.height;
      s.getContext('2d')?.drawImage(outline, 0, 0);
      if (place === 'behind') this.curtains.querySelector('.curtain-backing')?.after(s);
      else this.curtains.append(s);
      const shade = place === 'behind' ? 0.92 : getComputedStyle(s).getPropertyValue('--shade') || 0.3;
      // Two strides (0.24 and 0.62 are the two steps heard, scene.ts `travel`): he sinks a little as the foot comes down.
      s.animate(
        [
          { offset: 0, opacity: 0, translate: 'calc(14vw - 50%) 2%', easing: 'ease-in-out' },
          { offset: 0.1, opacity: shade },
          { offset: 0.16, translate: 'calc(25vw - 50%) -1%', easing: 'ease-in' },
          { offset: 0.24, translate: 'calc(31vw - 50%) 4%', easing: 'ease-in-out' },
          { offset: 0.5, translate: 'calc(49vw - 50%) -1%', easing: 'ease-in' },
          { offset: 0.62, translate: 'calc(56vw - 50%) 4%', easing: 'ease-in-out' },
          { offset: 0.88, opacity: shade },
          { offset: 1, opacity: 0, translate: 'calc(90vw - 50%) -1%' },
        ],
        { duration: end - start, delay: start, fill: 'both' },
      ).onfinish = () => s.remove();
    }
  }

  /** On a desktop the curtain layers follow the mouse a little, each at its own depth. */
  private parallax = (e: PointerEvent): void => {
    if (!this.ctrl.state.awaitingTap || e.pointerType !== 'mouse') return;
    this.curtains.style.setProperty('--px', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
    this.curtains.style.setProperty('--py', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
  };

  /** DOM side of the opening (driven by the renderer's timeline). */
  openingStep(step: OpeningStep, ms: number): void {
    const later = (fn: () => void, delay: number): void => {
      this.openingTimers.push(window.setTimeout(fn, delay));
    };
    if (step === 'curtains') {
      this.curtainsOpened = true;
      const c = this.curtains;
      if (ms <= 0) {
        c.classList.remove('open', 'fade');
        show(c, false);
        return;
      }
      c.style.setProperty('--ms', `${ms}ms`);
      void c.offsetWidth;
      const fade = this.ctrl.state.opening === 'fade';
      c.classList.add(fade ? 'fade' : 'open');
      // A few painted leaves drift down over the opening as the curtains part.
      if (!fade && !this.ctrl.state.reducedMotion) this.fallingLeaves(ms);
      later(() => {
        c.classList.remove('open', 'fade');
        show(c, false);
      }, ms + 60);
      return;
    }
    if (step === 'sign') {
      this.signEl.classList.add('shown');
      this.placeWelcomeCard();
      if (ms <= 0 || this.ctrl.state.reducedMotion) return;
      const rect = this.welcomeCard.getBoundingClientRect();
      const d = rect.bottom + 40;
      this.signEl.animate(
        [
          { transform: `translateY(${-d}px) rotate(-3deg)` },
          { transform: 'translateY(16px) rotate(1.6deg)', offset: 0.62 },
          { transform: 'translateY(-6px) rotate(-0.9deg)', offset: 0.8 },
          { transform: 'translateY(2px) rotate(0.3deg)', offset: 0.92 },
          { transform: 'none' },
        ],
        { duration: ms, easing: 'cubic-bezier(0.35, 0.6, 0.4, 1)' },
      );
      return;
    }
    if (step === 'sprout') {
      const btn = this.playBtn;
      if (ms <= 0 || this.ctrl.state.reducedMotion) {
        for (const img of this.sproutImgs) show(img, false);
        btn.classList.add('shown');
        return;
      }
      const each = (ms * 0.7) / this.sproutImgs.length;
      this.sproutImgs.forEach((_, i) =>
        later(() => {
          this.sproutImgs.forEach((o, j) => show(o, j === i));
          if (i === 0) this.ctrl.sfx('sprout');
        }, i * each),
      );
      later(() => {
        btn.classList.add('shown', 'sprouted');
        later(() => {
          for (const img of this.sproutImgs) show(img, false);
        }, 180);
      }, ms * 0.7);
      return;
    }
    if (step === 'leaf') {
      // "Graj" is a leaf: it opens from its stem.
      this.playBtn.classList.add('shown');
      if (ms <= 0 || this.ctrl.state.reducedMotion) return;
      this.playBtn.animate(
        [
          { transform: 'scale(0.05, 0.3) rotate(-24deg)', opacity: 0, easing: 'cubic-bezier(0.3, 0.6, 0.4, 1)' },
          { opacity: 1, offset: 0.18 },
          { transform: 'scale(1.04, 1.03) rotate(2deg)', offset: 0.7, easing: 'ease-in-out' },
          { transform: 'none', opacity: 1 },
        ],
        { duration: ms },
      );
      return;
    }
    // finish (or skip): everything in place, controls back.
    for (const t of this.openingTimers) window.clearTimeout(t);
    this.openingTimers = [];
    for (const img of this.sproutImgs) show(img, false);
    this.curtains.classList.remove('open', 'fade');
    show(this.curtains, false);
    for (const a of [...this.signEl.getAnimations(), ...this.playBtn.getAnimations().filter((x) => !(x instanceof CSSAnimation))]) a.finish();
    this.signEl.classList.add('shown');
    this.playBtn.classList.add('shown');
    this.placeWelcomeCard();
  }

  setCompanionRect(rect: Rect | null): void {
    this.companionRect = rect;
    this.placeCompanion();
  }

  /**
   * "Nowy skarb: kokos!" on the board's top edge (TRAILER_POLISH addendum §4):
   * it arrives in 280 ms, holds still while it can be read, and leaves after
   * `holdMs` (180 ms, ease-in). The treasure itself is on screen, so the
   * banner carries words only. The narrator says them just after.
   */
  celebrationBanner(reward: Reward, holdMs = 2600): void {
    const text = this.rewardTitle(reward);
    this.banner.replaceChildren(h('span', {}, text));
    this.badgeHold = true;
    this.renderBadge();
    window.clearTimeout(this.bannerTimer);
    this.banner.getAnimations().forEach((a) => a.cancel());
    show(this.banner, true);
    this.render();
    const reduced = this.ctrl.state.reducedMotion;
    if (reduced) this.banner.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'steps(2, end)' });
    else {
      this.banner.animate([{ transform: 'translateY(8px) scale(0.9)' }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      this.banner.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'linear' });
    }
    window.setTimeout(() => this.ctrl.speak('narrator', text), 100);
    this.bannerTimer = window.setTimeout(() => {
      const out = reduced
        ? this.banner.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'steps(2, end)', fill: 'forwards' })
        : this.banner.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.96)' }], { duration: 180, easing: 'cubic-bezier(0.55, 0, 1, 0.45)', fill: 'forwards' });
      out.onfinish = (): void => {
        show(this.banner, false);
        out.cancel();
      };
    }, Math.max(0, holdMs));
  }

  private rewardTitle(reward: Pick<Reward, 'treasureId' | 'firstFind'>): string {
    const lang = this.ctrl.lang;
    return reward.firstFind
      ? this.ctrl.tr(TREASURES[reward.treasureId].kind === 'giganto' ? 'newGigantoTreasure' : 'newTreasure', {
          name: TREASURES[reward.treasureId].name[lang].toLocaleLowerCase(lang),
        })
      : TREASURE_AGAIN[reward.treasureId][lang];
  }

  /** The stage chest left its button (an empty disc with a soft hollow remains) or came home. */
  setChestAway(away: boolean): void {
    this.collectionBtn.classList.toggle('chest-away', away);
  }

  /**
   * Act 2 of a new treasure (TRAILER_POLISH addendum §2): the collection opens
   * out of the stage chest at `from` (the treasure's centre and size, CSS px),
   * the treasure flies into its nest, the friend cheers, and "Kolejna
   * przygoda" waits at the lower right. Call it after `finishCelebration()`.
   */
  rewardJourney(j: { treasureId: TreasureId; from: { x: number; y: number; size: number } }): void {
    if (this.ctrl.state.overlay === 'settings') return;
    this.lastFocus = document.activeElement as HTMLElement | null;
    this.life.journeyTitle = this.rewardTitle({ treasureId: j.treasureId, firstFind: true });
    this.ctrl.openOverlay('collection');
    this.life.journey(j.treasureId, j.from);
    window.setTimeout(() => this.collection.querySelector<HTMLElement>('.close-btn')?.focus({ preventScroll: true }), 30);
  }

  /** The host's painted frames (data URLs) for the friend in the collection; null: no friend there. */
  setFriendFrames(f: FriendFrames | null): void {
    this.life.setFriend(f);
    if (this.ctrl.state.overlay === 'collection') this.renderCollection();
  }

  // ---------------------------------------------------------------------------
  // Rendering

  private onEvent(e: GameEvent): void {
    if (e.type === 'maze') {
      this.hideBubble(true);
      window.clearTimeout(this.hintTimer);
      this.hintBtn.classList.remove('hint-waiting');
    }
    // The badge ticks when the chest comes home, not at the solve.
    if (e.type === 'solved' && e.reward.firstFind) {
      this.badgeHold = true;
      this.renderBadge();
    }
    // A resize ends the reward journey in the solved maze (chest home, badge updated).
    if (e.type === 'layout') this.life.interrupt();
    if (e.type === 'state' || e.type === 'layout' || e.type === 'maze') this.render();
    if (e.type === 'announce') this.announce(e.text);
    if (e.type === 'hint-ready') {
      // Invisible until the arriving butterfly lands on this spot (renderer);
      // a fallback reveals it if the flight never happens.
      this.hintBtn.classList.add('hint-waiting');
      this.render();
      window.clearTimeout(this.hintTimer);
      this.hintTimer = window.setTimeout(() => this.hintLanded(), 4500);
    }
    if (e.type === 'collection-pulse') {
      this.badgeHold = false;
      this.renderBadge();
    }
  }

  private renderBadge(): void {
    const save = this.ctrl.store.get();
    let found = ALL_TREASURE_IDS.filter((t) => treasureHasArt(t) && (save.collection[t]?.count ?? 0) > 0).length;
    const reward = this.ctrl.state.reward;
    if (this.badgeHold && reward?.firstFind) found -= 1;
    this.badge.textContent = found > 0 ? String(found) : '';
    show(this.badge, found > 0);
  }

  render(): void {
    const s = this.ctrl.state;
    const lang = s.settings.lang;
    document.documentElement.lang = lang;
    // The tab says "Dino Mazes" in every language (owner, 16 Oct 2026); the sign keeps the local name.
    document.title = 'Dino Mazes';
    for (const { el, key, attr } of this.i18n) {
      const text = this.ctrl.tr(key);
      if (attr === 'text') el.textContent = text;
      else el.setAttribute(attr ?? 'aria-label', text);
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const screen = s.screen;

    // Screens
    const curtainsClosed = !s.loadError && ((screen === 'loading' && !!s.openingPlan) || (!!s.opening && !this.curtainsOpened));
    show(this.curtains, curtainsClosed || ['open', 'fade', 'travel'].some((k) => this.curtains.classList.contains(k)));
    show(this.loading, screen === 'loading' && (!s.openingPlan || s.loadError));
    for (const sp of this.spinners) sp.setReduced(s.reducedMotion);
    this.spinners[0]?.setActive(!this.loading.hidden && !s.loadError);
    this.spinners[1]?.setActive(!this.curtains.hidden && !s.opening && !s.awaitingTap && (!s.travel || this.curtains.classList.contains('slow')));
    show(this.startBtn, (s.awaitingTap || this.startBtn.classList.contains('letting-go')) && !s.loadError);
    this.curtains.classList.toggle('waiting', s.awaitingTap);
    // From here on the game draws the clearing itself (openingHill.ts); the page's copy is let go.
    if (s.awaitingTap && s.openingPlan === 'hill') this.curtains.querySelector<HTMLElement>('.curtain-backing')?.style.setProperty('display', 'none');
    show(this.loadError, s.loadError);
    show(this.loadingText, !s.loadError);
    show(this.openingSkip, !!s.opening);
    this.root.classList.toggle('opening', !!s.opening);
    show(this.welcome, screen === 'welcome');
    this.playLabel.textContent = this.ctrl.tr(s.canContinue ? 'continue' : 'play');
    // The card sinks away (180 ms) as its treasure hops into the maze; it never just blinks out.
    // On the way to another world the quest waits until the child has seen the place.
    const arriving = !!s.travel?.arriving;
    if (screen === 'intro' && !arriving) {
      window.clearTimeout(this.introLeaving);
      this.introLeaving = 0;
      this.intro.classList.remove('leaving');
      show(this.intro, true);
    } else if (!this.intro.hidden && !this.introLeaving && screen === 'play' && !s.reducedMotion) {
      this.intro.classList.add('leaving');
      this.introLeaving = window.setTimeout(() => {
        this.introLeaving = 0;
        this.intro.classList.remove('leaving');
        show(this.intro, this.ctrl.state.screen === 'intro');
      }, 200);
    } else if (!this.introLeaving) show(this.intro, false);
    const inGame = screen === 'play' || screen === 'reward';
    // The nests come with the first maze, or with the collection when a child opens it first.
    // In a maze they wait a moment, so the maze's own treasure loads first.
    if (s.overlay === 'collection') {
      hydrateArt(this.collection);
      void prefetchCollectionScene();
    } else if (inGame && !this.collectionArtTimer) {
      this.collectionArtTimer = window.setTimeout(() => {
        hydrateArt(this.collection);
        void prefetchCollectionScene();
      }, 3000);
    } else if (screen === 'welcome' && !this.sceneTimer) {
      // Only the board and its scene (no treasures): the first open from the menu is whole.
      this.sceneTimer = window.setTimeout(() => void prefetchCollectionScene(), 4000);
    }
    show(this.hud, inGame);
    show(this.surface, inGame);
    show(this.cluster, screen !== 'loading');
    const mazeScreen = screen === 'intro' || inGame;
    show(this.homeBtn, mazeScreen && !!s.layout);
    if (mazeScreen && s.layout) {
      place(this.homeBtn, s.layout.home);
      this.homeBtn.style.setProperty('--btn', `${s.layout.cluster.size}px`);
    }
    if (arriving && !inGame) this.hideBubble(true);
    if (screen !== this.shownScreen && !(arriving && screen === 'intro')) {
      this.shownScreen = screen;
      // The quest card is read aloud once the friend has stepped on stage.
      if (screen === 'intro') {
        window.clearTimeout(this.narrateTimer);
        this.narrateTimer = window.setTimeout(() => {
          if (this.ctrl.state.screen === 'intro') this.ctrl.narrateQuest();
        }, 900);
      }
      if (!inGame) this.hideBubble(true);
    }

    // Settings state (the only place for language and sound).
    const pressed = (btns: HTMLButtonElement[], i: number): void => btns.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    pressed(this.settingsLang, lang === 'pl' ? 0 : 1);
    pressed(this.settingsSound, s.settings.muted ? 1 : 0);
    pressed(this.settingsMusic, s.settings.music ? 0 : 1);
    pressed(this.settingsVoices, s.settings.voices ? 0 : 1);
    pressed(this.settingsMotion, s.settings.motion === 'system' ? 0 : 1);
    pressed(this.settingsFriendRuns, s.settings.friendRuns ? 0 : 1);
    show(this.easierRow, this.ctrl.canUseEasierMaze());
    show(this.restartRow, (screen === 'intro' || screen === 'play' || screen === 'reward') && !!s.session);
    this.root.classList.toggle('reduced-motion', s.reducedMotion);
    this.renderBadge();
    for (const b of this.castLayer.querySelectorAll<HTMLElement>('.cast-btn')) {
      const id = b.dataset['id'] as CharacterId | undefined;
      if (id) b.setAttribute('aria-label', CHARACTERS[id].name[lang]);
    }

    // Overlays
    const collectionShown = s.overlay === 'collection' || this.life.closing;
    show(this.collection, collectionShown);
    show(this.settings, s.overlay === 'settings');
    // While it folds away (the next maze already set up behind it) the board keeps its place.
    if (collectionShown && !this.life.closing) this.renderCollection();
    else if (!collectionShown) this.life.hidden();
    if (s.overlay) this.hideBubble(true);

    // Cluster: same size and place on every screen (top-right row of equal
    // round buttons); a column only where the side rail is too narrow.
    const L = s.layout;
    const spec = clusterSpec(vw, vh);
    this.cluster.classList.toggle('column', spec.direction === 'column');
    this.cluster.style.setProperty('--btn', `${spec.size}px`);
    this.cluster.style.setProperty('--cluster-gap', `${spec.gap}px`);
    this.cluster.style.top = `${spec.rect.y}px`;
    this.cluster.style.right = `${vw - (spec.rect.x + spec.rect.w)}px`;
    this.placeWelcomeCard();

    // Quest intro
    const session = s.session;
    if (session && (screen === 'intro' || inGame)) {
      this.introPrompt.textContent = this.ctrl.questPrompt();
      this.introTreasure.src = assetUrl(ASSETS.treasures[session.treasureId]?.image ?? '');
      this.introTreasureName.textContent = TREASURES[session.treasureId].name[lang];
      this.introRibbon.hidden = !session.special;
      this.goBtn.textContent = this.ctrl.tr('letsLook');
      const cardEl = this.intro.firstElementChild as HTMLElement;
      const cardRect = introCardRect(vw, vh, friendFrame(session.characterId));
      place(cardEl, cardRect);
      // Never let the treasure, the words or the button stick out of the card (short phones):
      // grow it around its middle, staying below the top bar and on the screen.
      const portrait = orientationOf(vw, vh) === 'portrait';
      const top = portrait ? clusterSpec(vw, vh).rect.y + clusterSpec(vw, vh).rect.h + 8 : 8;
      const need = Math.min(contentHeight(cardEl), vh - top - 8);
      if (need > cardRect.h + 1) {
        const y = Math.max(top, Math.min(cardRect.y - (need - cardRect.h) / 2, vh - need - 8));
        place(cardEl, { ...cardRect, y, h: need });
      }
      this.companionBtn.setAttribute('aria-label', this.ctrl.tr('talkTo', { name: CHARACTERS[session.characterId].name[lang] }));
    }

    // In-game controls
    if (inGame && L) {
      place(this.surface, L.boardArea);
      place(this.resetBtn, L.reset);
      place(this.hintBtn, L.hint);
      place(this.nextBtn, L.next);
      // "Nowy skarb" sits on the board's top edge, centred on the board (TRAILER_POLISH addendum §4).
      const br = bannerRect(L);
      place(this.banner, br);
      this.banner.classList.toggle('compact', br.h < 56);
      const playing = screen === 'play' && !s.celebrating;
      show(this.resetBtn, playing);
      show(this.hintBtn, playing && this.ctrl.hintAvailable());
      show(this.nextBtn, screen === 'reward');
      // Under the open collection it waits unseen in the same place (the collection has its own).
      this.nextBtn.classList.toggle('under-overlay', collectionShown);
      if (screen === 'reward') fitLabel(this.nextBtn, nextMinLeft(L, s.maze?.entrance.outside ?? null));
      show(this.skipLayer, s.celebrating);
      this.surface.classList.toggle('drawing', s.drawing);
      this.placeCompanion();
    }

    // Gentle rotate suggestion (never blocks play; hides itself after a while).
    // Only while drawing: the win banner takes its place above the maze.
    // Not on phones: their mazes follow the screen, so portrait is as good (16 Oct 2026).
    const wantRotate = screen === 'play' && !s.celebrating && orientationOf(vw, vh) === 'portrait' && !isPhone(vw, vh) && !this.rotateDismissed;
    if (wantRotate && this.rotateToast.hidden) {
      window.setTimeout(() => {
        this.rotateDismissed = true;
        this.render();
      }, 9000);
    }
    show(this.rotateToast, wantRotate);
    if (wantRotate && L) {
      // Between the butterfly's corner and the right-hand buttons; on a narrow
      // phone that gap is too small, so it sits just under the top bar instead.
      const left = L.hint.x + L.hint.w + 10;
      const room = Math.min(L.home.x, L.clusterRect.x) - 10 - left;
      const under = room < 240;
      this.rotateToast.style.left = `${under ? 12 : left}px`;
      this.rotateToast.style.top = under ? `${L.clusterRect.y + L.clusterRect.h + 10}px` : '';
      this.rotateToast.style.maxWidth = under ? `${vw - 24}px` : `${room}px`;
    }
  }

  private renderCollection(): void {
    const save = this.ctrl.store.get();
    const lang = this.ctrl.lang;
    const s = this.ctrl.state;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    this.collectionTitle.textContent = this.life.journeyTitle ?? this.ctrl.tr('myTreasures');
    // The friend at the lower left, "Kolejna przygoda" at the lower right (the
    // same rect as on the solved maze): the treasures keep clear of both.
    const next = s.screen === 'reward' && s.layout ? s.layout.next : null;
    // In a maze the host's place is kept from the first frame, before her painted frames arrive
    // (setFriendFrames, a moment into the maze), so the board never moves when she pops up.
    const host = s.session ? friendFrame(s.session.characterId) : this.life.friendFrame();
    let frame = collectionFrame(vw, vh, host, next);
    if (next) {
      // It may grow left up to the friend standing at the lower left; the board keeps clear of
      // the button as it really is (its label can be wider than its slot), measured unseen while
      // it still waits for the treasure to land, so the board never moves when it appears.
      const b = this.collectionNext;
      b.hidden = false;
      b.style.visibility = 'hidden';
      place(b, next);
      const fv = frame.friendVisible;
      fitLabel(b, fv ? fv.x + fv.w + 8 : 12);
      frame = collectionFrame(vw, vh, host, { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight });
      b.style.visibility = '';
    }
    this.life.showNext(!!next);
    const st = this.collection.style;
    st.setProperty('--pad-t', `${Math.round(frame.pad.top)}px`);
    st.setProperty('--pad-r', `${Math.round(frame.pad.right)}px`);
    st.setProperty('--pad-b', `${Math.round(frame.pad.bottom)}px`);
    st.setProperty('--pad-l', `${Math.round(frame.pad.left)}px`);
    this.life.placeFriend(frame.friend);
    // Classic: 4 + 3 beside Giganto's box in landscape, 3 per row in portrait;
    // Giganto's three stand in a column beside them, or in a row below.
    const landscape = vw >= vh;
    const n = this.classicSlots.children.length;
    // A landscape board that leaves a band below it for "Kolejna przygoda" (a phone) is wide and
    // low: two rows of six there, and Giganto's three side by side, keep the nests readable.
    const low = landscape && frame.pad.bottom > 0;
    this.collection.classList.toggle('low-board', low);
    // Twelve classic treasures: three rows of four in both orientations.
    gridSlots(this.classicSlots, low ? Math.ceil(n / 2) : landscape ? (n > 6 || this.gigantoSlots ? 4 : 3) : n >= 8 ? 4 : n > 6 || this.gigantoSlots ? 3 : 2);
    if (this.gigantoSlots) gridSlots(this.gigantoSlots, landscape && !low ? 1 : this.gigantoSlots.children.length);
    for (const slot of this.slots) {
      const count = save.collection[slot.id]?.count ?? 0;
      // The treasure on its way to its nest: the nest still looks empty until it lands.
      const found = count > 0 && !this.life.arriving(slot.id);
      slot.btn.classList.toggle('found', found);
      slot.name.textContent = found ? TREASURES[slot.id].name[lang] : '';
      slot.count.textContent = count > 1 ? `×${count}` : '';
      slot.btn.setAttribute(
        'aria-label',
        count > 0 ? `${TREASURES[slot.id].name[lang]}. ${this.ctrl.tr('foundTimes', { n: count })}` : this.ctrl.tr(slot.giganto ? 'withGiganto' : 'notFoundYet'),
      );
      slot.btn.setAttribute('aria-disabled', String(!count));
    }
  }

  private renderDebug(): void {
    if (!this.debug) return;
    const info = this.ctrl.debugInfo();
    this.debug.textContent = Object.entries(info)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\n');
  }
}

/**
 * Height a flex column needs for its children: their heights, its gaps, its
 * padding and its frame (scrollHeight misses what a centred column pushes out at
 * the top).
 */
function contentHeight(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  const kids = [...el.children].filter((k) => !(k as HTMLElement).hidden) as HTMLElement[];
  const gap = parseFloat(cs.rowGap) || 0;
  const inner = kids.reduce((n, k) => {
    const m = getComputedStyle(k);
    return n + k.offsetHeight + (parseFloat(m.marginTop) || 0) + (parseFloat(m.marginBottom) || 0);
  }, 0);
  const frame = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  return Math.ceil(inner + gap * Math.max(0, kids.length - 1) + frame);
}

/** The opening planned at boot (the UI is built after Controller.planOpening). */
function ctrlPlan(c: Controller): string | null {
  return c.state.openingPlan;
}

/** Giganto's three-toed footprint, the badge of his treasure box. */
const FOOTPRINT_SVG =
  '<svg viewBox="0 0 24 24" fill="currentColor"><ellipse cx="12" cy="17.2" rx="4.6" ry="4.9"/><ellipse cx="12" cy="6.4" rx="2.1" ry="4.6"/><ellipse cx="6.3" cy="9" rx="1.9" ry="4.2" transform="rotate(-28 6.3 9)"/><ellipse cx="17.7" cy="9" rx="1.9" ry="4.2" transform="rotate(28 17.7 9)"/></svg>';

/**
 * Lay out treasure slots in rows of `cols`, the last row centred: each slot
 * spans two half-columns, so a short last row can start half a slot in.
 */

function gridSlots(box: HTMLElement, cols: number): void {
  const kids = [...box.children] as HTMLElement[];
  const n = kids.length;
  const c = Math.max(1, Math.min(cols, n));
  const rows = Math.max(1, Math.ceil(n / c));
  box.style.gridTemplateColumns = `repeat(${2 * c}, minmax(0, 1fr))`;
  box.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  const lastStart = (rows - 1) * c;
  const lastCount = n - lastStart;
  kids.forEach((k, i) => {
    k.style.gridColumn = i === lastStart && lastCount < c ? `${c - lastCount + 1} / span 2` : 'span 2';
  });
}

/**
 * Fit a wooden button's label on one line (owner, 5 December 2026: button
 * labels never wrap). The box keeps its right and bottom edges and grows to
 * the left as far as `minLeft`; only when that is not enough does the label
 * get smaller than the stylesheet's size.
 */
function nextMinLeft(L: Layout, entrance: { x: number; y: number } | null): number {
  // It may grow left under the maze, never beside it (where the line can run)
  // and never over the entrance stub below the board.
  let min = L.next.y >= L.board.y + L.board.h ? 12 : L.board.x + L.board.w + 8;
  if (entrance) {
    const e = toScreen(L.transform, entrance);
    const half = L.corridorPx / 2 + 10;
    if (e.y + half > L.next.y && e.x < L.next.x) min = Math.max(min, e.x + half);
  }
  return min;
}

function fitLabel(btn: HTMLElement, minLeft: number): void {
  const label = btn.querySelector<HTMLElement>('.label');
  if (!label || btn.hidden) return;
  btn.style.fontSize = '';
  const right = btn.offsetLeft + btn.offsetWidth;
  const grow = (): void => {
    const box = btn.style.width;
    btn.style.width = 'max-content';
    const need = btn.offsetWidth;
    btn.style.width = box;
    if (need <= btn.offsetWidth) return;
    const left = Math.max(minLeft, right - need);
    btn.style.left = `${Math.round(left)}px`;
    btn.style.width = `${Math.round(right - left)}px`;
  };
  btn.classList.remove('tight');
  grow();
  // A short rail (a landscape phone): slimmer wooden ends leave the words more room.
  if (btn.offsetWidth < 200) {
    btn.classList.add('tight');
    grow();
  }
  const base = parseFloat(getComputedStyle(btn).fontSize) || 24;
  let size = base;
  const over = (): boolean => btn.scrollWidth > btn.clientWidth + 1 || label.scrollWidth > label.clientWidth + 1;
  for (let i = 0; i < 12 && over() && size > 13; i++) {
    size -= 1.5;
    btn.style.fontSize = `${size}px`;
  }
}

/**
 * A treasure's nest: the painted empty nest with its gold, relit copy on top
 * (shown once the treasure is in it) when A7 exists; until then a solid soft
 * ring (styles.css), never dashes.
 */
function nestFor(giganto: boolean): HTMLElement {
  const nests = TRAILER_ART.trailer?.nests;
  const gold = (giganto ? nests?.goldLarge : null) ?? nests?.gold;
  if (!nests?.empty || !gold) return h('span', { class: 'slot-nest', 'aria-hidden': 'true' });
  // Fetched during the first maze (hydrateArt), never before first play.
  const img = (cls: string, a: ArtRef): HTMLImageElement => h('img', { class: cls, 'data-src': assetUrl(a.image), alt: '', draggable: 'false' });
  return h('span', { class: 'slot-nest painted', 'aria-hidden': 'true' }, img('nest-empty', nests.empty), img('nest-gold', gold));
}

let collectionSceneReady: Promise<void> | null = null;
let collectionSceneDecoded = false;
/**
 * The board and the scene the collection stands in (CSS backgrounds, styles.css), fetched with the
 * nests so a first find opens onto them at once; only this screen's orientation of the scene.
 */
function prefetchCollectionScene(): Promise<void> {
  if (collectionSceneReady) return collectionSceneReady;
  const portrait = window.matchMedia('(orientation: portrait)').matches;
  const scene = portrait ? (ASSETS.backgrounds.collectionPortrait ?? ASSETS.backgrounds.collection) : ASSETS.backgrounds.collection;
  const decoded = [ASSETS.ui['collection-board'], scene].map((a) => {
    if (!a) return Promise.resolve();
    const img = new Image();
    img.src = assetUrl(a.image);
    // A failed image opens the board anyway (without its art), never blocks it.
    return img.decode().catch(() => undefined);
  });
  collectionSceneReady = Promise.all(decoded).then(() => {
    collectionSceneDecoded = true;
  });
  return collectionSceneReady;
}

/** Give deferred images (data-src) their real source: once, after the first maze is on screen or the collection opens. */
function hydrateArt(root: HTMLElement): void {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-src]')) {
    img.src = img.dataset['src'] ?? '';
    img.removeAttribute('data-src');
  }
}
