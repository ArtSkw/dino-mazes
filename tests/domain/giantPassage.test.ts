/**
 * Giganto's walk to the next place (giantRoute.ts, giantWash.ts): the steps are whole, the ground
 * never slides under a foot, all of him is seen on every screen, and what it costs is bounded.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Figure } from '../../src/game/giantFigure';
import { beatsFor, cameraFor, FIGURE, groundAt, groundDepth, lowestSeen, padAt, ROUTES, routeFor, standing, STEPS, STILL, walkOrigin, walkTime } from '../../src/game/giantRoute';
import { along, gaitFor, onTrunk, poseAt, trunkJoints, weightsAt } from '../../src/game/giantWalk';
import { parting, rimAt } from '../../src/game/giantWash';
import { WORLD_ORDER, WORLDS } from '../../src/game/worlds';
import { UNUSED_AT_RUNTIME } from '../../vite.config';

const PUBLIC = resolve(__dirname, '../../public');
const { rig } = JSON.parse(readFileSync(resolve(PUBLIC, 'assets/passage/giganto.json'), 'utf8')) as Figure;
const gait = gaitFor(rig);
const beats = beatsFor(gait);
const SCREENS: Array<[string, number]> = [['tablet', 1180 / 820], ['tablet upright', 820 / 1180], ['phone', 390 / 844], ['phone on its side', 844 / 390], ['wide window', 2.4]];

describe('the beats', () => {
  it('are whole steps, 6 to 7 s in all', () => {
    expect(beats.contacts).toHaveLength(STEPS);
    beats.contacts.forEach((c, k) => expect(c - beats.contacts[0]!).toBeCloseTo(k * gait.stepMs, 6));
    expect(beats.end).toBeGreaterThan(6000);
    expect(beats.end).toBeLessThan(7000);
    expect(beats.swell).toBeGreaterThan(beats.contacts[STEPS - 1]!);
    expect(beats.covered).toBeGreaterThan(beats.swell);
  });

  it('a sound on a contact is a foot on the ground: it stands from then on and hung before', () => {
    for (const [k, c] of beats.contacts.entries()) {
      const side = k % 2 ? 'far' : 'near';
      expect(poseAt(rig, gait, walkTime(gait, c + 1))[side].planted, `step ${k}`).toBe(true);
      expect(poseAt(rig, gait, walkTime(gait, c - 60))[side].planted, `before step ${k}`).toBe(false);
      expect(poseAt(rig, gait, walkTime(gait, c + 300))[side].ball.x - walkOrigin(gait)).toBeCloseTo(padAt(rig, gait, k).x, 6);
    }
  });
});

describe('the curve through keys', () => {
  it('meets every key, stands still outside them and never overshoots', () => {
    const f = along([[0, 1], [10, 5], [20, 5], [40, -2]]);
    for (const [x, y] of [[-9, 1], [0, 1], [10, 5], [15, 5], [20, 5], [40, -2], [99, -2]]) expect(f(x!)).toBeCloseTo(y!, 9);
    for (let x = 0; x <= 40; x += 0.5) {
      expect(f(x)).toBeLessThanOrEqual(5 + 1e-9);
      expect(f(x)).toBeGreaterThanOrEqual(-2 - 1e-9);
    }
  });
});

describe('the camera', () => {
  const joints = trunkJoints(rig);
  const tip = rig.tail[rig.tail.length - 1]!;
  const snout = { x: rig.neck[1].x + rig.head, y: rig.neck[1].y + 0.4 * rig.head };
  /** Where a point of him is on the screen, 0 to 1. */
  const seen = (aspect: number, p: number, q: { x: number; y: number }): { x: number; y: number } => {
    const shot = cameraFor(rig, gait, aspect)(p);
    return { x: 0.5 + (q.x - walkOrigin(gait) - shot.x) / shot.w, y: 0.5 + ((q.y - shot.y) * aspect) / shot.w };
  };
  const whole = (aspect: number, p: number): boolean => {
    const pose = poseAt(rig, gait, walkTime(gait, p));
    const on = (q: { x: number; y: number }): { x: number; y: number } => seen(aspect, p, onTrunk(rig, joints, weightsAt(joints, q), pose, q));
    const pts = [on(tip), on(snout), seen(aspect, p, pose.near.tip), seen(aspect, p, pose.far.ball)];
    return pts.every((q) => q.x > 0.01 && q.x < 0.99 && q.y > 0.04 && q.y < 0.98);
  };

  for (const [name, aspect] of SCREENS) {
    it(`${name}: the whole of him, tail and all, is in view for over a second, and on the still`, () => {
      let ms = 0;
      for (let p = 0; p < beats.swell; p += 20) if (whole(aspect, p)) ms += 20;
      expect(ms).toBeGreaterThan(1000);
      expect(whole(aspect, STILL.at)).toBe(true);
    });

    it(`${name}: every foot but the first is seen as it lands, and the camera never jerks`, () => {
      for (let k = 1; k < STEPS; k++) {
        const pad = seen(aspect, beats.contacts[k]!, { x: padAt(rig, gait, k).x + walkOrigin(gait), y: 0 });
        expect(pad.x, `step ${k}`).toBeGreaterThan(0.08);
        expect(pad.x, `step ${k}`).toBeLessThan(0.92);
        expect(pad.y, `step ${k}`).toBeLessThan(0.95);
      }
      const shot = cameraFor(rig, gait, aspect);
      for (let p = 17; p < beats.end; p += 17) {
        const [a, b] = [shot(p - 17), shot(p)];
        expect(Math.hypot(b.x - a.x, b.y - a.y) / b.w, `at ${p}`).toBeLessThan(0.02);
        expect(Math.abs(Math.log(b.w / a.w)), `at ${p}`).toBeLessThan(0.03);
      }
    });
  }
});

describe('the grass that is parted', () => {
  for (const [name, aspect] of SCREENS) {
    it(`${name}: it stands until it is parted, no row bares the feet behind it, and all of it goes`, () => {
      const [H, W] = [800, 800 * aspect];
      const size = 0.4 * Math.sqrt(W * H);
      const row = size / 1.9;
      expect(parting(0, 0, W, H, size)).toBeLessThanOrEqual(0);
      for (let u = 0; u <= 1; u += 0.05) {
        // The next row reaches further in by half a tuft and more.
        for (let h = 0; h < H; h += row) expect(parting(h, u, W, H, size) - parting(h + row, u, W, H, size)).toBeGreaterThan(size / 2);
      }
      expect(parting(H + 0.4 * size, 1, W, H, size)).toBeGreaterThan(W / 2 + 0.6 * size);
    });
  }
});

describe('the routes', () => {
  it('every place has its film to the next one, all the way round, and none back', () => {
    expect(ROUTES).toHaveLength(WORLD_ORDER.length);
    WORLD_ORDER.forEach((from, i) => {
      const to = WORLD_ORDER[(i + 1) % WORLD_ORDER.length]!;
      expect(routeFor(from, to), `${from} to ${to}`).toBeTruthy();
      expect(routeFor(to, from)).toBeNull();
    });
  });

  it('every file of theirs is there and kept for offline play', () => {
    const files = new Set([FIGURE, ...ROUTES.flatMap((r) => Object.values(r.images))]);
    expect(files.size).toBeGreaterThan(30);
    for (const file of files) {
      expect(existsSync(resolve(PUBLIC, file)), file).toBe(true);
      expect(UNUSED_AT_RUNTIME.some((re) => re.test(file)), file).toBe(false);
    }
  });

  for (const route of ROUTES) {
    describe(`${route.from} to ${route.to}`, () => {
      it('has all its pictures, and what is new costs at most 1.5 MB to fetch', () => {
        let fresh = 0;
        for (const [name, path] of Object.entries(route.images)) {
          expect(existsSync(resolve(PUBLIC, path)), name).toBe(true);
          if (path.startsWith('assets/passage/')) fresh += statSync(resolve(PUBLIC, path)).size;
        }
        expect(fresh).toBeLessThan(1.5 * 2 ** 20);
        for (const l of [...route.layers, ...route.plants, ...route.ground]) expect(route.images[l.name], l.name).toBeTruthy();
      });

      for (const [name, aspect] of SCREENS) {
        it(`${name}: no close plant grows out of another, and one is in sight at every step he takes`, () => {
          const shot = cameraFor(rig, gait, aspect);
          const stand = standing(route.plants, shot, aspect, beats.swell);
          expect(standing(stand, shot, aspect, beats.swell)).toEqual(stand);
          // The last picture keeps all of its own.
          const last = Math.max(...route.plants.map((p) => p.at));
          expect(stand.filter((p) => p.at === last)).toEqual(route.plants.filter((p) => p.at === last));
          expect(stand.length).toBeGreaterThanOrEqual(4);
        });
      }

      it('lies in at least four depths', () => {
        expect(new Set([...route.layers, ...route.plants].map((l) => l.depth)).size + 1).toBeGreaterThanOrEqual(4);
      });

      it('the ground is one rigid strip under both feet, slower towards the horizon and faster towards us', () => {
        for (const y of [-rig.farther, 0]) expect(groundDepth(route, rig, y)).toBe(1);
        expect(groundDepth(route, rig, route.ground[0]!.y)).toBeLessThan(0.3);
        expect(groundDepth(route, rig, 300)).toBeGreaterThan(1.3);
      });

      for (const [name, aspect] of SCREENS) {
        it(`${name}: the ground reaches past every edge of the picture, all the way`, () => {
          const shot = cameraFor(rig, gait, aspect);
          const [first] = route.ground;
          const lowest = lowestSeen(shot, beats.end, aspect);
          for (let p = 0; p <= beats.end; p += 50) {
            const { x, y, w } = shot(p);
            const bottom = y + w / aspect / 2;
            expect(groundAt(route, rig, lowest, first!.y + first!.h)).toBeGreaterThanOrEqual(bottom - 1e-6);
            for (let u = 0; u <= 1; u += 0.05) {
              const at = groundAt(route, rig, lowest, first!.y + first!.h * u);
              if (at > bottom) break;
              const left = first!.x + (x - route.seen) * (1 - groundDepth(route, rig, at));
              expect(left, `left edge at ${p}, height ${at}`).toBeLessThan(x - w / 2);
              expect(left + first!.w, `right edge at ${p}, height ${at}`).toBeGreaterThan(x + w / 2);
            }
          }
        });
      }

      for (const [name, aspect] of SCREENS) {
        it(`${name}: the trees reach past the left edge, and past the top while they are over him`, () => {
          const shot = cameraFor(rig, gait, aspect);
          const trees = route.layers.filter((l) => l.depth === 0.9);
          const left = Math.min(...trees.map((l) => l.x));
          const top = Math.min(...trees.map((l) => l.y));
          for (let p = 0; p <= beats.end; p += 50) {
            const { x, y, w } = shot(p);
            expect(left + 0.1 * x, `left edge at ${p}`).toBeLessThan(x - w / 2);
            expect(top, `top at ${p}`).toBeLessThan(y - w / aspect / 2);
          }
        });
      }

      it('he takes the last step into the next place and the one before it on the way there', () => {
        const [last, before] = [padAt(rig, gait, STEPS - 1).x, padAt(rig, gait, STEPS - 2).x];
        // Water, grass and ferns close over his foot; sand keeps its print.
        if (route.into === 'stones') expect(last).toBeLessThan(route.prints[1]);
        else expect(last).toBeGreaterThan(route.prints[1]);
        if (route.into === 'water') expect(before).toBeLessThan(route.prints[1] - 0.5 * rig.head);
      });

      const { lands } = route;
      const line = 'pieces' in lands ? lands.settles : lands;
      if (line) {
        it('what covers him comes to rest at the line painted in the live place', () => {
          expect(line.shape).toBeCloseTo(1.5, 2);
          expect(WORLDS[route.to].files.backdrop).toBeTruthy();
          const n = line.shore.length;
          for (let i = 0; i < n; i++) expect(rimAt(line, i / n, 1)).toBeCloseTo(line.shore[i]!, 6);
          // The water opens from a point, as a round pool.
          for (let i = 0; i < n; i++) expect(rimAt(line, i / n, 0)).toBe(0);
        });
      }
      it('it has every picture of what covers him', () => {
        for (const name of 'pieces' in lands ? [lands.sheet, ...lands.pieces] : ['water', 'foam', 'splash']) expect(route.images[name], name).toBeTruthy();
      });
    });
  }
});
