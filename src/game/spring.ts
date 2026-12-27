/** The two ways everything on a bending picture moves (puppet.ts, arm.ts): after a target on a spring, and home within a given time. */

export interface Spring {
  x: number;
  v: number;
}

/** Exact step of a damped spring (ζ < 1) toward `to`: the same path at any frame rate. */
export function stepSpring(s: Spring, to: number, dt: number, zeta: number, hz: number): void {
  const w = 2 * Math.PI * hz;
  const wd = w * Math.sqrt(1 - zeta * zeta);
  const e = Math.exp(-zeta * w * dt);
  const c = Math.cos(wd * dt);
  const n = Math.sin(wd * dt);
  const d = s.x - to;
  const b = (s.v + zeta * w * d) / wd;
  s.x = to + e * (d * c + b * n);
  s.v = e * ((b * wd - zeta * w * d) * c - (d * wd + zeta * w * b) * n);
}

export const lag = (from: number, to: number, dt: number, tau: number): number => to + (from - to) * Math.exp(-dt / tau);

/** The way home: from the pose and speed it had to a standstill at `rest`, in `T` seconds (a quintic). */
export class Homing<P extends object> {
  t = 0;
  readonly T: number;
  private readonly from: P;
  private readonly speed: P;
  private readonly rest: Readonly<P>;

  constructor(from: P, speed: P, rest: Readonly<P>, ms: number) {
    this.from = { ...from };
    this.speed = { ...speed };
    this.rest = rest;
    this.T = Math.max(0.001, ms / 1000);
  }

  get done(): boolean {
    return this.t >= this.T;
  }

  step(dt: number, out: P): void {
    this.t += dt;
    const u = Math.min(1, this.t / this.T);
    const a = u >= 1 ? 0 : 1 - u * u * u * (10 - 15 * u + 6 * u * u);
    const b = u >= 1 ? 0 : this.T * (u - u * u * u * (6 - 8 * u + 3 * u * u));
    for (const k of Object.keys(this.rest) as Array<keyof P>) {
      const home = this.rest[k] as number;
      (out[k] as number) = home + ((this.from[k] as number) - home) * a + (this.speed[k] as number) * b;
    }
  }
}
