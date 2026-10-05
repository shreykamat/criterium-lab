import type { StreamSet, StravaZones } from "../strava";
import { resample1Hz } from "./resample";
import { virtualPower } from "./power";
import {
  POWER_ZONES,
  bestMean,
  loadMetrics,
  mean,
  powerCurve,
  timeInZones,
  type CurvePoint,
  type LoadMetrics,
  type ZoneTime,
} from "./metrics";
import { detectClimbs, gradeBands, type Climb, type GradeBandStat } from "./terrain";
import { distanceSplits, pacingSummary, type PacingSummary, type Split } from "./pacing";
import type { PowerSource, RiderModel } from "./types";

export interface ChartPoint {
  km: number;
  alt: number;
  grade: number;
  watts: number;
  hr: number | null;
  speed: number;
}

export interface PowerBreakdown {
  gravity: number;
  rolling: number;
  aero: number;
}

export interface ActivityAnalysis {
  powerSource: PowerSource;
  movingSec: number;
  distanceKm: number;
  gain: number;
  avgSpeedKph: number;
  avgHr: number | null;
  maxHr: number | null;
  avgCadence: number | null;
  load: LoadMetrics | null;
  wkgAvg: number | null;
  wkgNp: number | null;
  curve: CurvePoint[];
  /** 95% of best 20-min power — only a lower-bound FTP signal unless the ride had a true 20-min max effort */
  ftpEstimate20: number | null;
  powerZones: ZoneTime[];
  hrZones: ZoneTime[];
  bands: GradeBandStat[];
  climbs: Climb[];
  splits: Split[];
  pacing: PacingSummary;
  /** Mean modelled power split by resistance (modelled source only) */
  breakdown: PowerBreakdown | null;
  chart: ChartPoint[];
  hasHr: boolean;
}

const CHART_POINTS = 700;

function downsample(len: number, target: number): number[] {
  if (len <= target) return Array.from({ length: len }, (_, i) => i);
  const step = len / target;
  return Array.from({ length: target }, (_, i) => Math.floor(i * step));
}

export function analyzeActivity(
  streams: StreamSet,
  model: RiderModel,
  zones: StravaZones,
): ActivityAnalysis | null {
  const r = resample1Hz(streams);
  const n = r.t.length;
  if (n < 60) return null;

  const measured = r.watts.some((w) => w != null && w > 0);
  let watts: number[];
  let breakdown: PowerBreakdown | null = null;
  if (measured) {
    watts = r.watts.map((w) => w ?? 0);
  } else {
    const vp = virtualPower(r.v, r.grade, model);
    watts = vp.total;
    const pos = (a: number[]) => mean(a.map((x) => Math.max(0, x))) ?? 0;
    breakdown = { gravity: pos(vp.gravity), rolling: pos(vp.rolling), aero: pos(vp.aero) };
  }

  const series = { dist: r.dist, alt: r.alt, grade: r.grade, watts, hr: r.hr };
  const load = loadMetrics(watts, r.hr, model.ftp, model.lthr);

  let gain = 0;
  for (let i = 1; i < n; i++) {
    const d = r.alt[i] - r.alt[i - 1];
    if (d > 0) gain += d;
  }
  const distanceKm = (r.dist[n - 1] - r.dist[0]) / 1000;

  const hrVals = r.hr.filter((h): h is number => h != null);
  const hasHr = hrVals.length > n * 0.5;
  const hrZoneDefs = zones.heart_rate?.zones?.map((z, i) => ({
    name: `Z${i + 1}`,
    lo: z.min,
    hi: z.max <= 0 || z.max === -1 ? Infinity : z.max,
  }));

  const best20 = bestMean(watts, 1200);
  const idx = downsample(n, CHART_POINTS);

  return {
    powerSource: measured ? "measured" : "modelled",
    movingSec: n,
    distanceKm,
    gain,
    avgSpeedKph: (distanceKm / n) * 3600,
    avgHr: hasHr ? mean(hrVals) : null,
    maxHr: hasHr ? Math.max(...hrVals) : null,
    avgCadence: mean(r.cad.filter((c) => c != null && c > 0)),
    load,
    wkgAvg: load ? load.avgPower / model.riderMass : null,
    wkgNp: load ? load.np / model.riderMass : null,
    curve: powerCurve(watts, model.riderMass),
    ftpEstimate20: best20 != null ? best20 * 0.95 : null,
    powerZones: timeInZones(
      watts,
      POWER_ZONES.map((z) => ({ name: z.name, lo: z.lo * model.ftp, hi: z.hi * model.ftp })),
    ),
    hrZones: hasHr && hrZoneDefs?.length ? timeInZones(r.hr, hrZoneDefs) : [],
    bands: gradeBands(series),
    climbs: detectClimbs(series, model.riderMass),
    splits: distanceSplits(series),
    pacing: pacingSummary(series),
    breakdown,
    chart: idx.map((i) => ({
      km: Math.round(r.dist[i] / 10) / 100,
      alt: Math.round(r.alt[i]),
      grade: Math.round(r.grade[i] * 10) / 10,
      // 10 s mean for display so the line is readable
      watts: Math.round(mean(watts.slice(Math.max(0, i - 5), i + 5)) ?? 0),
      hr: r.hr[i] != null ? Math.round(r.hr[i]!) : null,
      speed: Math.round(r.v[i] * 36) / 10,
    })),
    hasHr,
  };
}
