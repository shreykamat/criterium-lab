/** Descriptive statistics and period grouping for ride summaries. */

export interface Summary {
  n: number;
  sum: number;
  mean: number | null;
  median: number | null;
  std: number | null;
  min: number | null;
  max: number | null;
  p25: number | null;
  p75: number | null;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/** Sample statistics (std uses n−1). Nulls/NaN are ignored. */
export function summarize(values: readonly (number | null | undefined)[]): Summary {
  const v = values.filter((x): x is number => x != null && Number.isFinite(x));
  const n = v.length;
  if (!n) return { n: 0, sum: 0, mean: null, median: null, std: null, min: null, max: null, p25: null, p75: null };
  const sorted = [...v].sort((a, b) => a - b);
  const sum = v.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const std = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
  return {
    n,
    sum,
    mean,
    median: quantile(sorted, 0.5),
    std,
    min: sorted[0],
    max: sorted[n - 1],
    p25: quantile(sorted, 0.25),
    p75: quantile(sorted, 0.75),
  };
}

export type Period = "week" | "month" | "year";

/** Start of the period containing `d` (UTC, Monday-based weeks), as yyyy-mm-dd. */
export function periodKey(d: Date, period: Period): string {
  const y = d.getUTCFullYear();
  if (period === "year") return `${y}-01-01`;
  if (period === "month") return `${y}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const x = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x.toISOString().slice(0, 10);
}

export function periodLabel(key: string, period: Period): string {
  const d = new Date(`${key}T00:00:00Z`);
  if (period === "year") return String(d.getUTCFullYear());
  if (period === "month") return d.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/** Every period key from `from` to `to` inclusive, so empty periods still appear. */
export function periodRange(from: Date, to: Date, period: Period): string[] {
  const keys: string[] = [];
  let cur = new Date(`${periodKey(from, period)}T00:00:00Z`);
  const end = periodKey(to, period);
  for (let guard = 0; guard < 2000; guard++) {
    const k = cur.toISOString().slice(0, 10);
    keys.push(k);
    if (k >= end) break;
    if (period === "week") cur.setUTCDate(cur.getUTCDate() + 7);
    else if (period === "month") cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 1));
    else cur = new Date(Date.UTC(cur.getUTCFullYear() + 1, 0, 1));
  }
  return keys;
}

export function groupBy<T>(items: T[], date: (t: T) => Date, period: Period): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = periodKey(date(it), period);
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(it);
  }
  return m;
}

/** Least-squares slope of y on x with its standard error (for "x per unit" trend statements). */
export function slope(x: number[], y: number[]): { slope: number; se: number; intercept: number; n: number; r: number } | null {
  const n = x.length;
  if (n < 5) return null;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (x[i] - mx) ** 2;
    sxy += (x[i] - mx) * (y[i] - my);
    syy += (y[i] - my) ** 2;
  }
  if (sxx === 0) return null;
  const b = sxy / sxx;
  const a = my - b * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (y[i] - a - b * x[i]) ** 2;
  return {
    slope: b,
    intercept: a,
    se: Math.sqrt(sse / (n - 2) / sxx),
    n,
    r: syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0,
  };
}
