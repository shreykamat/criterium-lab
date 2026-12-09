import { CURVE_SECS, POWER_BIN_W, hrOk, powerOk, type RideDerived } from "./derived";
import { POWER_ZONES } from "./metrics";
import { fitOLS } from "./regression";
import { summarize, type Summary } from "./stats";
import type { RideRecord } from "./rides";

// ================================================================ training load

export function tssOf(d: RideDerived, ftp: number): number | null {
  if (!powerOk(d) || d.np == null || ftp <= 0) return null;
  const IF = d.np / ftp;
  return ((d.movingSec * d.np * IF) / (ftp * 3600)) * 100;
}

/** hrTSS from ride averages when there's no usable power: hours × (avgHR/LTHR)² × 100. */
export function hrTssOf(movingSec: number, avgHr: number | null, lthr: number): number | null {
  if (!avgHr || lthr <= 0) return null;
  return (movingSec / 3600) * (avgHr / lthr) ** 2 * 100;
}

export interface LoadDay {
  date: string;
  tss: number;
  ctl: number;
  atl: number;
  tsb: number;
}

/**
 * Banister/Coggan performance-management model on daily TSS:
 * CTL ("fitness") = 42-day exponentially weighted average, ATL ("fatigue") = 7-day,
 * TSB ("form") = yesterday's CTL − ATL.
 */
export function fitnessSeries(daily: Map<string, number>, from: string, to: string): LoadDay[] {
  const out: LoadDay[] = [];
  let ctl = 0;
  let atl = 0;
  const kC = 1 - Math.exp(-1 / 42);
  const kA = 1 - Math.exp(-1 / 7);
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end) {
    const key = d.toISOString().slice(0, 10);
    const tss = daily.get(key) ?? 0;
    const tsb = ctl - atl;
    ctl += (tss - ctl) * kC;
    atl += (tss - atl) * kA;
    out.push({ date: key, tss: Math.round(tss), ctl: +ctl.toFixed(1), atl: +atl.toFixed(1), tsb: +tsb.toFixed(1) });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

export function formLabel(tsb: number): string {
  if (tsb > 15) return "Fresh — possibly losing fitness";
  if (tsb > 5) return "Fresh — good for a race or test";
  if (tsb >= -10) return "Neutral";
  if (tsb >= -30) return "Productive fatigue — building";
  return "Very fatigued — recovery recommended";
}

// ================================================================ ride type

export type RideKind = "race" | "endurance";
export type KindSource = "strava" | "you" | "auto";

/** Surges: non-overlapping 10-second efforts above 150% FTP. */
export function surgeCount(d: RideDerived, ftp: number): number {
  return d.efforts10.filter((p) => p > ftp * 1.5).length;
}

/**
 * Racing vs endurance. Your override wins, then Strava's Race tag, then auto-detection:
 * hard (IF ≥ 0.85), surgy (VI ≥ 1.12 or ≥ 8 surges/hour) and under 3 h.
 */
export function classify(
  r: RideRecord,
  d: RideDerived | undefined,
  ftp: number,
  override?: RideKind,
): { kind: RideKind; source: KindSource } {
  if (override) return { kind: override, source: "you" };
  if (r.race) return { kind: "race", source: "strava" };
  if (d && powerOk(d) && d.np && d.avgP && d.movingSec <= 3 * 3600) {
    const IF = d.np / ftp;
    const VI = d.np / d.avgP;
    const surgesPerHour = surgeCount(d, ftp) / (d.movingSec / 3600);
    if (IF >= 0.85 && (VI >= 1.12 || surgesPerHour >= 8)) return { kind: "race", source: "auto" };
  }
  return { kind: "endurance", source: "auto" };
}

// ================================================================ power curves

export type Curve = Partial<Record<number, number>>;

export function bestCurve(rides: RideDerived[]): Curve {
  const out: Curve = {};
  for (const d of rides) {
    if (!powerOk(d)) continue;
    for (const s of CURVE_SECS) {
      const v = d.curve[s];
      if (v != null && v > (out[s] ?? 0)) out[s] = v;
    }
  }
  return out;
}

/**
 * Best efforts suitable for threshold / CP / VO₂max estimates. Power-meter rides count in full.
 * Modelled rides count only their CLIMBING efforts: on flats and in bunches, drafting and wind
 * make speed-based power read far too high (a crit at 36 km/h "needs" ~280 W solo, but riders
 * sitting in the bunch do it on much less).
 */
export function thresholdCurve(rides: RideDerived[]): Curve {
  const out: Curve = {};
  for (const d of rides) {
    if (!powerOk(d)) continue;
    const src = d.source === "measured" ? d.curve : d.climbCurve ?? {};
    for (const [k, v] of Object.entries(src)) {
      const s = Number(k);
      if (v != null && v > (out[s] ?? 0)) out[s] = v;
    }
  }
  return out;
}

/**
 * FTP estimate: CP from threshold-safe efforts, else 95% of the best threshold-safe 20 min.
 * Returns null when there are no qualifying efforts (callers then fall back to your FTP setting).
 */
export function estimateFtp(rides: RideDerived[]): { watts: number; method: "cp" | "20min"; cp: CpFit | null } | null {
  const curve = thresholdCurve(rides);
  const cp = fitCp(curve);
  if (cp) return { watts: cp.cp, method: "cp", cp };
  if (curve[1200]) return { watts: curve[1200] * 0.95, method: "20min", cp: null };
  return null;
}

/** Per-duration statistics of each ride's best effort (only rides at least that long). */
export function curveStats(rides: RideDerived[]): Partial<Record<number, Summary>> {
  const out: Partial<Record<number, Summary>> = {};
  for (const s of CURVE_SECS) {
    out[s] = summarize(rides.filter(powerOk).map((d) => d.curve[s] ?? null));
  }
  return out;
}

// ================================================================ VO2max

/**
 * VO₂max from best ~5-minute power per kg:
 *  - Sitko et al. 2021 (46 road cyclists): VO₂max = 16.6 + 8.87 × W/kg(5 min)
 *  - ACSM leg-cycling equation at that work rate: VO₂ ≈ 10.8 × W/kg + 7
 * Both assume the 5 minutes was close to all-out; easier efforts underestimate.
 */
export const vo2Sitko = (wkg5: number) => 16.6 + 8.87 * wkg5;
export const vo2Acsm = (wkg5: number) => 10.8 * wkg5 + 7;

export interface Vo2Point {
  id: number;
  date: string;
  local: string;
  wkg5: number;
  sitko: number;
  acsm: number;
  /** which effort was used */
  basis: "measured" | "climb" | "modelled";
}

/**
 * Per-ride estimates from rides with a hard 5-minute effort (≥ 100% FTP).
 * Modelled power uses the best 5 min on a ≥3% climb when available (gravity-dominated, so
 * the physics estimate is much more trustworthy than on flats).
 */
export function vo2Points(rides: RideDerived[], riderMass: number, ftp: number): Vo2Point[] {
  const out: Vo2Point[] = [];
  for (const d of rides) {
    if (!powerOk(d)) continue;
    let p: number | null = null;
    let basis: Vo2Point["basis"];
    if (d.source === "measured") {
      p = d.curve[300] ?? null;
      basis = "measured";
    } else if (d.climb300) {
      p = d.climb300;
      basis = "climb";
    } else {
      p = d.curve[300] ?? null;
      basis = "modelled";
    }
    if (p == null || p < ftp) continue;
    const wkg5 = p / riderMass;
    out.push({ id: d.id, date: d.date, local: d.local, wkg5, sitko: vo2Sitko(wkg5), acsm: vo2Acsm(wkg5), basis });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ================================================================ CP / W′

export interface CpFit {
  cp: number;
  /** joules */
  wPrime: number;
  r2: number;
  points: { sec: number; watts: number }[];
}

/**
 * 2-parameter critical power model from mean-maximal efforts between 3 and 20 minutes:
 * work = CP·t + W′ (linear in t). CP ≈ the boundary between sustainable and unsustainable
 * effort; W′ = the finite energy available above CP (your "matches" in a crit).
 */
export function fitCp(curve: Curve): CpFit | null {
  const secs = [180, 300, 480, 600, 720, 1200].filter((s) => curve[s] != null);
  if (secs.length < 3) return null;
  const fit = fitOLS(secs.map((s) => [s]), secs.map((s) => curve[s]! * s), ["t"]);
  if (!fit) return null;
  const cp = fit.beta[1];
  const wPrime = fit.beta[0];
  if (!(cp > 0) || !(wPrime > 0)) return null;
  return { cp, wPrime, r2: fit.r2, points: secs.map((s) => ({ sec: s, watts: curve[s]! })) };
}

export const cpPower = (fit: CpFit, sec: number) => fit.cp + fit.wPrime / sec;

// ================================================================ zones from histograms

export function powerZoneSeconds(rides: RideDerived[], ftp: number): number[] {
  const secs = POWER_ZONES.map(() => 0);
  for (const d of rides) {
    if (!powerOk(d)) continue;
    d.hist.forEach((count, bin) => {
      const w = bin * POWER_BIN_W + POWER_BIN_W / 2;
      const z = POWER_ZONES.findIndex((z) => w >= z.lo * ftp && w < z.hi * ftp);
      if (z >= 0) secs[z] += count;
    });
  }
  return secs;
}

// ================================================================ rider profile

/**
 * Coggan's power profile (men, W/kg). Rows from the bottom ("untrained") to the top of the
 * chart; used to place each duration on a 0–100 scale and name the category.
 */
export const COGGAN = {
  5: [10.17, 11.26, 12.89, 14.52, 16.15, 18.06, 19.69, 21.32, 22.95, 24.04],
  60: [5.64, 6.1, 6.79, 7.48, 8.17, 8.97, 9.66, 10.35, 11.04, 11.5],
  300: [2.33, 2.74, 3.36, 3.98, 4.6, 5.33, 5.95, 6.57, 7.19, 7.6],
  ft: [1.86, 2.22, 2.75, 3.29, 3.82, 4.44, 4.98, 5.51, 6.04, 6.4],
} as const;
export const COGGAN_LABELS = ["Untrained", "Untrained", "Fair (Cat 5)", "Moderate (Cat 4)", "Good (Cat 3)", "Very good (Cat 2)", "Excellent (Cat 1)", "Exceptional (domestic pro)", "World class", "World class"];

export function cogganScore(table: readonly number[], wkg: number): { score: number; label: string } {
  if (wkg <= table[0]) return { score: 0, label: COGGAN_LABELS[0] };
  if (wkg >= table[table.length - 1]) return { score: 100, label: COGGAN_LABELS[COGGAN_LABELS.length - 1] };
  let i = 0;
  while (wkg > table[i + 1]) i++;
  const f = (wkg - table[i]) / (table[i + 1] - table[i]);
  return { score: ((i + f) / (table.length - 1)) * 100, label: COGGAN_LABELS[f < 0.5 ? i : i + 1] };
}

export interface ProfileDim {
  key: "sprint" | "anaerobic" | "vo2" | "threshold";
  label: string;
  sec: number | "ft";
  wkg: number | null;
  score: number | null;
  category: string | null;
  reliable: boolean;
  /** usable but approximate (e.g. modelled 1-minute power) */
  approximate: boolean;
}

export function powerProfile(curve: Curve, ftpEstimate: number | null, riderMass: number, modelledShare: number): ProfileDim[] {
  const dims: [ProfileDim["key"], string, 5 | 60 | 300 | "ft"][] = [
    ["sprint", "Sprint (5 s)", 5],
    ["anaerobic", "Anaerobic (1 min)", 60],
    ["vo2", "VO₂max (5 min)", 300],
    ["threshold", "Threshold (FTP)", "ft"],
  ];
  return dims.map(([key, label, sec]) => {
    const watts = sec === "ft" ? ftpEstimate : curve[sec] ?? null;
    const wkg = watts != null ? watts / riderMass : null;
    const sc = wkg != null ? cogganScore(COGGAN[sec], wkg) : null;
    // Modelled 5-s power is unreliable: GPS speed lags real accelerations.
    const reliable = !(sec === 5 && modelledShare > 0.5);
    // GPS speed smoothing also blunts ~1-minute efforts, so modelled 1-min power reads low.
    const approximate = sec === 60 && modelledShare > 0.5;
    return { key, label, sec, wkg, score: sc?.score ?? null, category: sc?.label ?? null, reliable, approximate };
  });
}

export function phenotype(dims: ProfileDim[]): { name: string; why: string } {
  const s = Object.fromEntries(dims.filter((d) => d.score != null && d.reliable && !d.approximate).map((d) => [d.key, d.score!])) as Partial<Record<ProfileDim["key"], number>>;
  const vals = Object.values(s);
  if (vals.length < 2) return { name: "Not enough data", why: "Need more rides with hard efforts." };
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const spread = Math.max(...vals) - Math.min(...vals);
  if (spread < 10) return { name: "All-rounder", why: "Your short, medium and long efforts rank at a similar level." };
  const top = (Object.entries(s) as [ProfileDim["key"], number][]).sort((a, b) => b[1] - a[1])[0][0];
  const names: Record<ProfileDim["key"], [string, string]> = {
    sprint: ["Sprinter", "Your 5-second power ranks highest relative to the others."],
    anaerobic: ["Puncheur", "Your 1-minute power stands out — short, steep efforts and attacks suit you."],
    vo2: ["Puncheur / short climber", "Your 5-minute power stands out — 3–8 minute climbs and bridging gaps suit you."],
    threshold: ["Time-trialist / climber", "Your threshold ranks highest — long steady climbs and solo efforts suit you."],
  };
  void avg;
  return { name: names[top][0], why: names[top][1] };
}

export interface Insight {
  kind: "strength" | "weakness" | "improve";
  title: string;
  detail: string;
}

export interface ProfileInputs {
  dims: ProfileDim[];
  climbVsFlat: number | null; // W on climbs ÷ W on flats
  decouplingMedian: number | null; // %
  surgesPerRaceHour: number | null;
  finishRatio: number | null; // last-10% power ÷ average, races
  vo2: number | null;
}

/** Rule-based strengths / weaknesses / what to work on, from the measured profile. */
export function insights(p: ProfileInputs): Insight[] {
  const out: Insight[] = [];
  const scored = p.dims.filter((d) => d.score != null && d.reliable && !d.approximate).sort((a, b) => b.score! - a.score!);
  if (scored.length >= 2) {
    const best = scored[0];
    const worst = scored[scored.length - 1];
    if (best.score! - worst.score! >= 8) {
      out.push({ kind: "strength", title: `${best.label}`, detail: `${best.wkg!.toFixed(2)} W/kg — ${best.category}. Your relatively strongest duration.` });
      out.push({ kind: "weakness", title: `${worst.label}`, detail: `${worst.wkg!.toFixed(2)} W/kg — ${worst.category}. The biggest gap in your power profile.` });
      const plan: Record<ProfileDim["key"], string> = {
        sprint: "Add 6–8 × 10–15 s standing sprints with full recovery, once a week.",
        anaerobic: "Add 6 × 1 min hard / 2–3 min easy, or crit-style 30/30s.",
        vo2: "VO₂max blocks: 5 × 4 min at 110–120% FTP with equal recovery, 1–2× per week for 4–6 weeks.",
        threshold: "Threshold work: 2 × 20 min or 3 × 12 min at 95–100% FTP; build to longer intervals.",
      };
      out.push({ kind: "improve", title: `Raise your ${worst.label.toLowerCase()}`, detail: plan[worst.key] });
    }
  }
  if (p.climbVsFlat != null) {
    // Almost everyone pushes harder uphill (gravity removes the option to coast), so only
    // a large gap counts as a climbing strength.
    if (p.climbVsFlat >= 1.6)
      out.push({ kind: "strength", title: "Climbing engine", detail: `You push ${Math.round((p.climbVsFlat - 1) * 100)}% more power on climbs than on flats — you rise to gradients.` });
    else if (p.climbVsFlat < 1.15)
      out.push({ kind: "weakness", title: "Flat on the climbs", detail: "Your climbing power is barely above your flat-road power; climbs may be paced conservatively, or flats ridden hard." });
  }
  if (p.decouplingMedian != null) {
    if (p.decouplingMedian < 5) out.push({ kind: "strength", title: "Aerobic durability", detail: `Median Pw:HR drift ${p.decouplingMedian.toFixed(1)}% on steady rides — you hold output late in rides.` });
    else
      out.push({ kind: "improve", title: "Build aerobic durability", detail: `Median drift ${p.decouplingMedian.toFixed(1)}%. Longer Z2 rides (2.5–4 h) with steady fuelling will bring this under 5%.` });
  }
  if (p.surgesPerRaceHour != null) {
    if (p.surgesPerRaceHour >= 15) out.push({ kind: "strength", title: "Repeatability", detail: `${p.surgesPerRaceHour.toFixed(0)} surges above 150% FTP per race hour.` });
    else out.push({ kind: "improve", title: "Surge repeatability", detail: "Few hard surges per race hour. Over-unders and 30/15 intervals train the repeated efforts crits demand." });
  }
  if (p.finishRatio != null && p.finishRatio < 0.9)
    out.push({ kind: "weakness", title: "Fading finishes", detail: `Power in the final 10% of races averages ${Math.round(p.finishRatio * 100)}% of race average — fatigue resistance or fuelling.` });
  return out;
}

// ================================================================ helpers for pages

export function medianOf(values: (number | null)[]): number | null {
  return summarize(values).median;
}

export function decoupling(d: RideDerived): number | null {
  if (!powerOk(d) || !hrOk(d) || !d.firstHalfP || !d.secondHalfP || !d.firstHalfHr || !d.secondHalfHr) return null;
  const ef1 = d.firstHalfP / d.firstHalfHr;
  const ef2 = d.secondHalfP / d.secondHalfHr;
  return ((ef1 - ef2) / ef1) * 100;
}
