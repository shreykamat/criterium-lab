import { fitOLS } from "./regression";
import { slope, summarize, type Summary } from "./stats";
import { isModelRide, type RideRecord } from "./rides";

export type TempBasis = "air" | "feels";

export interface TempBin {
  label: string;
  lo: number;
  hi: number;
  n: number;
  hr: Summary;
  speed: Summary;
  /** Efficiency: km/h per 100 bpm (speed you get per unit of cardiac effort) */
  eff: Summary;
}

export interface TempEffect {
  /** bpm change per +1 °C at the same speed & climbing */
  hrPerDeg: { slope: number; se: number; n: number } | null;
  /** km/h change per +1 °C at the same HR & climbing */
  speedPerDeg: { slope: number; se: number; n: number } | null;
}

const tempOf = (r: RideRecord, basis: TempBasis) => (basis === "feels" ? r.apparent ?? r.temp : r.temp);

export function tempRides(rides: RideRecord[], basis: TempBasis) {
  return rides.filter((r) => isModelRide(r) && tempOf(r, basis) != null);
}

/** 3 °C bins spanning the data. */
export function tempBins(rides: RideRecord[], basis: TempBasis, width = 3): TempBin[] {
  const rs = tempRides(rides, basis);
  if (!rs.length) return [];
  const temps = rs.map((r) => tempOf(r, basis)!);
  const start = Math.floor(Math.min(...temps) / width) * width;
  const end = Math.ceil((Math.max(...temps) + 0.001) / width) * width;
  const bins: TempBin[] = [];
  for (let lo = start; lo < end; lo += width) {
    const inBin = rs.filter((r) => {
      const t = tempOf(r, basis)!;
      return t >= lo && t < lo + width;
    });
    bins.push({
      label: `${lo}–${lo + width}°`,
      lo,
      hi: lo + width,
      n: inBin.length,
      hr: summarize(inBin.map((r) => r.hr)),
      speed: summarize(inBin.map((r) => r.speedKph)),
      eff: summarize(inBin.map((r) => (r.hr ? (r.speedKph / r.hr) * 100 : null))),
    });
  }
  return bins;
}

/**
 * Isolate the temperature effect: fit HR from speed + climbing (ignoring temperature),
 * then regress the residuals on temperature. Same for speed from HR + climbing.
 */
export function tempEffect(rides: RideRecord[], basis: TempBasis): TempEffect {
  const rs = tempRides(rides, basis).filter((r) => r.hr != null);
  const t = rs.map((r) => tempOf(r, basis)!);
  const out: TempEffect = { hrPerDeg: null, speedPerDeg: null };

  const hrFit = fitOLS(rs.map((r) => [r.speedKph, r.climbRate]), rs.map((r) => r.hr!), ["speed", "climb"]);
  if (hrFit) {
    const res = rs.map((r) => r.hr! - (hrFit.beta[0] + hrFit.beta[1] * r.speedKph + hrFit.beta[2] * r.climbRate));
    const s = slope(t, res);
    if (s) out.hrPerDeg = { slope: s.slope, se: s.se, n: s.n };
  }
  const spFit = fitOLS(rs.map((r) => [r.hr!, r.climbRate]), rs.map((r) => r.speedKph), ["hr", "climb"]);
  if (spFit) {
    const res = rs.map((r) => r.speedKph - (spFit.beta[0] + spFit.beta[1] * r.hr! + spFit.beta[2] * r.climbRate));
    const s = slope(t, res);
    if (s) out.speedPerDeg = { slope: s.slope, se: s.se, n: s.n };
  }
  return out;
}

export { tempOf };
