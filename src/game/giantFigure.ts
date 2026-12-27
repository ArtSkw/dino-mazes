/**
 * Giganto's whole figure on screen: one texture, one mesh, bent every frame by the pose of
 * giantWalk.ts. The pieces are cut from one painting (docs/TRAILER_POLISH.md decision 20) and drawn
 * in the order of `pieces`, so a leg passes in front of the belly without a second object.
 */
import type Phaser from 'phaser';
import type { Point } from '../domain/types';
import { eyeAt, Limb, onTrunk, poseAt, sagAt, SPREAD, trunkJoints, weightsAt, type Gait, type GiantPose, type GiantRig, type Joint, type LimbName, type OnLimb, type Spread } from './giantWalk';

export interface FigurePiece {
  name: string;
  /** What it is part of. */
  of: 'trunk' | LimbName;
  /** Where it lies in the painting, px. */
  box: readonly [number, number, number, number];
  /** Its corner in the texture, px. */
  at: readonly [number, number];
  /** Mesh cell, painting px: small where it bends much. */
  cell: number;
  /** `iris` moves with the look; a lid is shown while the eye is closed by at least / at most this much. */
  iris?: true;
  lid?: readonly [number, number];
}

export interface Figure {
  rig: GiantRig;
  /** Texture px per painting px. */
  scale: number;
  /** Painter's order. */
  pieces: readonly FigurePiece[];
  spread?: Partial<Spread>;
  /** How far the iris travels to look at the child, painting px. */
  look: Point;
}

/** One vertex, by what moves it. */
type Vertex = { on: OnLimb } | { p: Point; weights: number[]; sag: number; piece: FigurePiece };

interface Part {
  limb: Limb | null;
  points: Vertex[];
}

export class GiantFigure {
  readonly mesh: Phaser.GameObjects.Mesh2D;
  private readonly figure: Figure;
  private readonly joints: Joint[];
  private readonly parts: Part[] = [];

  constructor(scene: Phaser.Scene, key: string, figure: Figure) {
    this.figure = figure;
    const source = scene.textures.get(key).source[0] as Phaser.Textures.TextureSource;
    const spread = { ...SPREAD, ...figure.spread };
    const joints = (this.joints = trunkJoints(figure.rig, spread));
    const vertices: number[] = [];
    const indices: number[] = [];
    for (const piece of figure.pieces) {
      const [x0, y0, w, h] = piece.box;
      const cols = Math.max(1, Math.round(w / piece.cell));
      const rows = Math.max(1, Math.round(h / piece.cell));
      const first = vertices.length / 4;
      const limb = piece.of === 'trunk' ? null : new Limb(figure.rig, piece.of, spread);
      const points: Vertex[] = [];
      this.parts.push({ limb, points });
      for (let r = 0; r <= rows; r++) {
        for (let c = 0; c <= cols; c++) {
          const p = { x: x0 + (w * c) / cols, y: y0 + (h * r) / rows };
          points.push(limb ? { on: limb.find(p) } : { p, weights: weightsAt(joints, p), sag: sagAt(figure.rig, p), piece });
          vertices.push(0, 0, (piece.at[0] + (p.x - x0) * figure.scale) / source.width, 1 - (piece.at[1] + (p.y - y0) * figure.scale) / source.height);
        }
      }
      const cells: Array<{ a: number; along: number }> = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const n = r * (cols + 1) + c;
          const on = points[n]!;
          cells.push({ a: first + n, along: 'on' in on ? on.on.i + on.on.u : 0 });
        }
      }
      // A limb from its far end up: where it folds, the thigh lies over the calf.
      cells.sort((p, q) => q.along - p.along);
      for (const { a } of cells) {
        const b = a + cols + 1;
        indices.push(a, a + 1, b, 0, a + 1, b, b + 1, 0);
      }
    }
    this.mesh = scene.add.mesh2d(0, 0, key, vertices, indices);
    // The triangles already come in pairs that share an edge.
    this.mesh.indicesOrdered = indices;
    this.mesh.useOrderedIndices = true;
  }

  /** Lay him out as he is at `t` ms, in the world of giantWalk.ts; `eyes`: the time his eyes go by. */
  draw(gait: Gait, t: number, eyes = t): GiantPose {
    const { rig, look } = this.figure;
    const pose = poseAt(rig, gait, t);
    const eye = eyeAt(eyes);
    const v = this.mesh.vertices;
    let i = 0;
    for (const { limb, points } of this.parts) {
      const line = limb?.posed(pose);
      for (const q of points) {
        let at: Point;
        if ('on' in q) at = limb!.place(line!, q.on);
        else {
          let { p } = q;
          const { iris, lid, box } = q.piece;
          if (iris) p = { x: p.x + eye.look * look.x, y: p.y + eye.look * look.y };
          // A lid that is not on the eye is folded to a point.
          else if (lid && (eye.lid < lid[0] || eye.lid > lid[1])) p = { x: box[0], y: box[1] };
          at = onTrunk(rig, this.joints, q.weights, pose, p);
          at.y += q.sag * pose.sag;
        }
        v[i] = at.x;
        v[i + 1] = at.y;
        i += 4;
      }
    }
    return pose;
  }

  destroy(): void {
    this.mesh.destroy();
  }
}
