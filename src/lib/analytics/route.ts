import type { RiderModel } from "./types";
import { smooth } from "./resample";
import { detectClimbs } from "./terrain";

const G = 9.80665;

/**
 * Steady-state speed (m/s) for crank power P on a grade: solves
 *   η·P = m·g·v·(sinθ + Crr·cosθ) + ½·ρ·CdA·v³
 * The right side is monotonic on its rising branch, so bisection on [0, 40] m/s is safe.
 */
export function speedForPower(P: number, gradePct: number, m: RiderModel): number {
  const mass = m.riderMass + m.equipmentMass;
  const th = Math.atan(gradePct / 100);
  const k1 = mass * G * (Math.sin(th) + m.crr * Math.cos(th));
  const k3 = 0.5 * m.rho * m.cda;
  const target = m.eta * P;
  const f = (v: number) => k1 * v + k3 * v * v * v - target;
  // On descents f dips below zero first; find the root on the rising branch.
  let lo = k1 < 0 ? Math.sqrt(-k1 / (3 * k3)) : 0;
  let hi = 40;
  if (f(lo) > 0) return lo; // only when P≈0 on a flat: no motion
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Steady-state crank power needed to hold speed v (m/s) on a grade (inverse of speedForPower). */
export function powerForSpeed(v: number, gradePct: number, m: RiderModel): number {
  const mass = m.riderMass + m.equipmentMass;
  const th = Math.atan(gradePct / 100);
  const wheel = mass * G * v * (Math.sin(th) + m.crr * Math.cos(th)) + 0.5 * m.rho * m.cda * v ** 3;
  return Math.max(0, wheel / m.eta);
}

export interface PacingPlan {
  /** Target power on climbs and flats, W */
  power: number;
  /** Extra effort on climbs ≥ 3% as a fraction (0.1 = +10%) */
  climbBoost: number;
  /** Speed cap on descents, km/h (bends, traffic, road surface) */
  maxDescentKph: number;
  /** Grade below which the rider coasts (no pedalling), % */
  coastBelowPct: number;
}

export const DEFAULT_PLAN: Omit<PacingPlan, "power"> = {
  climbBoost: 0.05,
  maxDescentKph: 50,
  coastBelowPct: -4,
};

export function powerAt(gradePct: number, plan: PacingPlan): number {
  if (gradePct <= plan.coastBelowPct) return 0;
  if (gradePct >= 3) return plan.power * (1 + plan.climbBoost);
  if (gradePct < 0) {
    // taper from full power at 0% to zero at the coasting grade
    return plan.power * (1 - gradePct / plan.coastBelowPct);
  }
  return plan.power;
}

export interface RouteSegment {
  km: number;
  alt: number;
  grade: number;
  power: number;
  speedKph: number;
  /** cumulative moving time at segment end, s */
  t: number;
}

export interface RouteClimb {
  startKm: number;
  lengthKm: number;
  gain: number;
  avgGrade: number;
  maxGrade: number;
  seconds: number;
  vam: number;
  avgPower: number;
  wkg: number;
}

export interface RouteSimulation {
  distanceKm: number;
  gain: number;
  seconds: number;
  avgSpeedKph: number;
  avgPower: number;
  /** Work at the cranks, kJ (≈ kcal burned) */
  kj: number;
  segments: RouteSegment[];
  climbs: RouteClimb[];
}

const SEG_M = 50;

/** Resample a route (distance, altitude) to fixed 50 m segments with smoothed grade. */
export function resampleRoute(distance: number[], altitude: number[]) {
  const n = distance.length;
  const total = distance[n - 1] - distance[0];
  const count = Math.max(2, Math.floor(total / SEG_M) + 1);
  const d: number[] = [];
  const a: number[] = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const x = distance[0] + Math.min(total, i * SEG_M);
    while (j < n - 2 && distance[j + 1] < x) j++;
    const span = distance[j + 1] - distance[j];
    const f = span > 0 ? (x - distance[j]) / span : 0;
    d.push(x);
    a.push(altitude[j] + (altitude[j + 1] - altitude[j]) * Math.max(0, Math.min(1, f)));
  }
  const alt = smooth(a, 3); // ±150 m window removes DEM steps without flattening real ramps
  const grade = alt.map((_, i) => {
    if (i === 0) return 0;
    const dd = d[i] - d[i - 1];
    return dd > 0 ? Math.max(-20, Math.min(20, ((alt[i] - alt[i - 1]) / dd) * 100)) : 0;
  });
  return { d, alt, grade };
}

export function simulateRoute(distance: number[], altitude: number[], model: RiderModel, plan: PacingPlan): RouteSimulation | null {
  if (distance.length < 2 || altitude.length !== distance.length) return null;
  const { d, alt, grade } = resampleRoute(distance, altitude);
  const vmax = plan.maxDescentKph / 3.6;
  const segments: RouteSegment[] = [];
  let t = 0;
  let work = 0;
  let gain = 0;
  for (let i = 0; i < d.length; i++) {
    const dd = i === 0 ? 0 : d[i] - d[i - 1];
    const P = powerAt(grade[i], plan);
    let v = speedForPower(P, grade[i], model);
    if (v > vmax) v = vmax;
    v = Math.max(v, 1.5); // walking-pace floor for absurd ramps
    const dt = dd / v;
    t += dt;
    work += P * dt;
    if (i > 0 && alt[i] > alt[i - 1]) gain += alt[i] - alt[i - 1];
    segments.push({ km: d[i] / 1000, alt: alt[i], grade: grade[i], power: P, speedKph: v * 3.6, t });
  }
  const distanceKm = (d[d.length - 1] - d[0]) / 1000;

  // Climb detection reuses the ride detector; time comes from the simulation.
  const climbs = detectClimbs(
    { dist: d, alt, grade, watts: segments.map((s) => s.power), hr: segments.map(() => null) },
    model.riderMass,
  ).map((c) => {
    const seconds = segments[c.endIdx].t - segments[c.startIdx].t;
    let pw = 0;
    for (let i = c.startIdx + 1; i <= c.endIdx; i++) pw += segments[i].power * (segments[i].t - segments[i - 1].t);
    const avgPower = seconds > 0 ? pw / seconds : 0;
    return {
      startKm: c.startKm,
      lengthKm: c.lengthKm,
      gain: c.gain,
      avgGrade: c.avgGrade,
      maxGrade: c.maxGrade,
      seconds,
      vam: seconds > 0 ? (c.gain / seconds) * 3600 : 0,
      avgPower,
      wkg: avgPower / model.riderMass,
    };
  });

  return {
    distanceKm,
    gain,
    seconds: t,
    avgSpeedKph: t > 0 ? (distanceKm / t) * 3600 : 0,
    avgPower: t > 0 ? work / t : 0,
    kj: work / 1000,
    segments,
    climbs,
  };
}

/**
 * Sensitivity of the physics estimate to the rider model: re-run with a slower setup
 * (CdA +0.03, Crr +0.001) and a faster one (CdA −0.03, Crr −0.001).
 */
export function sensitivity(distance: number[], altitude: number[], model: RiderModel, plan: PacingPlan): [number, number] | null {
  const fast = simulateRoute(distance, altitude, { ...model, cda: model.cda - 0.03, crr: Math.max(0.002, model.crr - 0.001) }, plan);
  const slow = simulateRoute(distance, altitude, { ...model, cda: model.cda + 0.03, crr: model.crr + 0.001 }, plan);
  return fast && slow ? [fast.seconds, slow.seconds] : null;
}
