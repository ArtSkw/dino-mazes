/** Where the friends' eyes are (src/game/assets.ts EYES), and that no speech bubble covers those of the one who speaks. */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { CharacterId } from '../../src/domain/types';
import { CAST_SCALE, EYES, friendFrame } from '../../src/game/assets';
import { GREETINGS, NAPES } from '../../src/game/greetings';
import { bendPoint, Motor, REST, type Pose, type Rig } from '../../src/game/puppet';
import { bubbleSpot, castSlots, overlapsRect, type Rect } from '../../src/platform/layout';

vi.mock('phaser', () => ({ default: {} }));

const FRIENDS: CharacterId[] = ['giganto', 'rocky', 'tiny', 'mazu', 'bill'];
const rigOf = (id: CharacterId): Rig => ({ ...(JSON.parse(readFileSync(`public/assets/characters/${id}/${id === 'giganto' ? 'puppet/puppet' : 'arm/arm'}.json`, 'utf8')) as { textures: [{ rig: Rig }] }).textures[0].rig, ...(NAPES[id] ? { nape: NAPES[id] } : {}) });

describe.each(FRIENDS)('the eyes of %s', (id) => {
  it('are where EYES says, all through her greeting', () => {
    const rig = rigOf(id);
    const [cw, ch] = rig.canvas;
    const at = EYES[id];
    const swept = { x0: 1, y0: 1, x1: 0, y1: 0 };
    const look = (pose: Pose): void => {
      for (const e of Object.values(rig.eyes)) {
        for (const [sx, sy] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]] as const) {
          const p = bendPoint(rig, pose, e.iris[0] + sx * e.width, e.iris[1] + sy * e.width);
          Object.assign(swept, { x0: Math.min(swept.x0, p.x / cw), y0: Math.min(swept.y0, p.y / ch), x1: Math.max(swept.x1, p.x / cw), y1: Math.max(swept.y1, p.y / ch) });
        }
      }
    };
    look(REST);
    const motor = new Motor(id, 1);
    for (const beat of GREETINGS[id]!(false, 0.2)) {
      if (beat.act !== undefined) motor.act = beat.act;
      for (let t = 0; t < beat.ms; t += 1000 / 60) look(motor.step(1 / 60));
    }
    for (const [name, inside] of [['left', swept.x0 - at.x], ['top', swept.y0 - at.y], ['right', at.x + at.w - swept.x1], ['bottom', at.y + at.h - swept.y1]] as const) {
      expect(inside, name).toBeGreaterThanOrEqual(0);
      expect(inside, name).toBeLessThan(0.025);
    }
  });
});

describe('a speech bubble', () => {
  const SCREENS = [[1180, 820], [820, 1180], [1366, 1024], [1024, 768], [1133, 744], [390, 844], [360, 640], [430, 932], [844, 390], [667, 375], [932, 430]] as const;
  /** From a word to the longest line there is, as wide and as tall as the page makes them. */
  const SIZES = [{ w: 110, h: 50 }, { w: 260, h: 50 }, { w: 260, h: 81 }, { w: 260, h: 106 }] as const;

  it.each(SCREENS)('never covers the eyes of the one who speaks, wherever "Graj" hangs (%i x %i)', (vw, vh) => {
    const slots = castSlots(vw, vh, FRIENDS.map((id) => ({ aspect: friendFrame(id).aspect, scale: CAST_SCALE[id], flushLeft: id === 'giganto' })));
    const boxes = FRIENDS.map((id, i): { head: Rect; eyes: Rect } => {
      const r = slots[i]!;
      const e = EYES[id];
      return { head: { ...r, y: r.y + 8 }, eyes: { x: r.x + r.w * e.x, y: r.y + 8 + r.h * e.y, w: r.w * e.w, h: r.h * e.h } };
    });
    const top = Math.min(...slots.map((s) => s.y));
    // The button anywhere the sign may leave it: from just over the heads to far above them.
    for (const gap of [12, 40, 90]) {
      const play: Rect = { x: vw / 2 - 100, y: top - gap - 84, w: 200, h: 84 };
      for (const size of SIZES) {
        boxes.forEach(({ head, eyes }, i) => {
          const at = bubbleSpot(vw, vh, size, head, eyes, [play], boxes.filter((_, k) => k !== i).map((b) => b.eyes));
          const box = { ...at, ...size };
          const what = `${FRIENDS[i]}, ${size.w} x ${size.h}, button ${gap} px over the heads`;
          expect(overlapsRect(box, eyes), `${what}: the eyes`).toBe(false);
          expect([at.x >= 8, at.y >= 8, at.x + size.w <= vw - 8, at.y + size.h <= vh - 8], `${what}: on the screen`).toEqual([true, true, true, true]);
        });
      }
    }
  });

  it('steps aside from "Graj", and rather than over the head or another\'s eyes', () => {
    const size = { w: 260, h: 99 };
    // Rudzia on a tablet: her eyes are at the very top of her head, and there is no room for a bubble between them and "Graj".
    const [head, eyes, play] = [{ x: 780, y: 552, w: 170, h: 268 }, { x: 797, y: 545, w: 165, h: 75 }, { x: 450, y: 403, w: 281, h: 84 }];
    const at = bubbleSpot(1180, 820, size, head, eyes, [play]);
    expect(at.x).toBeGreaterThanOrEqual(play.x + play.w);
    expect(at.y + size.h).toBeLessThan(head.y);
    // With nothing in the way it stands right over the head.
    expect(bubbleSpot(1180, 820, size, head, eyes, [])).toEqual({ x: 735, y: 435 });
    // What is good to see but no button moves it only a short way.
    expect(bubbleSpot(1180, 820, size, head, eyes, [], [{ x: 640, y: 440, w: 120, h: 60 }]).x).toBe(768);
    expect(bubbleSpot(1180, 820, size, head, eyes, [], [{ x: 500, y: 440, w: 600, h: 60 }])).toEqual({ x: 735, y: 435 });
  });
});
