/**
 * The film between two places: Giganto walks on, whole and in the light of the place he is in, and
 * the child keeps pace beside him (docs/TRAILER_POLISH.md decision 22). A scene of its own over the
 * live one, which already shows where he leads; at the end this one goes and the place is there.
 *
 * Everything on screen is a function of one clock (`at`), so any moment can be drawn on its own and a
 * tap can end it anywhere. What is where and when: giantRoute.ts.
 */
import Phaser from 'phaser';
import { assetUrl } from './assets';
import { GiantCover } from './giantCover';
import { GiantFigure, GiantSkin, type Figure } from './giantFigure';
import { dipAt, GiantGround } from './giantGround';
import { beatsFor, cameraFor, eyeTime, FIGURE, framing, groundAt, groundDepth, HORIZON, lowestSeen, padAt, plantAt, routeFor, standing, STEPS, STILL, stripOf, walkOrigin, walkTime, type Beats, type Ground, type Layer, type Plant, type Route, type Shot } from './giantRoute';
import { chance, GiantStep } from './giantStep';
import { along, gaitFor, type Gait, type GiantPose } from './giantWalk';
import { clamp, GiantWash } from './giantWash';
import { addPicture, inTime, letGo, loadImage, unpacked } from './worldKit';
import type { WorldId } from './worlds';

export interface PassageArt {
  route: Route;
  skin: GiantSkin;
  images: Record<string, HTMLImageElement | ImageBitmap>;
}

export interface PassageCues {
  /** His k-th foot is down. */
  step(k: number): void;
  /** The water gives way to the live place, which is in full view so many ms from now. */
  landing(ms: number): void;
  end(): void;
}

/** What moves his skin is the same in every film: found once, from the first of his mazes on, and kept. */
let skinned: Promise<GiantSkin | null> | null = null;
/** ms of one slice of the search, and between two: a finger that draws meanwhile never feels it. */
const SLICE = { ms: 4, every: 30 } as const;

function loadSkin(): Promise<GiantSkin | null> {
  skinned ??= inTime(fetch(assetUrl(FIGURE)).then(async (r) => (r.ok ? new GiantSkin((await r.json()) as Figure) : null))).then((skin) => {
    const slice = (): void => {
      skin?.work(SLICE.ms);
      if (skin && !skin.ready) window.setTimeout(slice, SLICE.every);
    };
    slice();
    if (!skin) skinned = null;
    return skin;
  });
  return skinned;
}

interface Way {
  route: Route;
  art: Promise<PassageArt | null>;
  /** All of it is fetched; what is left is to unpack it. */
  here: boolean;
}

/** The one way whose pictures are kept: asking for another lets go of these. */
let kept: Way | null = null;

/** The film between two places with all its pictures; null when there is none, or they are not to be had now (asked again, they are fetched again). */
export function loadPassage(from: WorldId, to: WorldId): Promise<PassageArt | null> {
  const route = routeFor(from, to);
  if (!route) return Promise.resolve(null);
  if (kept?.route !== route) {
    const files = Object.entries(route.images).map(([name, path]) => [name, loadImage(assetUrl(path))] as const);
    const images = Promise.all(files.map(async ([name, file]) => [name, await file.then((img) => img && unpacked(img, true))] as const));
    const way: Way = {
      route,
      here: false,
      art: Promise.all([loadSkin(), images]).then(([skin, all]) => {
        if (skin && all.every(([, img]) => img)) return { route, skin, images: Object.fromEntries(all) as PassageArt['images'] };
        if (kept === way) kept = null;
        for (const [, img] of all) letGo(img);
        return null;
      }),
    };
    void Promise.all([loadSkin(), ...files.map(([, file]) => file)]).then((all) => void (way.here = all.every(Boolean)));
    releasePassages();
    kept = way;
  }
  return kept.art;
}

/** The way asked for last is fetched, unpacked or not. */
export const passageHere = (): boolean => !!kept?.here;

/** Let go of the way that is kept; `playing`: these pictures belong to a film now. */
export function releasePassages(playing: PassageArt | null = null): void {
  void kept?.art.then((art) => art && art !== playing && Object.values(art.images).forEach(letGo));
  kept = null;
}

const KEY = 'passage-';
const mix = (a: number, b: number, u: number): number => {
  let out = 0;
  for (const s of [16, 8, 0]) out |= Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * u) << s;
  return out;
};
/** The colour of these keys, [ms, 0xrrggbb], at one moment. */
const colourAt = (keys: ReadonlyArray<readonly [number, number]>, at: number): number => {
  const i = keys.findLastIndex(([ms]) => at >= ms);
  const [a, b] = [keys[Math.max(0, i)]!, keys[Math.min(keys.length - 1, i + 1)]!];
  return mix(a[1], b[1], b[0] > a[0] ? clamp((at - a[0]) / (b[0] - a[0])) : 1);
};

function painted(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) paint(g);
  return c;
}

function glow(stops: Array<[number, string]>): HTMLCanvasElement {
  return painted(128, 128, (g) => {
    const s = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, color] of stops) s.addColorStop(at, color);
    g.fillStyle = s;
    g.fillRect(0, 0, 128, 128);
  });
}

/** Light and rings: too soft to need a picture of their own. */
const DRAWN: Readonly<Record<string, () => HTMLCanvasElement>> = {
  dusk: () => glow([[0, 'rgba(255,255,255,0)'], [0.4, 'rgba(255,255,255,.06)'], [1, 'rgba(255,255,255,1)']]),
  glint: () => glow([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,240,.75)'], [0.5, 'rgba(255,250,220,.14)'], [1, 'rgba(255,250,220,0)']]),
  ring: () => glow([[0, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0)'], [0.8, 'rgba(24,120,130,.35)'], [0.87, 'rgba(255,255,255,.95)'], [0.93, 'rgba(190,245,245,.5)'], [1, 'rgba(255,255,255,0)']]),
};

export class PassageScene extends Phaser.Scene {
  private readonly art: PassageArt;
  private readonly cues: PassageCues;
  private readonly still: boolean;
  private readonly hour: number;
  private figure!: GiantFigure;
  private under!: GiantGround;
  private grounds: Array<{ of: Ground; rows: number[]; mesh: Phaser.GameObjects.Mesh2D }> = [];
  private pictures: Array<{ of: Layer; image: Phaser.GameObjects.Image }> = [];
  /** The close plants; `place`: where they stand on this screen. */
  private plants: Array<{ of: Plant; place: { x: number; y: number; w: number }; image: Phaser.GameObjects.Image }> = [];
  private beams: Phaser.GameObjects.Image[] = [];
  private glints: Phaser.GameObjects.Image[] = [];
  private lastStep!: GiantStep;
  private dusk!: Phaser.GameObjects.Image;
  /** What covers it all at the end. */
  private wash!: GiantWash | GiantCover;
  private gait!: Gait;
  private beats!: Beats;
  private shot!: (p: number) => Shot;
  private shaded!: (p: number) => number;
  /** The lowest height this screen sees. */
  private lowest = 0;
  /** All that goes when the water covers it. */
  private film: Array<Phaser.GameObjects.GameObject & { setVisible(on: boolean): unknown }> = [];
  private steps = 0;
  private landed = false;
  /** ms since the leaves began to part. */
  at = 0;
  /** Drawn at this moment and no other; null: the clock runs. */
  held: number | null = 0;
  pose!: GiantPose;

  /** `still`: one picture of him, for a child whose device asks for little motion; `hour`: the light the live place is in, 0xrrggbb. */
  constructor(art: PassageArt, cues: PassageCues, still = false, hour = 0xffffff) {
    super({ key: 'passage' });
    this.art = art;
    this.cues = cues;
    this.still = still;
    this.hour = hour;
  }

  create(): void {
    const { route, skin, images } = this.art;
    const { rig } = skin.figure;
    // Before the first of them: whatever fails from here on, none stays on the GPU.
    this.events.once('destroy', () => this.forget([...Object.keys(images), ...Object.keys(DRAWN)]));
    for (const [name, img] of Object.entries(images)) this.keep(name, img);
    for (const [name, draw] of Object.entries(DRAWN)) addPicture(this.textures, KEY + name, draw());
    this.gait = gaitFor(rig);
    this.beats = beatsFor(this.gait);

    this.shaded = along(route.under);
    const { width, height } = this.scale.gameSize;
    this.shot = cameraFor(rig, this.gait, width / height);
    const key = (name: string): string => KEY + name;

    const picture = (of: Layer): void => {
      this.pictures.push({ of, image: this.add.image(0, 0, KEY + of.name).setOrigin(of.front ? 0.5 : 0, 1).setFlipX(!!of.flip).setTint(of.tint ?? 0xffffff) });
    };
    const lit = (key: string): Phaser.GameObjects.Image => this.add.image(0, 0, KEY + key).setBlendMode(Phaser.BlendModes.ADD);
    route.layers.filter((l) => l.depth <= HORIZON).forEach(picture);
    this.grounds = route.ground.map((of) => this.groundMesh(of));
    this.glints = Array.from({ length: route.glints ? 18 : 0 }, () => lit('glint'));
    route.layers.filter((l) => l.depth > HORIZON && !l.front).forEach(picture);
    // His world begins some steps before this one's x 0.
    const from = -walkOrigin(this.gait);
    this.beams = route.beams.map((b) => lit('beams').setOrigin(0).setFlipX(!!b.flip));
    this.under = new GiantGround(this, rig, (x) => x + from > route.prints[0] && x + from < route.prints[1], from);
    const rings = Array.from({ length: route.into === 'water' ? 4 : 0 }, () => this.add.image(0, 0, KEY + 'ring'));
    this.figure = new GiantFigure(this, KEY + 'giant', skin);
    this.figure.mesh.setX(this.figure.mesh.x + from);
    this.lastStep = new GiantStep(this, key, route.into, rings);
    route.layers.filter((l) => l.front).forEach(picture);
    this.plants = standing(route.plants, this.shot, width / height, this.beats.swell).map((of) => ({ of, place: { x: 0, y: 0, w: 0 }, image: this.add.image(0, 0, KEY + of.name).setOrigin(0.5, 1).setFlipX(!!of.flip).setTint(of.tint ?? 0xffffff) }));
    this.dusk = this.add.image(0, 0, KEY + 'dusk').setTint(route.shade);
    this.film = [...this.children.list] as typeof this.film;
    this.wash = 'pieces' in route.lands ? new GiantCover(this, key, route.lands, width, height, this.hour) : new GiantWash(this, key('water'), key('foam'), route.lands);
    this.aim();
    this.draw();
  }

  private keep(name: string, img: TexImageSource): void {
    if (!this.textures.exists(KEY + name)) addPicture(this.textures, KEY + name, img);
    // It is on the GPU now, and once is enough: the film is over in seconds.
    letGo(img);
  }

  private forget(names: string[]): void {
    for (const name of names) if (this.textures.exists(KEY + name)) this.textures.remove(KEY + name);
  }

  /** The leaves begin to part. */
  start(): void {
    this.held = null;
  }

  /** On to the live place, from wherever he is: the water comes now. */
  skip(): void {
    const { beats, at } = this;
    if (this.still) this.at = Math.max(at, STILL.ms);
    else if (at < beats.swell) this.beats = { ...beats, contacts: beats.contacts.filter((c) => c <= at), swell: at, covered: at + 340, end: at + 800 };
  }

  /** At once, for a screen that has changed its shape. */
  finish(): void {
    if (!this.landed) this.cues.landing(0);
    this.landed = true;
    this.cues.end();
  }

  private aim(): void {
    const { width, height } = this.scale.gameSize;
    const { rig } = this.art.skin.figure;
    const aspect = width / height;
    const { wide, floor } = framing(rig, aspect);
    // As far down as this screen ever sees, and the dip of a step.
    this.lowest = lowestSeen(this.shot, this.beats.end, aspect) + 40;
    for (const { of, image } of this.pictures) {
      const k = of.fills ? Math.max(1, (1.06 * wide + 1600 * of.depth) / of.w) : 1;
      image.setDisplaySize(k * of.w, k * of.h);
      // What only a tall screen sees is not drawn on the others.
      if (of.high) image.setAlpha((wide / aspect) * floor < -of.y - of.h ? 0 : 1);
    }
    for (const p of this.plants) {
      p.place = plantAt(p.of, this.shot(p.of.at), aspect, p.image.height / p.image.width);
      p.image.setScale(p.place.w / p.image.width);
    }
    this.art.route.beams.forEach((b, i) => this.beams[i]!.setScale(b.w / this.beams[i]!.width));
  }

  override update(_now: number, delta: number): void {
    // A frame that took long (or a hidden tab) never throws him ahead.
    this.at = this.held ?? this.at + Math.min(delta, 50);
    this.draw();
    if (this.held !== null) return;
    const { contacts } = this.beats;
    const [covered, end] = this.still ? [STILL.ms, STILL.ms + STILL.fade] : [this.beats.covered, this.beats.end];
    while (!this.still && this.steps < contacts.length && this.at >= contacts[this.steps]!) this.cues.step(this.steps++);
    if (!this.landed && this.at >= covered) {
      this.landed = true;
      if (!this.still) {
        // Nothing but the cover is drawn from here: his pictures make room for the friend's.
        for (const o of this.film) o.destroy();
        this.film = [];
        const { lands } = this.art.route;
        const stay = 'pieces' in lands ? [lands.sheet, ...lands.pieces] : ['water', 'foam'];
        this.forget([...Object.keys(this.art.images).filter((name) => !stay.includes(name)), ...Object.keys(DRAWN)]);
      }
      this.cues.landing(end - covered);
    }
    if (this.at >= end) this.cues.end();
  }

  /** The ground as the eye has it (`groundDepth`): each row of its mesh slides at its own speed. */
  private groundMesh(of: Ground): { of: Ground; rows: number[]; mesh: Phaser.GameObjects.Mesh2D } {
    const [back, front] = stripOf(this.art.skin.figure.rig);
    const near = of.y + of.h - front;
    const rows = [of.y, back, ...Array.from({ length: 9 }, (_, i) => front + (near * i) / 8)];
    const v = rows.flatMap((r) => [0, 1].flatMap((c) => [0, r, c, 1 - (r - of.y) / of.h]));
    const tri = rows.slice(1).flatMap((_, r) => [2 * r, 2 * r + 1, 2 * r + 2, 0, 2 * r + 1, 2 * r + 2, 2 * r + 3, 0]);
    const mesh = this.add.mesh2d(0, 0, KEY + of.name, v, tri);
    mesh.indicesOrdered = tri;
    mesh.useOrderedIndices = true;
    return { of, rows, mesh };
  }

  private draw(): void {
    const { route, skin } = this.art;
    const { rig } = skin.figure;
    const { gait, beats } = this;
    const at = this.still ? STILL.at : this.at;
    const cam = this.cameras.main;
    const { width: W, height: H } = this.scale.gameSize;
    const { x, y, w } = this.shot(at);
    const h = (w * H) / W;
    if (this.still) cam.setAlpha(1 - clamp((this.at - STILL.ms) / STILL.fade));
    const last = beats.contacts.findLast((c) => at >= c);
    cam.setZoom(W / w);
    cam.centerOn(x, y - (last === undefined ? 0 : dipAt(at - last)) * (w / this.scale.displaySize.width));
    // All is water: what the ring opens on is the live place under this scene.
    const over = !this.still && at >= beats.covered;
    cam.setBackgroundColor(over ? 'rgba(0,0,0,0)' : colourAt(route.sky, at));
    for (const o of this.film) o.setVisible(!over);
    if (!this.still) this.wash.draw(at, beats, x - w / 2, y - h / 2, w / W, W, H);
    if (over) return;

    const t = walkTime(gait, at);
    this.pose = this.figure.draw(gait, t, eyeTime(gait, at));
    this.under.draw(gait, t, this.pose);
    const since = last === undefined ? -1 : at - last;
    const pad = padAt(rig, gait, Math.max(0, beats.contacts.findLastIndex((c) => at >= c))).x + 96;
    for (const { of, image } of this.pictures) {
      image.setPosition(of.x + (of.front ? of.w / 2 : 0) + x * (1 - of.depth), of.y + of.h);
      if (of.comes) image.setAlpha(clamp((at - of.comes[0]) / (of.comes[1] - of.comes[0])));
      if (!of.front) continue;
      // Pressed down and out as the foot lands beside it, and it swings back.
      const mid = of.x + of.w / 2;
      const near = since < 0 ? 0 : Math.exp(-(((mid - pad) / 330) ** 2));
      const swing = 17 * near * Math.sin(Math.min(since / 80, Math.PI / 2)) * Math.exp(-since / 420) * Math.cos(since / 150);
      image.setAngle((mid > pad ? swing : -swing) + 1.4 * Math.sin(at / 520 + mid));
    }
    for (const { of, place, image } of this.plants) {
      image.setPosition(place.x + place.w / 2 + x * (1 - of.depth), Math.max(place.y + image.displayHeight, y + h / 2)).setAngle(of.sways * Math.sin(at / 900 + of.across * 9));
    }
    for (const { of, rows, mesh } of this.grounds) {
      for (const [i, r] of rows.entries()) {
        const low = groundAt(route, rig, this.lowest, r);
        const slides = (x - route.seen) * (1 - groundDepth(route, rig, low));
        for (const c of [0, 1]) {
          mesh.vertices[(2 * i + c) * 4] = of.x + c * of.w + slides;
          mesh.vertices[(2 * i + c) * 4 + 1] = low;
        }
      }
    }
    this.light(at, x, y, w, h);
    const into = beats.contacts[STEPS - 1];
    this.lastStep.draw(into === undefined ? -1 : at - into, padAt(rig, gait, STEPS - 1));
  }

  /** Dusk and sunbeams under the trees, and the open sky after them. */
  private light(at: number, x: number, y: number, w: number, h: number): void {
    const { route, skin } = this.art;
    const { light, glints } = route;
    (this.figure.mesh as unknown as { tint: number }).tint = colourAt(light, at);
    const under = this.shaded(at);
    this.dusk.setPosition(x, y).setDisplaySize(1.5 * w, 1.5 * h).setAlpha(0.34 * under);
    for (const [n, o] of route.beams.entries()) {
      this.beams[n]!.setPosition(o.x + x * (1 - o.depth), o.y).setAlpha(o.much * under * (0.86 + 0.14 * Math.sin(at / 700 + 2 * n)));
    }
    for (const [n, q] of this.glints.entries()) {
      const gy = route.ground[0]!.y * (0.12 + 0.82 * chance(n + 3));
      const d = groundDepth(route, skin.figure.rig, gy);
      const s = Math.max(0, Math.sin(at / (260 + 240 * chance(n + 40)) + 7 * chance(n + 80))) ** 8;
      q.setPosition(glints![0] + (glints![1] - glints![0]) * chance(n) + (x - route.seen) * (1 - d), gy).setDisplaySize(90 * d + 26, (90 * d + 26) * 0.42).setAlpha(0.9 * s);
    }
  }
}
