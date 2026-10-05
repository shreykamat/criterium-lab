import { mean, normalizedPower } from "./metrics";

export interface Split {
  index: number;
  startKm: number;
  endKm: number;
  seconds: number;
  speedKph: number;
  avgPower: number | null;
  np: number | null;
  avgHr: number | null;
  /** Efficiency factor: power ÷ HR (W/bpm) */
  ef: number | null;
  avgGrade: number;
}

interface Series {
  dist: number[];
  alt: number[];
  watts: number[];
  hr: (number | null)[];
}

/** Choose a split length so a ride gets 8–20 splits: 1, 2, 5 or 10 km. */
export function splitLengthKm(totalKm: number): number {
  for (const k of [1, 2, 5, 10]) if (totalKm / k <= 20) return k;
  return 20;
}

export function distanceSplits(s: Series, splitKm?: number): Split[] {
  const n = s.dist.length;
  if (n < 2) return [];
  const total = s.dist[n - 1] - s.dist[0];
  const km = splitKm ?? splitLengthKm(total / 1000);
  const step = km * 1000;
  const out: Split[] = [];
  let a = 0;
  let target = s.dist[0] + step;
  for (let i = 1; i < n; i++) {
    const last = i === n - 1;
    if (s.dist[i] >= target || last) {
      const d = s.dist[i] - s.dist[a];
      if (d < step * 0.25 && out.length) break; // drop a tiny trailing stub
      const w = s.watts.slice(a, i);
      const hr = s.hr.slice(a, i);
      const p = mean(w);
      const h = mean(hr);
      out.push({
        index: out.length + 1,
        startKm: s.dist[a] / 1000,
        endKm: s.dist[i] / 1000,
        seconds: i - a,
        speedKph: (d / (i - a)) * 3.6,
        avgPower: p,
        np: normalizedPower(w),
        avgHr: h,
        ef: p != null && h ? p / h : null,
        avgGrade: d > 0 ? ((s.alt[i] - s.alt[a]) / d) * 100 : 0,
      });
      a = i;
      target = s.dist[i] + step;
    }
  }
  return out;
}

export interface PacingSummary {
  /** Pw:HR aerobic decoupling, %: (EF first half − EF second half) / EF first half. <5% = aerobically durable */
  decouplingPct: number | null;
  /** First-half vs second-half average power, % change */
  halfPowerDeltaPct: number | null;
  /** CV of split average power */
  splitPowerCv: number | null;
}

export function pacingSummary(s: Series): PacingSummary {
  const n = s.watts.length;
  const half = Math.floor(n / 2);
  const p1 = mean(s.watts.slice(0, half));
  const p2 = mean(s.watts.slice(half));
  const h1 = mean(s.hr.slice(0, half));
  const h2 = mean(s.hr.slice(half));
  let decoupling: number | null = null;
  if (p1 && p2 && h1 && h2) {
    const ef1 = p1 / h1;
    const ef2 = p2 / h2;
    decoupling = ((ef1 - ef2) / ef1) * 100;
  }
  const splits = distanceSplits(s)
    .map((x) => x.avgPower)
    .filter((x): x is number => x != null);
  let cv: number | null = null;
  if (splits.length >= 3) {
    const m = splits.reduce((a, b) => a + b, 0) / splits.length;
    const sd = Math.sqrt(splits.reduce((a, b) => a + (b - m) ** 2, 0) / splits.length);
    cv = m > 0 ? sd / m : null;
  }
  return {
    decouplingPct: decoupling,
    halfPowerDeltaPct: p1 && p2 ? ((p2 - p1) / p1) * 100 : null,
    splitPowerCv: cv,
  };
}
