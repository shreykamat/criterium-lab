import type { SummaryActivity } from "../strava";
import type { RideWeather } from "../weather";

/** Compact, serialisable per-ride record used by the history pages (sent to the client). */
export interface RideRecord {
  id: number;
  name: string;
  /** start_date (UTC ISO) */
  date: string;
  /** start_date_local, for display */
  local: string;
  distanceKm: number;
  movingSec: number;
  gain: number;
  /** metres climbed per km */
  climbRate: number;
  speedKph: number;
  hr: number | null;
  watts: number | null;
  /** true = power meter; false = Strava's own estimate */
  deviceWatts: boolean;
  kj: number | null;
  trainer: boolean;
  /** Tagged as Race in Strava (workout_type 11) */
  race: boolean;
  temp: number | null;
  apparent: number | null;
  humidity: number | null;
  tempSource: "device" | "open-meteo" | null;
}

export function toRecord(a: SummaryActivity, w?: RideWeather): RideRecord {
  const km = a.distance / 1000;
  return {
    id: a.id,
    name: a.name,
    date: a.start_date,
    local: a.start_date_local,
    distanceKm: km,
    movingSec: a.moving_time,
    gain: a.total_elevation_gain,
    climbRate: km > 0 ? a.total_elevation_gain / km : 0,
    speedKph: a.average_speed * 3.6,
    hr: a.has_heartrate && a.average_heartrate ? a.average_heartrate : null,
    watts: a.average_watts ?? null,
    deviceWatts: !!a.device_watts,
    kj: a.kilojoules ?? null,
    trainer: a.trainer || a.sport_type === "VirtualRide",
    race: a.workout_type === 11,
    temp: w?.temp ?? null,
    apparent: w?.apparent ?? null,
    humidity: w?.humidity ?? null,
    tempSource: w?.source ?? null,
  };
}

/** Outdoor rides long enough for their averages to mean something. */
export const isModelRide = (r: RideRecord) =>
  !r.trainer && r.distanceKm >= 10 && r.movingSec >= 20 * 60 && r.speedKph > 8 && r.speedKph < 60;
