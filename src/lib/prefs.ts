import { cookies } from "next/headers";
import { DEFAULT_MODEL, type RiderModel } from "./analytics/types";
import type { StravaAthlete } from "./strava";

export const PREFS_COOKIE = "cl_prefs";

/** User overrides stored in a plain cookie (non-sensitive model parameters only). */
export type Prefs = Partial<RiderModel>;

export const PREF_LIMITS: Record<keyof RiderModel, { min: number; max: number; step: number; label: string; unit: string; help: string }> = {
  riderMass: { min: 30, max: 150, step: 0.1, label: "Rider weight", unit: "kg", help: "Used for W/kg and the gravity term." },
  equipmentMass: { min: 5, max: 30, step: 0.1, label: "Bike + kit", unit: "kg", help: "Bike, shoes, helmet, bottles." },
  ftp: { min: 50, max: 600, step: 1, label: "FTP", unit: "W", help: "Drives IF, TSS and power zones." },
  lthr: { min: 100, max: 210, step: 1, label: "Threshold HR", unit: "bpm", help: "Optional. Enables hrTSS." },
  cda: { min: 0.15, max: 0.6, step: 0.005, label: "CdA", unit: "m²", help: "Hoods ≈ 0.32, drops ≈ 0.28." },
  crr: { min: 0.002, max: 0.015, step: 0.0005, label: "Crr", unit: "", help: "Good road tyres ≈ 0.004–0.005." },
  rho: { min: 0.9, max: 1.3, step: 0.01, label: "Air density", unit: "kg/m³", help: "Sea level 30 °C ≈ 1.16; 15 °C ≈ 1.225." },
  eta: { min: 0.9, max: 1, step: 0.001, label: "Drivetrain efficiency", unit: "", help: "Clean chain ≈ 0.976." },
};

export async function getPrefs(): Promise<Prefs> {
  const raw = (await cookies()).get(PREFS_COOKIE)?.value;
  if (!raw) return {};
  try {
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function sanitizePrefs(input: Record<string, unknown>): Prefs {
  const out: Prefs = {};
  for (const key of Object.keys(PREF_LIMITS) as (keyof RiderModel)[]) {
    const v = Number(input[key]);
    const lim = PREF_LIMITS[key];
    if (input[key] !== "" && input[key] != null && Number.isFinite(v) && v >= lim.min && v <= lim.max) {
      (out as Record<string, number>)[key] = v;
    }
  }
  return out;
}

/** Precedence: user prefs → Strava profile (weight, FTP) → defaults. */
export function resolveModel(prefs: Prefs, athlete: StravaAthlete | null): RiderModel & { sources: Partial<Record<keyof RiderModel, "you" | "strava" | "default">> } {
  const sources: Partial<Record<keyof RiderModel, "you" | "strava" | "default">> = {};
  const pick = <K extends keyof RiderModel>(k: K, strava: RiderModel[K] | null | undefined): RiderModel[K] => {
    if (prefs[k] != null) {
      sources[k] = "you";
      return prefs[k] as RiderModel[K];
    }
    if (strava != null && (strava as number) > 0) {
      sources[k] = "strava";
      return strava;
    }
    sources[k] = "default";
    return DEFAULT_MODEL[k];
  };
  return {
    riderMass: pick("riderMass", athlete?.weight),
    equipmentMass: pick("equipmentMass", null),
    ftp: pick("ftp", athlete?.ftp),
    lthr: pick("lthr", null),
    cda: pick("cda", null),
    crr: pick("crr", null),
    rho: pick("rho", null),
    eta: pick("eta", null),
    sources,
  };
}
