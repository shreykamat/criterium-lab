import type { StreamSet } from "../strava";
import { resample1Hz, smooth } from "./resample";
import { virtualPower } from "./power";
import { bestMean, mean, normalizedPower, rollingMean } from "./metrics";
import { detectClimbs } from "./terrain";
import type { PowerSource, RiderModel } from "./types";

/**
 * Compact per-ride summary computed once from the full streams and cached (≤ 6 days, per
 * Strava's 7-day cache rule). Everything the history pages need — power curves, histograms,
 * surges, durability, terrain split, data-quality flags — without re-fetching streams.
 * FTP-dependent numbers (IF, TSS, zones, surge counts) are NOT stored; they're recomputed
 * from these fields so changing FTP doesn't require a resync.
 */
export const DERIVED_VERSION = 2;

export const CURVE_SECS = [5, 15, 30, 60, 120, 180, 300, 480, 600, 720, 1200, 1800, 2400, 3600] as const;
export const CLIMB_SECS = [180, 300, 480, 600, 720, 1200, 1800] as const;
export const POWER_BIN_W = 10;
export const POWER_BINS = 100; // 0–990+ W
export const HR_BIN_MIN = 60;
export const HR_BIN = 5;
export const HR_BINS = 31; // 60–215 bpm

export type QualityFlag =
  | "no_hr"
  | "hr_dropouts"
  | "hr_spikes"
  | "gps_spikes"
  | "elevation_noise"
  | "indoor_no_power"
  | "short";

export const QUALITY_LABEL: Record<QualityFlag, string> = {
  no_hr: "No heart rate",
  hr_dropouts: "HR dropouts",
  hr_spikes: "HR spikes",
  gps_spikes: "GPS speed spikes",
  elevation_noise: "Noisy elevation",
  indoor_no_power: "Indoor, no power",
  short: "Very short",
};

export const QUALITY_HELP: Record<QualityFlag, string> = {
  no_hr: "Less than half the ride has heart-rate data — strap not worn or not paired.",
  hr_dropouts: "The HR signal drops out for more than 5% of the ride (dry or loose strap).",
  hr_spikes: "Implausible HR jumps — often the strap locking onto cadence early in a ride.",
  gps_spikes: "Speed jumps that no bike can do; modelled power on this ride is unreliable.",
  elevation_noise: "Elevation zig-zags far more than the road does; gradient and climb numbers are inflated.",
  indoor_no_power: "Indoor ride without a power meter: no gradient or real speed, so power can't be modelled.",
  short: "Under 15 minutes of riding.",
};

/** Flags that make the ride's power numbers untrustworthy. */
export const POWER_BAD: QualityFlag[] = ["gps_spikes", "indoor_no_power", "short"];
/** Flags that make the ride's heart-rate numbers untrustworthy. */
export const HR_BAD: QualityFlag[] = ["no_hr", "hr_spikes"];

export interface RideDerived {
  v: number;
  /** hash of the rider-model fields that affect modelled power */
  model: string;
  id: number;
  date: string;
  local: string;
  movingSec: number;
  distanceKm: number;
  source: PowerSource | "none";
  avgP: number | null;
  np: number | null;
  /** best mean power (W) by duration in seconds */
  curve: Partial<Record<number, number>>;
  /** best 5-min power where the road averaged ≥ 3% (modelled power is most reliable there) */
  climb300: number | null;
  /**
   * Best power over CLIMBING windows only (3–30 min), where the road averaged ≥ 3% (≥ 2% for
   * 20 min+). Gravity dominates there, so modelled power isn't inflated by drafting or wind.
   */
  climbCurve: Partial<Record<number, number>>;
  /** seconds per 10 W bin */
  hist: number[];
  avgHr: number | null;
  maxHr: number | null;
  /** best mean HR (bpm) for 60 s / 300 s / 1200 s */
  hrCurve: Partial<Record<number, number>>;
  /** seconds per 5 bpm bin from 60 bpm */
  hrHist: number[];
  /** top non-overlapping 10-second powers, descending (for surge counts at any FTP) */
  efforts10: number[];
  firstHalfP: number | null;
  secondHalfP: number | null;
  firstHalfHr: number | null;
  secondHalfHr: number | null;
  /** mean power over the final 10% of moving time ("finishing strength") */
  last10P: number | null;
  /** mean power & time on climbs (≥ 3%) and flats (|g| < 1%) */
  pClimb: number | null;
  secClimb: number;
  pFlat: number | null;
  secFlat: number;
  vFlatKph: number | null;
  climbs: number;
  bestVam: number | null;
  quality: QualityFlag[];
}

/** Short stable hash of the model fields that change modelled power. */
export function modelHash(m: RiderModel): string {
  const key = [m.riderMass, m.equipmentMass, m.cda, m.crr, m.rho, m.eta].map((x) => x.toFixed(4)).join("|");
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function topNonOverlapping(arr: number[], win: number, count: number): number[] {
  const roll = rollingMean(arr, win);
  const used = new Uint8Array(arr.length);
  const out: number[] = [];
  const order = Array.from(roll.keys()).filter((i) => i >= win - 1).sort((a, b) => roll[b] - roll[a]);
  for (const i of order) {
    if (out.length >= count) break;
    let free = true;
    for (let k = i - win + 1; k <= i; k++) if (used[k]) { free = false; break; }
    if (!free) continue;
    for (let k = i - win + 1; k <= i; k++) used[k] = 1;
    out.push(Math.round(roll[i]));
  }
  return out;
}

function hist(values: (number | null)[], start: number, width: number, bins: number): number[] {
  const h = new Array(bins).fill(0);
  for (const v of values) {
    if (v == null || !Number.isFinite(v)) continue;
    const b = Math.max(0, Math.min(bins - 1, Math.floor((v - start) / width)));
    h[b]++;
  }
  return h;
}

export interface DeriveMeta {
  id: number;
  date: string;
  local: string;
  trainer: boolean;
}

export function deriveRide(streams: StreamSet, model: RiderModel, meta: DeriveMeta): RideDerived {
  const r = resample1Hz(streams);
  const n = r.t.length;
  const base: RideDerived = {
    v: DERIVED_VERSION,
    model: modelHash(model),
    id: meta.id,
    date: meta.date,
    local: meta.local,
    movingSec: n,
    distanceKm: n ? (r.dist[n - 1] - r.dist[0]) / 1000 : 0,
    source: "none",
    avgP: null,
    np: null,
    curve: {},
    climb300: null,
    climbCurve: {},
    hist: [],
    avgHr: null,
    maxHr: null,
    hrCurve: {},
    hrHist: [],
    efforts10: [],
    firstHalfP: null,
    secondHalfP: null,
    firstHalfHr: null,
    secondHalfHr: null,
    last10P: null,
    pClimb: null,
    secClimb: 0,
    pFlat: null,
    secFlat: 0,
    vFlatKph: null,
    climbs: 0,
    bestVam: null,
    quality: [],
  };
  const q = new Set<QualityFlag>();
  if (n < 15 * 60) q.add("short");
  if (n < 60) {
    base.quality = [...q];
    return base;
  }

  // ---------------------------------------------------------- power
  const measured = r.watts.some((w) => w != null && w > 0);
  let watts: number[] | null = null;
  if (measured) {
    watts = r.watts.map((w) => w ?? 0);
    base.source = "measured";
  } else if (!meta.trainer) {
    watts = virtualPower(r.v, r.grade, model).total;
    base.source = "modelled";
  } else {
    q.add("indoor_no_power");
  }

  // ---------------------------------------------------------- quality: GPS & elevation
  if (!meta.trainer) {
    let spikes = 0;
    for (let i = 1; i < n; i++) {
      if (r.v[i] > 25 && r.grade[i] > -3) spikes++;
      else if (Math.abs(r.v[i] - r.v[i - 1]) > 4) spikes++;
    }
    if (spikes / n > 0.005) q.add("gps_spikes");
    let rawGain = 0;
    let smoothGain = 0;
    const sAlt = smooth(r.alt, 15);
    for (let i = 1; i < n; i++) {
      if (r.alt[i] > r.alt[i - 1]) rawGain += r.alt[i] - r.alt[i - 1];
      if (sAlt[i] > sAlt[i - 1]) smoothGain += sAlt[i] - sAlt[i - 1];
    }
    if (rawGain > 50 && rawGain / Math.max(1, smoothGain) > 1.6) q.add("elevation_noise");
  }

  if (watts) {
    base.avgP = mean(watts);
    base.np = normalizedPower(watts);
    for (const s of CURVE_SECS) {
      const b = bestMean(watts, s);
      if (b != null) base.curve[s] = Math.round(b);
    }
    // best efforts on sustained climbs only
    if (!meta.trainer) {
      for (const s of CLIMB_SECS) {
        if (n < s) break;
        const minGrade = s >= 1200 ? 2 : 3;
        const rw = rollingMean(watts, s);
        const rg = rollingMean(r.grade, s);
        let best = -1;
        for (let i = s - 1; i < n; i++) if (rg[i] >= minGrade && rw[i] > best) best = rw[i];
        if (best > 0) base.climbCurve[s] = Math.round(best);
      }
      base.climb300 = base.climbCurve[300] ?? null;
    }
    base.hist = hist(watts, 0, POWER_BIN_W, POWER_BINS);
    base.efforts10 = topNonOverlapping(watts, 10, 30);
    const half = Math.floor(n / 2);
    base.firstHalfP = mean(watts.slice(0, half));
    base.secondHalfP = mean(watts.slice(half));
    base.last10P = mean(watts.slice(Math.floor(n * 0.9)));

    if (!meta.trainer) {
      let pc = 0, sc = 0, pf = 0, sf = 0, vf = 0;
      for (let i = 0; i < n; i++) {
        const g = r.grade[i];
        if (g >= 3) { pc += watts[i]; sc++; }
        else if (Math.abs(g) < 1) { pf += watts[i]; sf++; vf += r.v[i]; }
      }
      base.pClimb = sc ? pc / sc : null;
      base.secClimb = sc;
      base.pFlat = sf ? pf / sf : null;
      base.secFlat = sf;
      base.vFlatKph = sf ? (vf / sf) * 3.6 : null;
      const climbs = detectClimbs({ dist: r.dist, alt: r.alt, grade: r.grade, watts, hr: r.hr }, model.riderMass);
      base.climbs = climbs.length;
      base.bestVam = climbs.length ? Math.round(Math.max(...climbs.map((c) => c.vam))) : null;
    }
  }

  // ---------------------------------------------------------- heart rate
  const hrPresent = r.hr.filter((h) => h != null && h > 0).length;
  if (hrPresent < n * 0.5) {
    q.add("no_hr");
  } else {
    const hrVals = r.hr.map((h) => (h != null && h > 0 ? h : null));
    const drop = hrVals.filter((h) => h == null).length;
    if (drop / n > 0.05) q.add("hr_dropouts");
    let spikes = 0;
    for (let i = 5; i < n; i++) {
      const a = hrVals[i];
      const b = hrVals[i - 5];
      if (a != null && (a > 205 || (b != null && Math.abs(a - b) > 35))) spikes++;
    }
    if (spikes / n > 0.01) q.add("hr_spikes");
    const filled = hrVals.map((h, i) => h ?? hrVals[i - 1] ?? 0);
    base.avgHr = mean(hrVals);
    base.maxHr = Math.max(...(hrVals.filter((h) => h != null) as number[]));
    for (const s of [60, 300, 1200]) {
      const b = bestMean(filled, s);
      if (b != null) base.hrCurve[s] = Math.round(b);
    }
    base.hrHist = hist(hrVals, HR_BIN_MIN, HR_BIN, HR_BINS);
    const half = Math.floor(n / 2);
    base.firstHalfHr = mean(hrVals.slice(0, half));
    base.secondHalfHr = mean(hrVals.slice(half));
  }

  base.quality = [...q];
  // keep numbers compact
  for (const k of ["avgP", "np", "avgHr", "firstHalfP", "secondHalfP", "firstHalfHr", "secondHalfHr", "last10P", "pClimb", "pFlat", "vFlatKph"] as const) {
    const v = base[k];
    if (v != null) (base as unknown as Record<string, number>)[k] = Math.round(v * 10) / 10;
  }
  base.distanceKm = Math.round(base.distanceKm * 100) / 100;
  return base;
}

export const powerOk = (d: RideDerived) => d.source !== "none" && !d.quality.some((f) => POWER_BAD.includes(f));
export const hrOk = (d: RideDerived) => d.avgHr != null && !d.quality.some((f) => HR_BAD.includes(f));
