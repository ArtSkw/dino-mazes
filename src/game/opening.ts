/**
 * What every opening shares, and the calm one for reduced motion: the leaf curtain fades away over
 * the welcome screen. The story and its return are "The hill blinks" (openingHill.ts).
 */
import type Phaser from 'phaser';
import type { CharacterActor } from './actor';
import type { Rect } from '../platform/layout';

export type OpeningStep = 'curtains' | 'sign' | 'bird' | 'leaf' | 'finish';

export interface OpeningHost {
  scene: Phaser.Scene;
  vw(): number;
  vh(): number;
  /** Cast actors, left to right, already placed at their final positions. */
  cast(): CharacterActor[];
  castSlots(): Rect[];
  /** The leaves in front of the cast. */
  plants(): Phaser.GameObjects.Image[];
  /** The DOM's part: the curtain, the title sign, the "Graj" leaf, and everything in place. */
  step(step: OpeningStep, ms: number): void;
  depth: { popup: number; shafts: number };
  done(): void;
}

export class FadeOpening {
  private timer: Phaser.Time.TimerEvent | null = null;
  private finished = false;

  constructor(private readonly host: OpeningHost) {}

  start(): void {
    this.host.step('curtains', 680);
    this.host.step('sign', 0);
    this.host.step('leaf', 0);
    this.timer = this.host.scene.time.delayedCall(740, () => this.skip());
  }

  /** Jump to the end state immediately (tap, key or resize). */
  skip(): void {
    if (this.finished) return;
    this.finished = true;
    this.timer?.remove();
    this.host.step('finish', 0);
    this.host.done();
  }
}
