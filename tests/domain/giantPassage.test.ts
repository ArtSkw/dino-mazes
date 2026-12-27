/**
 * Giganto's walk to the next place (giantRoute.ts, giantWash.ts): the steps are whole, the ground
 * never slides under a foot, all of him is seen on every screen, and what it costs is bounded.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Figure } from '../../src/game/giantFigure';
import { beatsFor, cameraFor, groundAt, groundDepth, lowestSeen, padAt, ROUTES, routeFor, STEPS, STILL, walkOrigin, walkTime } from '../../src/game/giantRoute';
import { along, gaitFor, onTrunk, poseAt, trunkJoints, weightsAt } from '../../src/game/giantWalk';
import { rimAt } from '../../src/game/giantWash';
import { WORLDS } from '../../src/game/worlds';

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

describe('the routes', () => {
  it('a place without its film has none, and the jungle leads to the lagoon', () => {
    expect(routeFor('jungle', 'shallows')).toBe(ROUTES[0]);
    expect(routeFor('shallows', 'jungle')).toBeNull();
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

      it('he takes the last step into the water and the one before it on the sand', () => {
        expect(padAt(rig, gait, STEPS - 1).x).toBeGreaterThan(route.shore);
        expect(padAt(rig, gait, STEPS - 2).x).toBeLessThan(route.shore - 0.5 * rig.head);
      });

      it('the water runs back to the shore painted in the live place', () => {
        expect(route.lands.shape).toBeCloseTo(1.5, 2);
        expect(WORLDS[route.to].files.backdrop).toBeTruthy();
        const n = route.lands.shore.length;
        for (let i = 0; i < n; i++) expect(rimAt(route.lands, i / n, 1)).toBeCloseTo(route.lands.shore[i]!, 6);
        // It opens from a point, as a round pool.
        for (let i = 0; i < n; i++) expect(rimAt(route.lands, i / n, 0)).toBe(0);
      });
    });
  }
});
