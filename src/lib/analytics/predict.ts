import { fitOLS, predict, type FitResult, type Prediction } from "./regression";
import { isModelRide, type RideRecord } from "./rides";

/**
 * History-based speed models.
 *   HR model:    speed = β₀ + β₁·avgHR + β₂·climb(m/km) [+ β₃·race]
 *   Power model: speed = β₀ + β₁·W/kg  + β₂·climb(m/km) [+ β₃·race]
 * Weighted so recent rides count more (half-life 180 days), because fitness changes.
 */
export type ModelKind = "hr" | "power";

export interface SpeedModel {
  kind: ModelKind;
  fit: FitResult;
  includesRace: boolean;
  /** Rides used */
  n: number;
  /** Range of the main predictor in the data, for sensible input limits */
  xRange: [number, number];
  climbRange: [number, number];
  /** Share of rides whose power is Strava's estimate rather than a power meter */
  estimatedPowerShare: number;
}

export const HALF_LIFE_DAYS = 180;

export function recencyWeight(dateIso: string, now: Date): number {
  const ageDays = (now.getTime() - new Date(dateIso).getTime()) / 86400e3;
  return 0.5 ** (Math.max(0, ageDays) / HALF_LIFE_DAYS);
}

export function buildSpeedModel(
  rides: RideRecord[],
  kind: ModelKind,
  riderMass: number,
  now = new Date(),
): SpeedModel | null {
  const usable = rides.filter((r) => isModelRide(r) && (kind === "hr" ? r.hr != null : r.watts != null && r.watts > 0));
  if (usable.length < 8) return null;
  const x = (r: RideRecord) => (kind === "hr" ? r.hr! : r.watts! / riderMass);
  const raceCount = usable.filter((r) => r.race).length;
  const includesRace = raceCount >= 3 && usable.length - raceCount >= 5;
  const rows = usable.map((r) => (includesRace ? [x(r), r.climbRate, r.race ? 1 : 0] : [x(r), r.climbRate]));
  const names = includesRace ? [kind === "hr" ? "hr" : "wkg", "climb", "race"] : [kind === "hr" ? "hr" : "wkg", "climb"];
  const fit = fitOLS(
    rows,
    usable.map((r) => r.speedKph),
    names,
    usable.map((r) => recencyWeight(r.date, now)),
  );
  if (!fit) return null;
  const xs = usable.map(x);
  const cs = usable.map((r) => r.climbRate);
  return {
    kind,
    fit,
    includesRace,
    n: usable.length,
    xRange: [Math.min(...xs), Math.max(...xs)],
    climbRange: [Math.min(...cs), Math.max(...cs)],
    estimatedPowerShare: kind === "power" ? usable.filter((r) => !r.deviceWatts).length / usable.length : 0,
  };
}

export function predictSpeed(m: SpeedModel, x: number, climbRate: number, race = false): Prediction {
  const row = m.includesRace ? [x, climbRate, race ? 1 : 0] : [x, climbRate];
  return predict(m.fit, row);
}

export interface TimePrediction {
  speed: Prediction;
  /** seconds */
  time: number;
  /** ±1σ band, seconds (asymmetric because time = d / v) */
  time1: [number, number];
  /** ±2σ band (~95%) */
  time2: [number, number];
}

export function predictTime(m: SpeedModel, distanceKm: number, gain: number, x: number, race = false): TimePrediction | null {
  const climb = distanceKm > 0 ? gain / distanceKm : 0;
  const sp = predictSpeed(m, x, climb, race);
  if (sp.mean <= 1) return null;
  const t = (v: number) => (v > 1 ? (distanceKm / v) * 3600 : Infinity);
  return {
    speed: sp,
    time: t(sp.mean),
    time1: [t(sp.mean + sp.sd), t(sp.mean - sp.sd)],
    time2: [t(sp.mean + 2 * sp.sd), t(sp.mean - 2 * sp.sd)],
  };
}

/** Plain-language effect sizes from the fitted coefficients. */
export function effects(m: SpeedModel) {
  const b = m.fit.beta;
  return {
    perUnit: b[1], // km/h per bpm or per W/kg
    perClimb10: b[2] * 10, // km/h per +10 m/km climbing
    race: m.includesRace ? b[3] : null,
  };
}
