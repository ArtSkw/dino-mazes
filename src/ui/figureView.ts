/**
 * The friend beside the treasure board: the same bending picture as in the maze (game/puppet.ts), drawn by a small
 * transparent canvas of its own, for the board is HTML and lies over the game's. She breathes, blinks, watches the
 * treasure fly home and answers a tap. While the board is shut nothing runs and the picture is not on the GPU.
 */
import type { CharacterId, Point } from '../domain/types';
import { chartDuration, stepAt } from '../game/actorTiming';
import { ARM_TEMPERS } from '../game/greetings';
import { Figure, lookAt, Motor, oneBlinkFirst, PUPPET_BLINK, type Beat, type Part, type Rig, type Sheet } from '../game/puppet';

/** Her sheet, taken from the game's: its picture and where everything lies in it; `plate`: how she stands, as an image, for a browser that gives no second canvas. */
export interface FriendFigure {
  id: CharacterId;
  rig: Rig;
  image: TexImageSource;
  size: [number, number];
  parts: ReadonlyMap<string, Part>;
  plate: () => string;
}

/** The canvas goes on this far beyond her frame (share of its width; of its height, above), for a head that leans out of it. */
export const ROOM = { side: 0.2, top: 0.14 } as const;
/** No screen shows more than this many pixels to the px. */
const MAX_DPR = 2;

const VERTEX = 'attribute vec4 p;uniform vec2 s;varying vec2 t;void main(){gl_Position=vec4(p.x/s.x*2.-1.,1.-p.y/s.y*2.,0.,1.);t=p.zw;}';
const FRAGMENT = 'precision mediump float;varying vec2 t;uniform sampler2D i;void main(){gl_FragColor=texture2D(i,t);}';

/** Draws triangles of one picture. */
class Pen {
  private readonly gl: WebGLRenderingContext;
  private readonly program: WebGLProgram;
  private readonly sizeLoc: WebGLUniformLocation | null;
  private readonly buffers: [WebGLBuffer, WebGLBuffer];
  private vertBuf: Float32Array | null = null;
  private texture: WebGLTexture | null = null;
  private count = 0;

  constructor(gl: WebGLRenderingContext) {
    this.gl = gl;
    this.program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type) as WebGLShader;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.program, shader);
    }
    gl.bindAttribLocation(this.program, 0, 'p');
    gl.linkProgram(this.program);
    this.sizeLoc = gl.getUniformLocation(this.program, 's');
    this.buffers = [gl.createBuffer(), gl.createBuffer()];
  }

  /** The picture on the GPU, or (null) off it. */
  take(image: TexImageSource | null): void {
    const { gl } = this;
    if (this.texture) gl.deleteTexture(this.texture);
    this.texture = null;
    if (!image) return;
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }

  draw(vertices: number[], indices: number[] | null): void {
    const { gl } = this;
    const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniform2f(this.sizeLoc, w, h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[0]);
    if (!this.vertBuf || this.vertBuf.length !== vertices.length) {
      this.vertBuf = new Float32Array(vertices);
      gl.bufferData(gl.ARRAY_BUFFER, this.vertBuf, gl.DYNAMIC_DRAW);
    } else {
      this.vertBuf.set(vertices);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vertBuf);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers[1]);
    if (indices) {
      // The game's mesh names a page after every three corners.
      const corners = indices.filter((_, k) => k % 4 !== 3);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
      this.count = corners.length;
    }
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
  }
}

export class FigureView {
  readonly canvas: HTMLCanvasElement;
  private pen: Pen | null = null;
  private data: FriendFigure | null = null;
  private figure: Figure | null = null;
  private box = { w: 0, h: 0 };
  private rect: DOMRect | null = null;
  private frame = 0;
  private last = 0;
  private still = false;
  private chart: { beats: Beat[]; from: number; index: number } | null = null;
  private bob = { at: 0, ms: 1, depth: 0 };
  private blinkAt = 0;
  private lidsAt = -Infinity;
  /** What she watches (screen px), asked once a frame. */
  private target: (() => Point | null) | null = null;
  private eager = false;

  /** `changed`: a tablet took the canvas's memory away while the game was in the background, or gave it back: time to `show` again, if the board is open. */
  constructor(canvas: HTMLCanvasElement, changed: () => void) {
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.pen = null;
      changed();
    });
    canvas.addEventListener('webglcontextrestored', changed);
  }

  /** On the board, in a frame of this size (CSS px). `still`: reduced motion: one picture, nothing runs. False: this browser cannot. */
  show(data: FriendFigure, w: number, h: number, still: boolean): boolean {
    const news = data !== this.data || !this.figure;
    this.data = data;
    this.box = { w, h };
    this.still = still;
    const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    const [cw, ch] = [Math.round(w * (1 + 2 * ROOM.side) * dpr), Math.round(h * (1 + ROOM.top) * dpr)];
    if (this.canvas.width !== cw || this.canvas.height !== ch) Object.assign(this.canvas, { width: cw, height: ch });
    Object.assign(this.canvas.style, { left: `${-ROOM.side * 100}%`, top: `${-ROOM.top * 100}%`, width: `${(1 + 2 * ROOM.side) * 100}%`, height: `${(1 + ROOM.top) * 100}%` });
    this.rect = null;
    const fresh = news || !this.pen;
    if (!this.pen) {
      const gl = this.canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, premultipliedAlpha: true });
      if (!gl || gl.isContextLost()) {
        this.hide();
        return false;
      }
      this.pen = new Pen(gl);
    }
    if (fresh) {
      this.pen.take(data.image);
      const sheet: Sheet = { width: data.size[0], height: data.size[1], part: (name) => data.parts.get(name) ?? null };
      const temper = ARM_TEMPERS[data.id];
      this.figure = new Figure(data.rig, new Motor(data.id, Math.random() * 60, data.rig.arm && temper, data.rig.other && temper), sheet);
      this.chart = null;
      this.blinkAt = performance.now() + 1500 + Math.random() * 1500;
    }
    if (still) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
    if (still || !this.frame) this.step(performance.now());
    return true;
  }

  /** The board is shut: nothing runs, nothing is kept on the GPU. */
  hide(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.last = 0;
    this.chart = null;
    this.target = null;
    this.rect = null;
    this.figure = null;
    this.pen?.take(null);
    Object.assign(this.canvas, { width: 1, height: 1 });
  }

  /** Watch this from now on (null: nothing); `eager`: her neck stretched, her eyes wide. */
  watch(target: (() => Point | null) | null, eager = true): void {
    this.target = target;
    this.eager = eager;
  }

  /** Reduced motion: she blinks, no more. */
  wink(): void {
    const { figure } = this;
    if (!figure || !this.still || figure.lid) return;
    const lids = (lid: Figure['lid']): void => {
      figure.lid = lid;
      if (this.figure === figure) this.step(performance.now());
    };
    lids('idle-04');
    window.setTimeout(() => lids(null), 160);
  }

  play(beats: Beat[]): void {
    const { figure } = this;
    if (!figure || this.still) return;
    const now = performance.now();
    this.letGo(figure);
    this.chart = { beats: oneBlinkFirst(beats, figure.lid, now - this.lidsAt), from: now, index: -1 };
  }

  private letGo({ motor }: Figure): void {
    motor.act = null;
    motor.arm?.take(null);
    motor.other?.take(null);
    motor.gape = 0;
  }

  private readonly step = (now: number): void => {
    const { figure, pen } = this;
    if (!figure || !this.data) return;
    if (!this.still) this.frame = requestAnimationFrame(this.step);
    const dt = this.last ? Math.min(100, Math.max(0, now - this.last)) : 0;
    this.last = now;
    if (figure.lid) this.lidsAt = now;
    if (!this.still) {
      this.advance(figure, now);
      const { motor } = figure;
      const at = this.target?.();
      motor.look = at ? this.lookingAt(motor, at) : null;
      motor.eager = !!at && this.eager;
      motor.step(dt / 1000);
    }
    if (!pen) return;
    const { w, h } = this.box;
    const k = this.canvas.width / (w * (1 + 2 * ROOM.side));
    const [cw, ch] = this.data.rig.canvas;
    // The painted frame keeps its proportions, standing on the box's bottom edge.
    const scale = Math.min(w / cw, h / ch) * k;
    const u = (now - this.bob.at) / this.bob.ms;
    const tall = 1 - (u > 0 && u < 1 ? this.bob.depth * Math.sin(Math.PI * u) ** 2 : 0);
    const ky = scale * tall;
    const kx = scale * (1 - (tall - 1) * 0.4);
    const fresh = figure.lay({ kx, ky, ox: (cw * kx - this.canvas.width) / 2, oy: ch * ky - this.canvas.height }, ch * scale);
    pen.draw(figure.vertices, fresh ? figure.indices : null);
  };

  private lookingAt(motor: Motor, at: Point): ReturnType<typeof lookAt> {
    const { rig } = this.data as FriendFigure;
    // Measure the un-animated outer frame (.cfriend) once per layout so pop-up transforms and per-frame reads don't skew or thrash.
    const r = (this.rect ??= (this.canvas.closest('.cfriend') ?? this.canvas).getBoundingClientRect());
    const head = { x: r.left + r.width / 2 + (rig.spine.x / rig.canvas[0] - 0.5) * this.box.w, y: r.bottom - this.box.h * (1 - rig.eyes.l.iris[1] / rig.canvas[1]) };
    return lookAt(motor.moves, head, at, { w: window.innerWidth, h: window.innerHeight });
  }

  private advance(figure: Figure, now: number): void {
    const { motor } = figure;
    const c = this.chart;
    const i = c ? stepAt(c.beats, now - c.from) : -1;
    if (c && i === -1) {
      this.letGo(figure);
      this.chart = null;
      figure.lid = null;
      figure.laughs = false;
    }
    if (c && i !== -1 && i !== c.index) {
      c.index = i;
      const s = c.beats[i] as Beat;
      figure.lid = s.eyes ?? null;
      figure.laughs = !!s.laugh;
      if (s.act !== undefined) motor.act = s.act;
      if (s.arm !== undefined) motor.arm?.take(s.arm);
      if (s.other !== undefined) motor.other?.take(s.other);
      if (s.mouth !== undefined) motor.gape = s.mouth;
      if (s.bob) this.bob = { at: c.from + chartDuration(c.beats.slice(0, i)), ms: s.ms, depth: s.bob };
    }
    if (!this.chart && now >= this.blinkAt) {
      const b = PUPPET_BLINK;
      const slow = motor.moves.blink;
      this.blinkAt = now + (b.min + Math.random() * (b.max - b.min)) * slow;
      this.play([
        { frame: '', eyes: 'idle-03', ms: b.half * slow },
        { frame: '', eyes: 'idle-04', ms: b.closed * slow },
        { frame: '', eyes: 'idle-05', ms: b.opening * slow },
      ]);
    }
  }
}
