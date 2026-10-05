import { mean } from "./metrics";

export const GRADE_BANDS = [
  { label: "< −2%", lo: -Infinity, hi: -2 },
  { label: "−2–2%", lo: -2, hi: 2 },
  { label: "2–4%", lo: 2, hi: 4 },
  { label: "4–6%", lo: 4, hi: 6 },
  { label: "6–8%", lo: 6, hi: 8 },
  { label: "≥ 8%", lo: 8, hi: Infinity },
] as const;

export interface GradeBandStat {
  label: string;
  seconds: number;
  distanceKm: number;
  avgSpeedKph: number | null;
  avgPower: number | null;
  avgHr: number | null;
  /** Vertical ascent rate, m/h (only meaningful on climbing bands) */
  vam: number | null;
}

interface Series {
  dist: number[];
  alt: number[];
  grade: number[];
  watts: number[];
  hr: (number | null)[];
}

export function gradeBands(s: Series): GradeBandStat[] {
  return GRADE_BANDS.map((b) => {
    const idx: number[] = [];
    for (let i = 1; i < s.grade.length; i++) {
      if (s.grade[i] >= b.lo && s.grade[i] < b.hi) idx.push(i);
    }
    let d = 0;
    let gain = 0;
    for (const i of idx) {
      d += Math.max(0, s.dist[i] - s.dist[i - 1]);
      gain += Math.max(0, s.alt[i] - s.alt[i - 1]);
    }
    const sec = idx.length;
    return {
      label: b.label,
      seconds: sec,
      distanceKm: d / 1000,
      avgSpeedKph: sec ? (d / sec) * 3.6 : null,
      avgPower: mean(idx.map((i) => s.watts[i])),
      avgHr: mean(idx.map((i) => s.hr[i])),
      vam: sec && b.lo >= 2 ? (gain / sec) * 3600 : null,
    };
  });
}

export interface Climb {
  startKm: number;
  lengthKm: number;
  gain: number;
  avgGrade: number;
  maxGrade: number;
  seconds: number;
  vam: number;
  avgPower: number | null;
  wkg: number | null;
  avgHr: number | null;
  /** Coefficient of variation of 30 s power across the climb — lower = steadier pacing */
  pacingCv: number | null;
  startIdx: number;
  endIdx: number;
}

/**
 * Climb detection on 100 m chunks: chunks ≥ 3% start/extend a climb; one chunk down to 1%
 * is tolerated (false flats). Keep climbs ≥ 500 m long with ≥ 25 m gain.
 */
export function detectClimbs(s: Series, riderMass: number): Climb[] {
  const CHUNK = 100;
  const n = s.dist.length;
  if (n < 2) return [];
  // chunk boundaries as sample indices
  const bounds: number[] = [0];
  let next = s.dist[0] + CHUNK;
  for (let i = 1; i < n; i++) {
    if (s.dist[i] >= next) {
      bounds.push(i);
      next = s.dist[i] + CHUNK;
    }
  }
  if (bounds[bounds.length - 1] !== n - 1) bounds.push(n - 1);

  const chunkGrade = (k: number) => {
    const a = bounds[k];
    const b = bounds[k + 1];
    const dd = s.dist[b] - s.dist[a];
    return dd > 0 ? ((s.alt[b] - s.alt[a]) / dd) * 100 : 0;
  };

  const raw: { a: number; b: number }[] = [];
  let start = -1;
  let lastGood = -1;
  let tolerance = 1;
  for (let k = 0; k < bounds.length - 1; k++) {
    const g = chunkGrade(k);
    if (g >= 3) {
      if (start < 0) start = k;
      lastGood = k;
      tolerance = 1;
    } else if (start >= 0 && g >= 1 && tolerance > 0) {
      tolerance--;
    } else if (start >= 0) {
      raw.push({ a: bounds[start], b: bounds[lastGood + 1] });
      start = -1;
      tolerance = 1;
    }
  }
  if (start >= 0) raw.push({ a: bounds[start], b: bounds[lastGood + 1] });

  // Ghats undulate: merge climbs separated by easier road that is still rising (≥ 1% over
  // ≤ 2 km) or is a short dip (≤ 600 m, losing ≤ 10 m).
  const merged: { a: number; b: number }[] = [];
  for (const c of raw) {
    const prev = merged[merged.length - 1];
    const gap = prev ? s.dist[c.a] - s.dist[prev.b] : Infinity;
    const rise = prev ? s.alt[c.a] - s.alt[prev.b] : 0;
    const stillClimbing = gap <= 2000 && gap > 0 && (rise / gap) * 100 >= 1;
    const shortDip = gap <= 600 && rise >= -10;
    if (prev && (stillClimbing || shortDip)) {
      prev.b = c.b;
    } else {
      merged.push({ ...c });
    }
  }

  const out: Climb[] = [];
  for (const { a, b } of merged) {
    const len = s.dist[b] - s.dist[a];
    const gain = s.alt[b] - s.alt[a];
    if (len < 500 || gain < 25) continue;
    const seconds = b - a;
    const w = s.watts.slice(a, b + 1);
    const avgP = mean(w);
    // 30 s block means for pacing variability
    const blocks: number[] = [];
    for (let i = 0; i + 30 <= w.length; i += 30) blocks.push(mean(w.slice(i, i + 30))!);
    let cv: number | null = null;
    if (blocks.length >= 3) {
      const m = blocks.reduce((x, y) => x + y, 0) / blocks.length;
      const sd = Math.sqrt(blocks.reduce((x, y) => x + (y - m) ** 2, 0) / blocks.length);
      cv = m > 0 ? sd / m : null;
    }
    let maxG = -Infinity;
    for (let i = a; i <= b; i++) maxG = Math.max(maxG, s.grade[i]);
    out.push({
      startKm: s.dist[a] / 1000,
      lengthKm: len / 1000,
      gain,
      avgGrade: (gain / len) * 100,
      maxGrade: maxG,
      seconds,
      vam: seconds ? (gain / seconds) * 3600 : 0,
      avgPower: avgP,
      wkg: avgP != null ? avgP / riderMass : null,
      avgHr: mean(s.hr.slice(a, b + 1)),
      pacingCv: cv,
      startIdx: a,
      endIdx: b,
    });
  }
  return out;
}
