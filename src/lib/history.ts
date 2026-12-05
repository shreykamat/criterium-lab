import { getAthlete, getRideHistory, historyStart, type StravaAthlete, type SummaryActivity } from "./strava";
import { getPrefs, resolveModel } from "./prefs";
import { toRecord, type RideRecord } from "./analytics/rides";
import { getRideWeather } from "./weather";
import type { Session } from "./session";

export interface HistoryContext {
  athlete: StravaAthlete;
  model: ReturnType<typeof resolveModel>;
  activities: SummaryActivity[];
  records: RideRecord[];
  /** ISO date of the window start (1 Jan last year) */
  since: string;
}

/** Athlete + rider model + every ride since 1 Jan last year. Throws StravaError on API failure. */
export async function loadHistory(session: Session, opts: { weather?: boolean } = {}): Promise<HistoryContext> {
  const now = new Date();
  const [athlete, activities, prefs] = await Promise.all([getAthlete(session), getRideHistory(session, now), getPrefs()]);
  const weather = opts.weather ? await getRideWeather(activities, now) : null;
  return {
    athlete,
    model: resolveModel(prefs, athlete),
    activities,
    records: activities.map((a) => toRecord(a, weather?.get(a.id))),
    since: historyStart(now).toISOString().slice(0, 10),
  };
}
