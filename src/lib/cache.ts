import { Redis } from "@upstash/redis";
import { DERIVED_VERSION, type RideDerived } from "./analytics/derived";

/**
 * Short-lived store for per-ride derived metrics (Upstash Redis).
 * Strava's API Policy §6.2 allows caching Strava data for at most 7 days, so every key expires
 * after 6 days and is quietly recomputed by the background sync. Nothing here is permanent.
 */
export const CACHE_TTL_SECONDS = 6 * 24 * 3600;

let client: Redis | null | undefined;

/** Redis client from Vercel/Upstash env vars, or null when not configured. */
export function redis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  client = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;
  return client;
}

export const cacheConfigured = () => redis() != null;

const rideKey = (athleteId: number, model: string, rideId: number) =>
  `cl:v${DERIVED_VERSION}:${athleteId}:${model}:${rideId}`;
const lockKey = (athleteId: number) => `cl:lock:${athleteId}`;

export async function getDerived(athleteId: number, model: string, rideIds: number[]): Promise<Map<number, RideDerived>> {
  const r = redis();
  const out = new Map<number, RideDerived>();
  if (!r || !rideIds.length) return out;
  for (let i = 0; i < rideIds.length; i += 200) {
    const ids = rideIds.slice(i, i + 200);
    const vals = await r.mget<(string | null)[]>(...ids.map((id) => rideKey(athleteId, model, id)));
    vals.forEach((v, j) => {
      if (!v) return;
      try {
        out.set(ids[j], JSON.parse(v) as RideDerived);
      } catch {
        /* ignore corrupt entry; it will be recomputed */
      }
    });
  }
  return out;
}

export async function putDerived(athleteId: number, d: RideDerived): Promise<void> {
  const r = redis();
  if (!r) return;
  await r.set(rideKey(athleteId, d.model, d.id), JSON.stringify(d), { ex: CACHE_TTL_SECONDS });
}

/** One sync per athlete at a time (2-minute lease). */
export async function acquireSyncLock(athleteId: number): Promise<boolean> {
  const r = redis();
  if (!r) return false;
  return (await r.set(lockKey(athleteId), "1", { nx: true, ex: 120 })) === "OK";
}

export async function releaseSyncLock(athleteId: number): Promise<void> {
  await redis()?.del(lockKey(athleteId));
}

export async function syncRunning(athleteId: number): Promise<boolean> {
  const r = redis();
  return r ? (await r.exists(lockKey(athleteId))) === 1 : false;
}

/** Delete everything cached for an athlete (on disconnect — Strava Policy §7.4). */
export async function purgeAthlete(athleteId: number): Promise<void> {
  const r = redis();
  if (!r) return;
  let cursor: string | number = 0;
  do {
    const [next, keys]: [string | number, string[]] = await r.scan(cursor, { match: `cl:*:${athleteId}:*`, count: 500 });
    if (keys.length) await r.del(...keys);
    cursor = next;
  } while (String(cursor) !== "0");
  await r.del(lockKey(athleteId));
}
