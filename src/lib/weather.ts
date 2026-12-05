import type { SummaryActivity } from "./strava";

/**
 * Ride weather. Uses the device temperature when the recording has one; otherwise looks up
 * hourly reanalysis weather from Open-Meteo (free, no key, CC BY 4.0) at the ride's start point.
 * Weather is not Strava data, so it is cached long-term.
 */
export interface RideWeather {
  /** Mean air temperature over the ride, °C */
  temp: number;
  /** Relative humidity, % (Open-Meteo only) */
  humidity: number | null;
  /** "Feels like" temperature incl. humidity and wind, °C (Open-Meteo only) */
  apparent: number | null;
  /** 10 m wind speed, km/h (Open-Meteo only) */
  wind: number | null;
  source: "device" | "open-meteo";
}

interface Hourly {
  time: string[];
  temperature_2m: (number | null)[];
  relative_humidity_2m: (number | null)[];
  apparent_temperature: (number | null)[];
  wind_speed_10m: (number | null)[];
}

const HOURLY = "temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m";
const DAY_MS = 86400e3;
// Overridable only for local testing against a mock server.
const ARCHIVE_URL = process.env.OPEN_METEO_ARCHIVE_URL ?? "https://archive-api.open-meteo.com/v1/archive";
const FORECAST_URL = process.env.OPEN_METEO_FORECAST_URL ?? "https://api.open-meteo.com/v1/forecast";

/** Hourly weather for one grid cell over a date range (one request covers months of rides). */
async function fetchRange(lat: number, lon: number, from: string, to: string, recent: boolean): Promise<Hourly | null> {
  const q = new URLSearchParams({
    latitude: lat.toFixed(2),
    longitude: lon.toFixed(2),
    start_date: from,
    end_date: to,
    hourly: HOURLY,
    timezone: "GMT",
  });
  try {
    const res = await fetch(`${recent ? FORECAST_URL : ARCHIVE_URL}?${q}`, {
      // Past weather doesn't change; the URL changes daily as the range end moves.
      next: { revalidate: recent ? 3600 * 6 : 60 * 60 * 24 * 7 },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { hourly?: Hourly };
    return body.hourly ?? null;
  } catch {
    return null;
  }
}

/** Run async jobs with bounded concurrency. */
async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export async function getRideWeather(
  rides: SummaryActivity[],
  now = new Date(),
): Promise<Map<number, RideWeather>> {
  const result = new Map<number, RideWeather>();
  // ERA5 archive lags ~5 days; newer rides come from the forecast API's recent-past data.
  const archiveEnd = new Date(now.getTime() - 6 * DAY_MS).toISOString().slice(0, 10);
  const cells = new Map<string, { lat: number; lon: number; archive: SummaryActivity[]; recent: SummaryActivity[] }>();

  for (const r of rides) {
    if (r.trainer) continue;
    if (r.average_temp != null) {
      result.set(r.id, { temp: r.average_temp, humidity: null, apparent: null, wind: null, source: "device" });
      continue;
    }
    const ll = r.start_latlng;
    if (!ll || ll.length !== 2) continue;
    // Snap to the 0.25° reanalysis grid so all rides from home share one request.
    const lat = Math.round(ll[0] * 4) / 4;
    const lon = Math.round(ll[1] * 4) / 4;
    const key = `${lat},${lon}`;
    if (!cells.has(key)) cells.set(key, { lat, lon, archive: [], recent: [] });
    const c = cells.get(key)!;
    (r.start_date.slice(0, 10) <= archiveEnd ? c.archive : c.recent).push(r);
  }

  const jobs: { lat: number; lon: number; rides: SummaryActivity[]; recent: boolean }[] = [];
  for (const c of cells.values()) {
    if (c.archive.length) jobs.push({ lat: c.lat, lon: c.lon, rides: c.archive, recent: false });
    if (c.recent.length) jobs.push({ lat: c.lat, lon: c.lon, rides: c.recent, recent: true });
  }
  const data = await pool(jobs, 4, (j) => {
    const dates = j.rides.map((r) => r.start_date.slice(0, 10)).sort();
    // +1 day so rides that cross midnight UTC have their later hours.
    const last = new Date(new Date(`${dates[dates.length - 1]}T00:00:00Z`).getTime() + DAY_MS).toISOString().slice(0, 10);
    const end = j.recent ? last : last > archiveEnd ? archiveEnd : last;
    return fetchRange(j.lat, j.lon, dates[0], end, j.recent);
  });

  jobs.forEach((j, ji) => {
    const h = data[ji];
    if (!h) return;
    const index = new Map(h.time.map((t, i) => [t.slice(0, 13), i]));
    for (const r of j.rides) {
      const start = new Date(r.start_date);
      const hours = Math.max(1, Math.ceil(r.elapsed_time / 3600));
      const idx: number[] = [];
      for (let k = 0; k < hours; k++) {
        const i = index.get(new Date(start.getTime() + k * 3600e3).toISOString().slice(0, 13));
        if (i != null) idx.push(i);
      }
      const avg = (arr: (number | null)[]) => {
        const v = idx.map((i) => arr[i]).filter((x): x is number => x != null);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      };
      const temp = avg(h.temperature_2m);
      if (temp == null) continue;
      result.set(r.id, {
        temp,
        humidity: avg(h.relative_humidity_2m),
        apparent: avg(h.apparent_temperature),
        wind: avg(h.wind_speed_10m),
        source: "open-meteo",
      });
    }
  });
  return result;
}
