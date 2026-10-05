import type { RiderModel } from "./types";
import { smooth } from "./resample";

const G = 9.80665;

export interface PowerComponents {
  total: number[];
  gravity: number[];
  rolling: number[];
  aero: number[];
  kinetic: number[];
}

/**
 * Physics-based virtual power, 1 Hz input:
 *   P_wheel = m·g·v·sinθ + Crr·m·g·v·cosθ + ½·ρ·CdA·v³ + m·v·dv/dt
 *   P_crank = P_wheel / η, floored at 0 (coasting/braking)
 * No wind term — still air assumed, so accuracy is best on steady climbs where gravity dominates.
 */
export function virtualPower(v: number[], gradePct: number[], m: RiderModel): PowerComponents {
  const n = v.length;
  const mass = m.riderMass + m.equipmentMass;
  // Strava's grade_smooth is already smoothed; a light 5 s pass removes residual GPS jitter.
  const g = smooth(gradePct, 2);
  const vs = smooth(v, 1);
  const res: PowerComponents = {
    total: new Array(n),
    gravity: new Array(n),
    rolling: new Array(n),
    aero: new Array(n),
    kinetic: new Array(n),
  };
  for (let i = 0; i < n; i++) {
    const theta = Math.atan(g[i] / 100);
    const vi = vs[i];
    // Clamp to ±1 m/s² — real road acceleration rarely exceeds this; larger values are GPS noise.
    const dv = i > 0 ? Math.max(-1, Math.min(1, vs[i] - vs[i - 1])) : 0;
    const grav = mass * G * vi * Math.sin(theta);
    const roll = m.crr * mass * G * vi * Math.cos(theta);
    const aero = 0.5 * m.rho * m.cda * vi * vi * vi;
    const kin = mass * vi * dv; // dt = 1 s
    const wheel = grav + roll + aero + kin;
    res.gravity[i] = grav;
    res.rolling[i] = roll;
    res.aero[i] = aero;
    res.kinetic[i] = kin;
    res.total[i] = Math.min(2000, Math.max(0, wheel / m.eta));
  }
  // Kinetic term is noisy at 1 Hz; a 3 s smooth on the final output matches what a
  // power meter's own averaging would show without hiding real surges.
  res.total = smooth(res.total, 1).map((p) => Math.max(0, p));
  return res;
}
