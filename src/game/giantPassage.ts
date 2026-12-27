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
import { GiantFigure, type Figure } from './giantFigure';
import { dipAt, GiantGround } from './giantGround';
import { beatsFor, cameraFor, eyeTime, FIGURE, framing, groundAt, groundDepth, HORIZON, lowestSeen, padAt, routeFor, SOFT, plantAt, STEPS, STILL, stripOf, walkOrigin, walkTime, type Beats, type Ground, type Layer, type Plant, type Route, type Shot } from './giantRoute';
import { gaitFor, type Gait, type GiantPose } from './giantWalk';
import { GiantWash } from './giantWash';
import type { WorldId } from './worlds';

export interface PassageArt {
  route: Route;
  figure: Figure;
  images: Record<string, HTMLImageElement>;
}

export interface PassageCues {
  /** His k-th foot is down. */
  step(k: number): void;
  /** The water gives way to the live place, which is in full view so many ms from now. */
  landing(ms: number): void;
  end(): void;
}

/** Decoded, so the first frame of the film never waits for it; null when it cannot be had. */
async function picture(src: string): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img, () => null);
}

const kept = new Map<Route, Promise<PassageArt | null>>();

/** The film between two places with all its pictures; null when there is none, or they are not to be had now (asked again, they are fetched again). */
export function loadPassage(from: WorldId, to: WorldId): Promise<PassageArt | null> {
  const route = routeFor(from, to);
  if (!route) return Promise.resolve(null);
  let p = kept.get(route);
  if (!p) {
    const figure = fetch(assetUrl(FIGURE)).then((r) => (r.ok ? (r.json() as Promise<Figure>) : null), () => null);
    const images = Promise.all(Object.entries(route.images).map(async ([name, path]) => [name, await picture(assetUrl(path))] as const));
    p = Promise.all([figure, images]).then(([fig, all]) => {
      if (fig && all.every(([, img]) => img)) return { route, figure: fig, images: Object.fromEntries(all) as PassageArt['images'] };
      kept.delete(route);
      return null;
    });
    kept.set(route, p);
  }
  return p;
}

export const releasePassages = (): void => kept.clear();

const KEY = 'passage-';
const clamp = (u: number): number => Math.min(1, Math.max(0, u));
const smooth = (u: number): number => clamp(u) ** 2 * (3 - 2 * clamp(u));
const mix = (a: number, b: number, u: number): number => {
  let out = 0;
  for (const s of [16, 8, 0]) out |= Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * u) << s;
  return out;
};
/** The same numbers in every film. */
const chance = (i: number): number => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;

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
  dusk: () => glow([[0, 'rgba(10,46,30,0)'], [0.4, 'rgba(10,46,30,.06)'], [1, 'rgba(6,34,24,1)']]),
  glint: () => glow([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,240,.75)'], [0.5, 'rgba(255,250,220,.14)'], [1, 'rgba(255,250,220,0)']]),
  ring: () => glow([[0, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0)'], [0.8, 'rgba(24,120,130,.35)'], [0.87, 'rgba(255,255,255,.95)'], [0.93, 'rgba(190,245,245,.5)'], [1, 'rgba(255,255,255,0)']]),
};

export class PassageScene extends Phaser.Scene {
  private readonly art: PassageArt;
  private readonly cues: PassageCues;
  private readonly still: boolean;
  private figure!: GiantFigure;
  private under!: GiantGround;
  private grounds: Array<{ of: Ground; rows: number[]; mesh: Phaser.GameObjects.Mesh2D }> = [];
  private pictures: Array<{ of: Layer; image: Phaser.GameObjects.Image }> = [];
  /** The close plants; `place`: where they stand on this screen. */
  private plants: Array<{ of: Plant; place: { x: number; y: number; w: number }; image: Phaser.GameObjects.Image }> = [];
  private beams: Phaser.GameObjects.Image[] = [];
  private glints: Phaser.GameObjects.Image[] = [];
  private rings: Phaser.GameObjects.Image[] = [];
  private crown!: Phaser.GameObjects.Image;
  private drops!: Phaser.GameObjects.Graphics;
  private dusk!: Phaser.GameObjects.Image;
  private wash!: GiantWash;
  private gait!: Gait;
  private beats!: Beats;
  private shot!: (p: number) => Shot;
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

  /** `still`: one picture of him, for a child whose device asks for little motion. */
  constructor(art: PassageArt, cues: PassageCues, still = false) {
    super({ key: 'passage' });
    this.art = art;
    this.cues = cues;
    this.still = still;
  }

  create(): void {
    const { route, figure, images } = this.art;
    const { rig } = figure;
    for (const [name, img] of Object.entries(images)) this.keep(name, img);
    for (const [name, draw] of Object.entries(DRAWN)) this.textures.addCanvas(KEY + name, draw());
    this.gait = gaitFor(rig);
    this.beats = beatsFor(this.gait);

    const picture = (of: Layer): void => {
      this.pictures.push({ of, image: this.add.image(0, 0, KEY + of.name).setOrigin(0, 1).setFlipX(!!of.flip) });
    };
    const lit = (key: string): Phaser.GameObjects.Image => this.add.image(0, 0, KEY + key).setBlendMode(Phaser.BlendModes.ADD);
    route.layers.filter((l) => l.depth <= HORIZON).forEach(picture);
    this.grounds = route.ground.map((of) => this.groundMesh(of));
    this.glints = Array.from({ length: 18 }, () => lit('glint'));
    route.layers.filter((l) => l.depth > HORIZON).forEach(picture);
    // His world begins some steps before this one's x 0.
    const from = -walkOrigin(this.gait);
    this.beams = route.beams.map(() => lit('beams').setOrigin(0));
    this.under = new GiantGround(this, rig, (x) => x + from < route.shore, from);
    this.rings = Array.from({ length: 4 }, () => this.add.image(0, 0, KEY + 'ring'));
    this.figure = new GiantFigure(this, KEY + 'giant', figure);
    this.figure.mesh.setX(this.figure.mesh.x + from);
    this.crown = this.add.image(0, 0, KEY + 'splash').setOrigin(0.5, 0.86);
    this.drops = this.add.graphics();
    this.plants = route.plants.map((of) => ({ of, place: { x: 0, y: 0, w: 0 }, image: this.add.image(0, 0, KEY + of.name).setOrigin(0.5, 1).setFlipX(!!of.flip) }));
    this.dusk = this.add.image(0, 0, KEY + 'dusk');
    this.film = [...this.children.list] as typeof this.film;
    this.wash = new GiantWash(this, KEY + 'water', KEY + 'foam', route.lands);
    this.aim();
    this.draw();
    this.events.once('destroy', () => this.forget([...Object.keys(images), ...Object.keys(DRAWN)]));
  }

  private keep(name: string, img: HTMLImageElement): void {
    const k = SOFT[name];
    if (this.textures.exists(KEY + name)) return;
    if (k) this.textures.addCanvas(KEY + name, painted(img.width * k, img.height * k, (g) => g.drawImage(img, 0, 0, img.width * k, img.height * k)));
    else this.textures.addImage(KEY + name, img);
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
    const { rig } = this.art.figure;
    const aspect = width / height;
    const { wide, floor } = framing(rig, aspect);
    this.shot = cameraFor(rig, this.gait, aspect);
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
        // Nothing but water is drawn from here: his pictures make room for the friend's.
        for (const o of this.film) o.destroy();
        this.film = [];
        this.forget([...Object.keys(this.art.images).filter((name) => name !== 'water' && name !== 'foam'), ...Object.keys(DRAWN)]);
      }
      this.cues.landing(end - covered);
    }
    if (this.at >= end) this.cues.end();
  }

  /** The ground as the eye has it (`groundDepth`): each row of its mesh slides at its own speed. */
  private groundMesh(of: Ground): { of: Ground; rows: number[]; mesh: Phaser.GameObjects.Mesh2D } {
    const [back, front] = stripOf(this.art.figure.rig);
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
    const { route, figure } = this.art;
    const { rig } = figure;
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
    cam.setBackgroundColor(over ? 'rgba(0,0,0,0)' : route.sky);
    for (const o of this.film) o.setVisible(!over);
    if (!this.still) this.wash.draw(at, beats, x - w / 2, y - h / 2, w / W, W, H);
    if (over) return;

    const t = walkTime(gait, at);
    this.pose = this.figure.draw(gait, t, eyeTime(gait, at));
    this.under.draw(gait, t, this.pose);
    for (const { of, image } of this.pictures) image.setPosition(of.x + x * (1 - of.depth), of.y + of.h);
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
    const wet = beats.contacts[STEPS - 1];
    this.splash(wet === undefined ? -1 : at - wet, padAt(rig, gait, STEPS - 1));
  }

  /** Dusk and sunbeams under the trees, and the open sky after them. */
  private light(at: number, x: number, y: number, w: number, h: number): void {
    const { route, figure } = this.art;
    const { light, clears } = route;
    const i = light.findLastIndex(([ms]) => at >= ms);
    const [a, b] = [light[Math.max(0, i)]!, light[Math.min(light.length - 1, i + 1)]!];
    (this.figure.mesh as unknown as { tint: number }).tint = mix(a[1], b[1], b[0] > a[0] ? (at - a[0]) / (b[0] - a[0]) : 1);
    const under = 1 - smooth((at - 0.3 * clears) / (0.7 * clears));
    this.dusk.setPosition(x, y).setDisplaySize(1.5 * w, 1.5 * h).setAlpha(0.34 * under);
    for (const [n, o] of route.beams.entries()) {
      this.beams[n]!.setPosition(o.x + x * (1 - o.depth), o.y).setAlpha(o.much * under * (0.86 + 0.14 * Math.sin(at / 700 + 2 * n)));
    }
    for (const [n, q] of this.glints.entries()) {
      const gy = route.ground[0]!.y * (0.12 + 0.82 * chance(n + 3));
      const d = groundDepth(route, figure.rig, gy);
      const s = Math.max(0, Math.sin(at / (260 + 240 * chance(n + 40)) + 7 * chance(n + 80))) ** 8;
      q.setPosition(route.shore + 140 + 2300 * chance(n) + (x - route.seen) * (1 - d), gy).setDisplaySize(90 * d + 26, (90 * d + 26) * 0.42).setAlpha(0.9 * s);
    }
  }

  /** An inch of water under tons of him: it is pressed out in a low crown, a few drops fly, rings run away. */
  private splash(since: number, pad: { x: number; y: number }): void {
    const g = this.drops.clear();
    const on = since >= 0;
    this.crown.setVisible(on);
    for (const r of this.rings) r.setVisible(on);
    if (!on) return;
    const mid = pad.x + 96;
    // Up in 130 ms, then it sinks back and only a lip of foam stays round the claws.
    const up = since < 130 ? Math.sin((since / 130) * (Math.PI / 2)) : 0.34 + 0.66 * (1 - smooth((since - 130) / 420));
    const out = 1 - (1 - clamp(since / 520)) ** 3;
    this.crown.setPosition(mid, pad.y + 16).setDisplaySize(330 + 130 * out, 190 * up).setAlpha(0.96 - 0.4 * smooth((since - 260) / 600));
    for (const [n, r] of this.rings.entries()) {
      const u = (since - n * 170) / 1150;
      const wide = 260 + 1500 * (1 - (1 - clamp(u)) ** 1.8);
      const a = u <= 0 || u >= 1 ? 0 : 0.75 * (1 - u) ** 1.4;
      // They run out into the lagoon and die on the sand (the corners: far left, far right, near left, near right).
      r.setPosition(mid, pad.y + 10).setDisplaySize(wide, wide * 0.17).setAlpha(0.3 * a, a, 0, 0.8 * a);
    }
    for (let i = 0; i < 11; i++) {
      const [a, b] = [chance(i + 11), chance(i + 31)];
      const s = since / 1000 - 0.03 * b;
      const y = pad.y - 10 - (330 + 330 * b) * s + 1500 * s * s;
      if (s <= 0 || y > pad.y + 14) continue;
      const x = mid - 150 + 300 * a + (a - 0.5) * 560 * s;
      const r = 3.2 + 5 * chance(i + 51);
      g.fillStyle(0x8fe0e6, 0.75).fillCircle(x, y, r).fillStyle(0xffffff, 0.95).fillCircle(x - 0.3 * r, y - 0.32 * r, 0.42 * r);
    }
  }
}
