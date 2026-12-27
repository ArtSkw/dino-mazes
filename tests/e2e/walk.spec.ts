import { expect, test } from '@playwright/test';

/**
 * Giganto's walk (?walk=1, dev server only): the foot that stands is glued to the sand while the
 * camera moves. Measured on the picture, not on the numbers: a crop of the painted toes, taken at
 * moments when the camera has moved by a whole number of screen px, has to be the same crop.
 */
test('the standing foot does not slide by a pixel while the camera keeps pace', async ({ page }) => {
  await page.goto('./?walk=1&test');
  await page.waitForFunction(() => (window as unknown as { __walk?: { ready: boolean } }).__walk?.ready, null, { timeout: 60_000 });
  const measured = await page.evaluate(() => {
    interface Walk {
      gait: { stepMs: number; step: number };
      pose: Record<'near' | 'far', { ball: { x: number; y: number }; tip: { x: number; y: number }; planted: boolean }>;
      camera: { x: number; y: number; zoom: number };
      show(ms: number): HTMLCanvasElement;
    }
    const walk = (window as unknown as { __walk: Walk }).__walk;
    const { stepMs, step } = walk.gait;
    const copy = document.createElement('canvas');
    const out: Array<{ side: string; frames: number; moved: number; worst: number; slid: number }> = [];
    for (const [side, contact] of [['near', 4], ['far', 5]] as const) {
      // From when the toes are down to just before the pad peels.
      const from = (contact + 0.2) * stepMs;
      const to = (contact + 1.23) * stepMs;
      walk.show(from);
      const { zoom } = walk.camera;
      const msPerPx = stepMs / (step * zoom);
      let first: { data: Uint8ClampedArray; next: Uint8ClampedArray; x: number } | null = null;
      let worst = 0;
      let slid = Infinity;
      let frames = 0;
      let moved = 0;
      for (let px = 0; from + px * msPerPx < to; px += 11) {
        // As the other foot lands the camera dips by 1.5 px, sand and foot together.
        if ((from + px * msPerPx) % stepMs < 200) continue;
        const canvas = walk.show(from + px * msPerPx);
        const foot = walk.pose[side];
        if (!foot.planted) throw new Error(`${side} foot does not stand at ${px}`);
        // The toes in front of the hinge, above the sand's shadow: paint only, held to the sand of the first frame.
        const { x: cx, y: cy } = walk.camera;
        const w = Math.floor((foot.tip.x - foot.ball.x) * zoom * 0.55);
        const h = Math.floor((foot.tip.y - foot.ball.y) * zoom * 0.7);
        const x: number = first ? first.x - px : Math.round((foot.ball.x - cx) * zoom);
        const y = Math.round((foot.ball.y - cy) * zoom);
        // The near foot passes in front of the far one: while it covers the crop there is nothing to compare.
        const other = walk.pose.near;
        const [left, right] = [(other.ball.x - cx) * zoom - w, (other.tip.x - cx) * zoom + 4];
        if (side === 'far' && left < x + w && right > x && (Math.max(other.ball.y, other.tip.y) - cy) * zoom + 4 > y) continue;
        copy.width = w + 1;
        copy.height = h;
        const g = copy.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(canvas, x, y, w + 1, h, 0, 0, w + 1, h);
        const data = g.getImageData(0, 0, w, h).data;
        const next = g.getImageData(1, 0, w, h).data;
        const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0) / a.length;
        if (!first) first = { data, next, x };
        else {
          worst = Math.max(worst, apart(first.data, data));
          slid = Math.min(slid, apart(first.data, next));
        }
        frames++;
        moved = px;
      }
      out.push({ side, frames, moved, worst, slid });
    }
    return out;
  });
  for (const foot of measured) {
    expect(foot.frames).toBeGreaterThan(20);
    expect(foot.moved).toBeGreaterThan(300);
    // The same picture, but for rounding in the last bit; one px aside would be this different.
    expect(foot.worst, foot.side).toBeLessThan(0.25 * foot.slid);
  }
});
