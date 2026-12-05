import { getLastRateLimit, getStreams, StravaError, type SummaryActivity } from "./strava";
import type { Session } from "./session";
import { deriveRide, modelHash } from "./analytics/derived";
import type { RiderModel } from "./analytics/types";
import { acquireSyncLock, getDerived, putDerived, releaseSyncLock } from "./cache";

/**
 * Background sync: fetch streams for rides that aren't in the cache yet (newest first),
 * compute derived metrics, cache them. Paced to leave headroom in Strava's shared read limits
 * (100 / 15 min, 1,000 / day by default) for normal page views by every user.
 */
export const SYNC_LIMITS = {
  perRun: 30,
  /** stop when the app-wide 15-minute read usage reaches this */
  max15: 70,
  /** stop when the app-wide daily read usage reaches this */
  maxDay: 800,
  concurrency: 3,
  maxMs: 45_000,
};

export interface SyncResult {
  fetched: number;
  stoppedBy: "done" | "budget" | "rate" | "time" | "locked" | "error";
}

export async function syncRides(session: Session, model: RiderModel, rides: SummaryActivity[], perRun = SYNC_LIMITS.perRun): Promise<SyncResult> {
  if (!(await acquireSyncLock(session.athleteId))) return { fetched: 0, stoppedBy: "locked" };
  const started = Date.now();
  let fetched = 0;
  let stoppedBy: SyncResult["stoppedBy"] = "done";
  try {
    const mh = modelHash(model);
    const have = await getDerived(session.athleteId, mh, rides.map((r) => r.id));
    const todo = rides
      .filter((r) => !have.has(r.id) && r.moving_time > 0)
      .sort((a, b) => b.start_date.localeCompare(a.start_date));
    if (!todo.length) return { fetched: 0, stoppedBy: "done" };

    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        if (fetched >= perRun) { stoppedBy = "budget"; return; }
        if (Date.now() - started > SYNC_LIMITS.maxMs) { stoppedBy = "time"; return; }
        const rl = getLastRateLimit();
        if (rl && (rl.usage[0] >= SYNC_LIMITS.max15 || rl.usage[1] >= SYNC_LIMITS.maxDay)) { stoppedBy = "rate"; return; }
        const a = todo[next++];
        try {
          const streams = await getStreams(session, a.id);
          const d = deriveRide(streams, model, {
            id: a.id,
            date: a.start_date,
            local: a.start_date_local,
            trainer: a.trainer || a.sport_type === "VirtualRide",
          });
          await putDerived(session.athleteId, d);
          fetched++;
        } catch (e) {
          if (e instanceof StravaError && (e.isRateLimited || e.isUnauthorized)) {
            stoppedBy = e.isRateLimited ? "rate" : "error";
            next = todo.length;
            return;
          }
          // a single bad activity (deleted, no streams) shouldn't stop the run
          console.error("sync: activity", a.id, e);
        }
      }
    };
    await Promise.all(Array.from({ length: SYNC_LIMITS.concurrency }, worker));
    return { fetched, stoppedBy };
  } catch (e) {
    console.error("sync failed", e);
    return { fetched, stoppedBy: "error" };
  } finally {
    await releaseSyncLock(session.athleteId);
  }
}
