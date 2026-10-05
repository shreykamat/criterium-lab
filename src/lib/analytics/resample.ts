import type { StreamSet } from "../strava";

export interface RawSeries {
  t: number[];
  dist: number[];
  alt: number[];
  v: number[];
  grade: number[];
  hr: (number | null)[];
  cad: (number | null)[];
  watts: (number | null)[];
  breaks: Set<number>;
}

/** Max gap that gets interpolated; longer gaps are treated as stops and dropped. */
export const STOP_GAP_SEC = 15;

/**
 * Resample Strava streams (smart- or 1 s-recorded) onto a 1 Hz moving-time grid.
 * Gaps ≤ STOP_GAP_SEC are linearly interpolated; longer gaps (café stops, auto-pause)
 * are removed and recorded in `breaks` so rolling windows don't treat them as riding.
 */
export function resample1Hz(s: StreamSet): RawSeries {
  const time = s.time ?? [];
  const n = time.length;
  const out: RawSeries = {
    t: [],
    dist: [],
    alt: [],
    v: [],
    grade: [],
    hr: [],
    cad: [],
    watts: [],
    breaks: new Set(),
  };
  if (n < 2) return out;

  const get = (arr: number[] | undefined, i: number) => (arr && arr[i] != null ? arr[i] : null);
  const lerp = (a: number | null, b: number | null, f: number) =>
    a == null ? null : b == null ? a : a + (b - a) * f;

  let movingT = 0;
  const push = (i: number, f: number, j: number) => {
    out.t.push(movingT++);
    out.dist.push(lerp(get(s.distance, i), get(s.distance, j), f) ?? 0);
    out.alt.push(lerp(get(s.altitude, i), get(s.altitude, j), f) ?? 0);
    out.v.push(Math.max(0, lerp(get(s.velocity_smooth, i), get(s.velocity_smooth, j), f) ?? 0));
    out.grade.push(lerp(get(s.grade_smooth, i), get(s.grade_smooth, j), f) ?? 0);
    out.hr.push(lerp(get(s.heartrate, i), get(s.heartrate, j), f));
    out.cad.push(lerp(get(s.cadence, i), get(s.cadence, j), f));
    out.watts.push(s.watts ? lerp(get(s.watts, i), get(s.watts, j), f) : null);
  };

  for (let i = 0; i < n - 1; i++) {
    const dt = time[i + 1] - time[i];
    const stopped = s.moving ? s.moving[i] === false && s.moving[i + 1] === false : false;
    if (stopped) continue;
    if (dt > STOP_GAP_SEC) {
      push(i, 0, i + 1);
      out.breaks.add(out.t.length);
      continue;
    }
    for (let k = 0; k < dt; k++) push(i, k / dt, i + 1);
  }
  push(n - 1, 0, n - 1);
  return out;
}

/** Centered moving average (ignores nulls). */
export function smooth(arr: number[], half: number): number[] {
  const n = arr.length;
  const out = new Array<number>(n);
  let sum = 0;
  let count = 0;
  let lo = 0;
  let hi = -1;
  for (let i = 0; i < n; i++) {
    const wantLo = Math.max(0, i - half);
    const wantHi = Math.min(n - 1, i + half);
    while (hi < wantHi) {
      hi++;
      sum += arr[hi];
      count++;
    }
    while (lo < wantLo) {
      sum -= arr[lo];
      count--;
      lo++;
    }
    out[i] = sum / count;
  }
  return out;
}
