/**
 * The calm life of the first screen's place (firstPlace.ts): the water falls, thin mist hangs at its
 * foot, and every few seconds one small thing happens somewhere quiet: the light glints on the pond,
 * or the hummingbird sips (the page's, ui/signDressing.ts). One at a time, never by a face or by
 * "Graj", and none of it with reduced motion.
 */
import Phaser from 'phaser';
import type { FallsPicture } from './assets';
import type { Rect } from '../platform/layout';

/** Light running down the painted water. The falls are the only light blue or white where this is drawn. */
const FALLING = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uPicture;
uniform vec2 uSize;
uniform vec4 uWater;
uniform float uTime;
varying vec2 outTexCoord;
float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec2 p = vec2(outTexCoord.x, 1.0 - outTexCoord.y) * uSize;
  vec2 q = (p - uWater.xy) / uWater.zw;
  vec3 c = texture2D(uPicture, outTexCoord).rgb;
  float water = smoothstep(0.66, 0.84, c.b) * smoothstep(-0.16, -0.04, c.b - c.g);
  water *= smoothstep(0.02, 0.12, q.y) * (1.0 - smoothstep(0.8, 0.97, q.y));
  float across = p.x - 0.24 * p.y;
  float slow = noise(vec2(across / 11.0, p.y / 74.0 - uTime * 1.15));
  float quick = noise(vec2(across / 5.0 + 40.0, p.y / 46.0 - uTime * 2.3));
  // Light goes over the paint, and the furrows between take a little of it away.
  float light = water * (smoothstep(0.52, 0.9, slow) * 0.34 + smoothstep(0.6, 0.95, quick) * 0.26);
  float dark = water * smoothstep(0.52, 0.12, slow) * 0.16 * (1.0 - light);
  gl_FragColor = vec4(vec3(1.0) * light + vec3(0.27, 0.7, 0.9) * dark, light + dark);
}`;

/** Between two small things (ms). */
const PAUSE = [4200, 7600] as const;
const GLINT_MS = 1700;
/** How often one of them is the bird's: every third. */
const SIP_EVERY = 3;

export interface FallsLifeHost {
  scene: Phaser.Scene;
  /** The friends' faces and the button: nothing glints there. */
  keepClear(): Rect[];
  /** Something else has the child's eye (the opening, a greeting, an open panel). */
  busy(): boolean;
  /** The hummingbird drinks. */
  sip(): void;
}

export class FallsLife {
  /** Null without WebGL: the painted falls stand still. */
  private readonly water: Phaser.GameObjects.Shader | null;
  private readonly mist: Phaser.GameObjects.Image[];
  private readonly glint: Phaser.GameObjects.Image;
  private art: FallsPicture | null = null;
  private next = 0;
  private count = 0;
  /** The glint on the pond: since when, and where on the picture. */
  private shine: { t0: number; x: number; y: number; w: number } | null = null;

  constructor(
    private readonly host: FallsLifeHost,
    private readonly picture: Phaser.GameObjects.Image,
  ) {
    const { scene } = host;
    const depth = picture.depth + 0.05;
    this.water = !('gl' in scene.renderer) ? null : scene.add
      .shader({ name: 'FallingWater', fragmentSource: FALLING, setupUniforms: (set: (name: string, value: unknown) => void) => {
        const art = this.art as FallsPicture;
        set('uPicture', 0);
        set('uSize', [art.width, art.height]);
        set('uWater', art.water);
        // (Wrapped well past any visit's length: a phone's floats are short.)
        set('uTime', (scene.time.now / 1000) % 900);
      } }, 0, 0, 1, 1)
      .setDepth(depth)
      .setVisible(false);
    this.mist = [0, 1, 2, 3].map(() => scene.add.image(0, 0, '__DEFAULT').setDepth(depth + 0.01).setVisible(false));
    this.glint = scene.add.image(0, 0, '__DEFAULT').setDepth(depth + 0.02).setTint(0xfffbe8).setVisible(false);
  }

  /** The picture on screen; null: it is gone, and all of this with it. */
  show(art: FallsPicture | null): void {
    this.art = art;
    this.shine = null;
    this.next = 0;
    this.glint.setVisible(false);
    if (!art) {
      this.still();
      return;
    }
    const [x, y, w, h] = art.water;
    const [l, r, t, b] = [x / art.width, (x + w) / art.width, 1 - y / art.height, 1 - (y + h) / art.height];
    this.water?.setTextures([this.picture.texture]);
    this.water?.setTextureCoordinates(l, t, r, t, l, b, r, b).setSize(w, h).updateDisplayOrigin();
    // (The scene's own small pictures are painted after this was made.)
    for (const o of [...this.mist, this.glint]) o.setTexture('spark');
  }

  private still(): void {
    this.water?.setVisible(false);
    for (const m of this.mist) m.setVisible(false);
    this.glint.setVisible(false);
  }

  /** After the picture has its place for this frame. */
  update(moving: boolean): void {
    const { art, picture } = this;
    if (!art) return;
    if (!moving) {
      this.shine = null;
      this.still();
      return;
    }
    const now = this.host.scene.time.now;
    const s = picture.scaleX;
    const ox = picture.x - (art.width / 2) * s;
    const oy = picture.y - (art.height / 2) * s;
    const [x, y, w, h] = art.water;
    const wx = ox + (x + w / 2) * s;
    const wy = oy + (y + h / 2) * s;
    if (this.water) {
      if (!this.water.visible || this.water.x !== wx || this.water.y !== wy || this.water.scaleX !== s) {
        this.water.setPosition(wx, wy).setScale(s).setVisible(true);
      }
    }
    // The spray at the foot breathes: each puff swells, drifts a little and thins out again.
    for (let i = 0; i < this.mist.length; i++) {
      const m = this.mist[i]!;
      const u = (now / (6800 + i * 900) + i * 0.27) % 1;
      const size = w * (0.42 + 0.16 * u) * s;
      const sin = Math.sin(Math.PI * u);
      m.setPosition(ox + (x + w * (0.4 + i * 0.17 + 0.05 * u)) * s, oy + (y + h * (0.955 - 0.05 * u)) * s)
        .setDisplaySize(size, size * 0.42)
        .setAlpha(sin * sin * 0.34)
        .setVisible(true);
    }
    if (this.shine) {
      const u = (now - this.shine.t0) / GLINT_MS;
      if (u >= 1) this.shine = null;
      else {
        const sin = Math.sin(Math.PI * u);
        const k = sin * sin;
        this.glint
          .setPosition(ox + (this.shine.x + 10 * u) * s, oy + this.shine.y * s)
          .setDisplaySize(this.shine.w * s * (0.5 + 0.5 * k), 9 * s)
          .setAlpha(0.9 * k)
          .setVisible(true);
      }
    } else if (this.glint.visible) this.glint.setVisible(false);
    this.oneSmallThing(now, (px, py) => [ox + px * s, oy + py * s], s);
  }

  private oneSmallThing(now: number, at: (x: number, y: number) => [number, number], s: number): void {
    const later = (): void => void (this.next = now + PAUSE[0] + Math.random() * (PAUSE[1] - PAUSE[0]));
    if (!this.next || this.host.busy()) return later();
    if (now < this.next) return;
    later();
    if (++this.count % SIP_EVERY === 0) return this.host.sip();
    const ponds = (this.art as FallsPicture).pond;
    const [px, py, pw, ph] = ponds[Math.floor(Math.random() * ponds.length)] as [number, number, number, number];
    const w = 90 + 60 * Math.random();
    const x = px + w / 2 + Math.random() * Math.max(0, pw - w);
    const y = py + Math.random() * ph;
    const [sx, sy] = at(x, y);
    const near = this.host.keepClear().some((r) => sx + (w / 2) * s > r.x - 16 && sx - (w / 2) * s < r.x + r.w + 16 && sy > r.y - 24 && sy < r.y + r.h + 16);
    if (!near) this.shine = { t0: now, x, y, w };
  }
}
