/** Mean of a numeric array (nulls skipped). */
export function mean(arr: readonly (number | null)[]): number | null {
  let s = 0;
  let c = 0;
  for (const x of arr) {
    if (x != null && Number.isFinite(x)) {
      s += x;
      c++;
    }
  }
  return c ? s / c : null;
}

/** Trailing rolling mean over `win` samples (1 Hz → seconds). First win-1 values use partial windows. */
export function rollingMean(arr: readonly number[], win: number): number[] {
  const out = new Array<number>(arr.length);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    sum += arr[i];
    if (i >= win) sum -= arr[i - win];
    out[i] = sum / Math.min(i + 1, win);
  }
  return out;
}

/**
 * Normalized Power (Coggan): 30 s rolling mean → 4th power → mean → 4th root.
 * Only full 30 s windows are used.
 */
export function normalizedPower(watts: readonly number[]): number | null {
  if (watts.length < 30) return null;
  const r = rollingMean(watts, 30);
  let s = 0;
  let c = 0;
  for (let i = 29; i < r.length; i++) {
    s += r[i] ** 4;
    c++;
  }
  return c ? (s / c) ** 0.25 : null;
}

/** Best mean value over a window of `dur` samples (prefix sums, O(n)). */
export function bestMean(arr: readonly number[], dur: number): number | null {
  if (arr.length < dur || dur <= 0) return null;
  let sum = 0;
  for (let i = 0; i < dur; i++) sum += arr[i];
  let best = sum;
  for (let i = dur; i < arr.length; i++) {
    sum += arr[i] - arr[i - dur];
    if (sum > best) best = sum;
  }
  return best / dur;
}

export const CURVE_DURATIONS = [5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600] as const;

export interface CurvePoint {
  sec: number;
  watts: number;
  wkg: number;
}

export function powerCurve(watts: readonly number[], riderMass: number): CurvePoint[] {
  const out: CurvePoint[] = [];
  for (const sec of CURVE_DURATIONS) {
    const w = bestMean(watts, sec);
    if (w != null) out.push({ sec, watts: w, wkg: w / riderMass });
  }
  return out;
}

export interface LoadMetrics {
  avgPower: number;
  np: number;
  vi: number;
  if: number;
  tss: number;
  kj: number;
  /** HR-based TSS (hrTSS) when LTHR is known */
  hrTss: number | null;
}

export function loadMetrics(
  watts: readonly number[],
  hr: readonly (number | null)[],
  ftp: number,
  lthr: number | null,
): LoadMetrics | null {
  const avg = mean(watts);
  const np = normalizedPower(watts);
  if (avg == null || np == null || ftp <= 0) return null;
  const sec = watts.length;
  const intensity = np / ftp;
  const tss = ((sec * np * intensity) / (ftp * 3600)) * 100;
  let hrTss: number | null = null;
  const avgHr = mean(hr);
  if (lthr && avgHr) {
    // Simplified hrTSS: (duration_h) × (avgHR/LTHR)² × 100
    hrTss = (sec / 3600) * (avgHr / lthr) ** 2 * 100;
  }
  return {
    avgPower: avg,
    np,
    vi: np / avg,
    if: intensity,
    tss,
    kj: (avg * sec) / 1000,
    hrTss,
  };
}

/** Coggan 7-zone power model as fractions of FTP. */
export const POWER_ZONES = [
  { name: "Z1 Active recovery", lo: 0, hi: 0.55 },
  { name: "Z2 Endurance", lo: 0.55, hi: 0.75 },
  { name: "Z3 Tempo", lo: 0.75, hi: 0.9 },
  { name: "Z4 Threshold", lo: 0.9, hi: 1.05 },
  { name: "Z5 VO₂max", lo: 1.05, hi: 1.2 },
  { name: "Z6 Anaerobic", lo: 1.2, hi: 1.5 },
  { name: "Z7 Neuromuscular", lo: 1.5, hi: Infinity },
];

export interface ZoneTime {
  name: string;
  lo: number;
  hi: number | null;
  seconds: number;
  pct: number;
}

/** Time in each zone. `bounds` are absolute [lo, hi) pairs. */
export function timeInZones(
  values: readonly (number | null)[],
  bounds: { name: string; lo: number; hi: number }[],
): ZoneTime[] {
  const secs = bounds.map(() => 0);
  let total = 0;
  for (const x of values) {
    if (x == null) continue;
    total++;
    const z = bounds.findIndex((b) => x >= b.lo && x < b.hi);
    if (z >= 0) secs[z]++;
    else if (x >= bounds[bounds.length - 1].lo) secs[bounds.length - 1]++;
  }
  return bounds.map((b, i) => ({
    name: b.name,
    lo: b.lo,
    hi: Number.isFinite(b.hi) ? b.hi : null,
    seconds: secs[i],
    pct: total ? secs[i] / total : 0,
  }));
}
