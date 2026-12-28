/**
 * The first screen's own place: the pond under the waterfall (docs/TRAILER_POLISH.md decision 24).
 * It stands in front of the mazes' ground and takes its room on the GPU: of the two only the one
 * on screen is there, and they change places behind shut leaves. When its picture is missing the
 * ground stays, and nobody waits.
 */
import type Phaser from 'phaser';
import { ASSETS, assetUrl, type FallsPicture } from './assets';
import { FallsLife, type FallsLifeHost } from './fallsLife';
import { addPicture, letGo, loadImage, unpacked } from './worldKit';

export interface PlaceHost extends FallsLifeHost {
  vw(): number;
  vh(): number;
  /** The mazes' backdrop. */
  ground(): Phaser.GameObjects.Image;
  /** Where the sign's vines are tied to the branch (px from the top of the screen); null: there is no branch. */
  branch(y: number | null): void;
  /** The picture has come (the leaf curtains show a little of it). */
  seen(picture: HTMLImageElement): void;
  reduced(): boolean;
}

export interface Rest {
  x: number;
  y: number;
  scale: number;
}

type Picture = { art: FallsPicture; key: string; img: HTMLImageElement | ImageBitmap };

export class FirstPlace {
  private readonly host: PlaceHost;
  private readonly image: Phaser.GameObjects.Image;
  private readonly life: FallsLife;
  private picture: Picture | null = null;
  private wanted: FallsPicture | null = null;
  /** What is up: the falls, the mazes' ground, or neither (the opening's own jungle covers it all). */
  private up: 'falls' | 'ground' | 'nothing' = 'ground';
  /** What should be up: the falls may still be on their way. */
  private asked: 'falls' | 'ground' | 'nothing' = 'ground';

  constructor(host: PlaceHost, depth: number) {
    this.host = host;
    this.image = host.scene.add.image(0, 0, '__DEFAULT').setName('first-place').setOrigin(0.5).setDepth(depth).setVisible(false);
    this.life = new FallsLife(host, this.image);
  }

  /** The picture for this screen's shape; over when it is here, or will not come. */
  async load(): Promise<void> {
    const { wide, tall } = ASSETS.welcome.falls;
    // (A tablet held upright shows the wide one: in the tall one the falls would fill it.)
    const art = this.host.vw() / this.host.vh() > 0.62 ? wide : tall;
    if (art === this.wanted) return;
    this.wanted = art;
    // Turned and turned back before the other one came: this one is still here.
    if (art === this.picture?.art) return;
    const loaded = await loadImage(assetUrl(art.image));
    if (loaded) this.host.seen(loaded);
    // Unpacked for good: it goes to the GPU in the middle of the opening.
    const img = loaded && (await unpacked(loaded, true));
    // (Asked for twice on the way, it comes twice.)
    if (!img || this.wanted !== art || this.picture?.art === art) {
      if (!img && this.wanted === art) this.wanted = null;
      letGo(img);
      return;
    }
    const last = this.picture;
    this.picture = { art, key: art === wide ? 'falls-wide' : 'falls-tall', img };
    if (this.asked === 'falls') this.put('falls');
    if (last) {
      this.drop(last);
      letGo(last.img);
    }
    // (Not before the mazes' ground is there too: the scene is still being made.)
    if (this.host.ground()) this.fit();
  }

  /** The backdrop on screen. */
  get backdrop(): Phaser.GameObjects.Image {
    return this.picture && this.up !== 'ground' ? this.image : this.host.ground();
  }

  /** Where the backdrop rests. It covers the screen; its own picture keeps its top, where the branch is, and the falls on its left. */
  get rest(): Rest {
    const [vw, vh] = [this.host.vw(), this.host.vh()];
    const art = this.backdrop === this.image && this.picture?.art;
    const { width, height } = art || this.backdrop;
    const scale = Math.max(vw / width, vh / height);
    const over = width * scale - vw;
    return { x: (width * scale) / 2 - Math.min(over / 2, art ? art.spare * scale : over), y: art ? (height * scale) / 2 : vh / 2, scale };
  }

  put(what: 'falls' | 'ground' | 'nothing'): void {
    this.asked = what;
    this.up = what === 'falls' && !this.picture ? 'ground' : what;
    const { image, picture } = this;
    const ground = this.host.ground();
    if (this.up !== 'ground') toGpu(this.host.scene, ground.texture, false);
    if (this.up !== 'falls' && picture) this.drop(picture);
    if (this.up === 'ground') toGpu(this.host.scene, ground.texture, true);
    if (this.up === 'falls' && picture && image.texture.key !== picture.key) {
      addPicture(this.host.scene.textures, picture.key, picture.img as TexImageSource);
      image.setTexture(picture.key);
    }
    ground.setVisible(this.up === 'ground');
    image.setVisible(this.up === 'falls');
    this.life.show(this.up === 'falls' && picture ? picture.art : null);
    this.fit();
  }

  /** The mazes' ground, off the GPU while the falls are up, is unpacked for the way back. */
  async unpackGround(): Promise<void> {
    const source = this.host.ground().texture.source[0];
    if (!source || this.up !== 'falls' || !(source.image instanceof HTMLImageElement)) return;
    source.source = source.image = (await unpacked(source.image, true)) as HTMLImageElement;
  }

  fit(): void {
    const { x, y, scale } = this.rest;
    this.backdrop.setPosition(x, y).setScale(scale);
    this.host.branch(this.picture ? this.picture.art.hang * Math.max(this.host.vw() / this.picture.art.width, this.host.vh() / this.picture.art.height) : null);
  }

  update(): void {
    this.life.update(!this.host.reduced());
  }

  private drop(p: Picture): void {
    const { textures } = this.host.scene;
    if (!textures.exists(p.key)) return;
    if (this.image.texture.key === p.key) this.image.setTexture('__DEFAULT').setVisible(false);
    textures.remove(p.key);
  }
}

/** Puts a picture on the GPU or takes it off: the picture itself stays at hand, so it is back at once. */
export function toGpu(scene: Phaser.Scene, texture: Phaser.Textures.Texture, on: boolean, page = 0): void {
  const source = texture.source[page];
  // (Without WebGL there is no GPU to put it on.)
  if (!('gl' in scene.game.renderer) || !source || !!source.glTexture === on || texture.key.startsWith('__')) return;
  if (on) source.init(scene.game);
  else {
    (scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).deleteTexture(source.glTexture as Phaser.Renderer.WebGL.Wrappers.WebGLTextureWrapper);
    source.glTexture = null;
  }
}
