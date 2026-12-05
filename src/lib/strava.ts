import { env } from "./env";
import type { Session } from "./session";

// STRAVA_BASE_URL is only for local testing against a mock server.
const BASE = process.env.STRAVA_BASE_URL ?? "https://www.strava.com";
const OAUTH_BASE = `${BASE}/oauth`;
const API_BASE = `${BASE}/api/v3`;

/**
 * read_all: private saved routes (route predictor) · activity:read_all: own "Only me" rides ·
 * profile:read_all: HR zones.
 */
export const STRAVA_SCOPES = "read_all,activity:read_all,profile:read_all";

/** True when the granted scope string includes `scope`. */
export const hasScope = (granted: string, scope: string) => granted.split(/[ ,]/).includes(scope);

// ---------------------------------------------------------------- OAuth

export function authorizeUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: env.stravaClientId,
    redirect_uri: `${env.appUrl}/api/auth/callback`,
    response_type: "code",
    approval_prompt: "auto",
    scope: STRAVA_SCOPES,
    state,
  });
  return `${OAUTH_BASE}/authorize?${params}`;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: {
    id: number;
    firstname: string;
    lastname: string;
    profile: string | null;
  };
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${OAUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.stravaClientId,
      client_secret: env.stravaClientSecret,
      ...body,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new StravaError(res.status, `Token request failed (${res.status})`);
  return res.json();
}

export async function exchangeCode(code: string, scope: string): Promise<Session> {
  const t = await tokenRequest({ code, grant_type: "authorization_code" });
  if (!t.athlete) throw new Error("Strava token response did not include athlete");
  return {
    athleteId: t.athlete.id,
    firstname: t.athlete.firstname,
    lastname: t.athlete.lastname,
    profile: t.athlete.profile,
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: t.expires_at,
    scope,
  };
}

export async function refreshSession(session: Session): Promise<Session> {
  const t = await tokenRequest({
    grant_type: "refresh_token",
    refresh_token: session.refreshToken,
  });
  return {
    ...session,
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: t.expires_at,
  };
}

/** Revoke this app's access for the athlete (POST /oauth/revoke, live since 2026-06-01). */
export async function revokeToken(refreshToken: string): Promise<void> {
  const basic = Buffer.from(`${env.stravaClientId}:${env.stravaClientSecret}`).toString("base64");
  await fetch(`${OAUTH_BASE}/revoke`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ token: refreshToken, token_type_hint: "refresh_token" }),
    cache: "no-store",
  }).catch(() => undefined);
}

/** True when the access token expires within `marginSec`. */
export function needsRefresh(session: Session, marginSec = 300): boolean {
  return session.expiresAt - Math.floor(Date.now() / 1000) < marginSec;
}

// ---------------------------------------------------------------- API

export class StravaError extends Error {
  constructor(
    public status: number,
    message: string,
    public rateLimit?: RateLimit,
  ) {
    super(message);
  }
  get isRateLimited() {
    return this.status === 429;
  }
  get isUnauthorized() {
    return this.status === 401;
  }
}

export interface RateLimit {
  /** [15-min, daily] */
  limit: [number, number];
  usage: [number, number];
}

function parseRateLimit(h: Headers): RateLimit | undefined {
  const l = h.get("x-readratelimit-limit") ?? h.get("x-ratelimit-limit");
  const u = h.get("x-readratelimit-usage") ?? h.get("x-ratelimit-usage");
  if (!l || !u) return undefined;
  const pair = (s: string) => s.split(",").map(Number) as [number, number];
  return { limit: pair(l), usage: pair(u) };
}

/** Cache tag for everything fetched on behalf of one athlete (purged on disconnect). */
export const athleteTag = (athleteId: number) => `athlete-${athleteId}`;

async function api<T>(
  session: Session,
  path: string,
  opts: { revalidate: number | false },
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    // Next's fetch cache keys on headers, so responses are partitioned per token; the explicit
    // athlete header is belt-and-braces so one athlete's data can never be served to another.
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      "X-CL-Athlete": String(session.athleteId),
    },
    next: { revalidate: opts.revalidate, tags: [athleteTag(session.athleteId)] },
  });
  const rl = parseRateLimit(res.headers);
  if (rl) lastRateLimit = rl;
  if (!res.ok) {
    throw new StravaError(res.status, `Strava API ${path} → ${res.status}`, rl);
  }
  return res.json() as Promise<T>;
}

/** Most recent read-limit usage seen by this server instance (used to pace background sync). */
let lastRateLimit: RateLimit | undefined;
export const getLastRateLimit = () => lastRateLimit;

// ---------------------------------------------------------------- Types (subset we use)

export interface StravaAthlete {
  id: number;
  firstname: string;
  lastname: string;
  profile: string | null;
  city: string | null;
  country: string | null;
  weight: number | null;
  ftp: number | null;
  measurement_preference: "meters" | "feet";
}

export interface StravaZones {
  heart_rate?: { custom_zones: boolean; zones: { min: number; max: number }[] };
  power?: { zones: { min: number; max: number }[] };
}

export interface SummaryActivity {
  id: number;
  name: string;
  sport_type: string;
  type: string;
  start_date: string;
  start_date_local: string;
  distance: number;
  moving_time: number;
  elapsed_time: number;
  total_elevation_gain: number;
  average_speed: number;
  max_speed: number;
  average_watts?: number;
  weighted_average_watts?: number;
  device_watts?: boolean;
  kilojoules?: number;
  has_heartrate: boolean;
  average_heartrate?: number;
  max_heartrate?: number;
  suffer_score?: number | null;
  trainer: boolean;
  private: boolean;
  /** Ride workout types: 10 default, 11 race, 12 workout */
  workout_type?: number | null;
  /** Device-recorded mean temperature, °C (absent for phone recordings) */
  average_temp?: number;
  start_latlng?: [number, number] | [] | null;
  elev_high?: number;
  elev_low?: number;
  average_cadence?: number;
}

export interface DetailedActivity extends SummaryActivity {
  description: string | null;
  calories?: number;
  device_name?: string;
  segment_efforts?: {
    id: number;
    name: string;
    elapsed_time: number;
    moving_time: number;
    distance: number;
    average_watts?: number;
    average_heartrate?: number;
    pr_rank: number | null;
    kom_rank: number | null;
    segment: { id: number; average_grade: number; climb_category: number };
  }[];
}

export type StreamKey =
  | "time"
  | "distance"
  | "altitude"
  | "velocity_smooth"
  | "heartrate"
  | "cadence"
  | "watts"
  | "grade_smooth"
  | "moving"
  | "latlng"
  | "temp";

export type StreamSet = Partial<Record<StreamKey, number[]>> & { moving?: boolean[] };

const RIDE_TYPES = new Set([
  "Ride",
  "VirtualRide",
  "EBikeRide",
  "GravelRide",
  "MountainBikeRide",
  "EMountainBikeRide",
  "Velomobile",
]);
export const isRide = (a: Pick<SummaryActivity, "sport_type">) => RIDE_TYPES.has(a.sport_type);

// ---------------------------------------------------------------- Endpoints
// Caching: completed activities don't change much, so streams/details are cached for a day,
// lists/profile for 10 minutes. This keeps us well inside Strava's 100 req / 15 min read limit.

export const getAthlete = (s: Session) =>
  api<StravaAthlete>(s, "/athlete", { revalidate: 600 });

export const getZones = (s: Session) =>
  api<StravaZones>(s, "/athlete/zones", { revalidate: 3600 }).catch((e) => {
    if (e instanceof StravaError && (e.status === 401 || e.status === 403)) return {} as StravaZones;
    throw e;
  });

export const listActivities = (s: Session, opts: { after?: number; page?: number; perPage?: number } = {}) => {
  const q = new URLSearchParams({
    per_page: String(opts.perPage ?? 100),
    page: String(opts.page ?? 1),
  });
  if (opts.after) q.set("after", String(opts.after));
  return api<SummaryActivity[]>(s, `/athlete/activities?${q}`, { revalidate: 600 });
};

/** Start of the analysis window: 1 January of the previous calendar year (UTC). */
export function historyStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear() - 1, 0, 1));
}

/**
 * All activities since 1 Jan last year (≈ 23 months max). 200 per page → typically 2–3 calls.
 * Cached for 1 hour — well inside Strava's 7-day cache limit (API Policy §6.2).
 */
export async function getRideHistory(s: Session, now = new Date()): Promise<SummaryActivity[]> {
  const after = Math.floor(historyStart(now).getTime() / 1000);
  const out: SummaryActivity[] = [];
  for (let page = 1; page <= 10; page++) {
    const q = new URLSearchParams({ per_page: "200", page: String(page), after: String(after) });
    const batch = await api<SummaryActivity[]>(s, `/athlete/activities?${q}`, { revalidate: 3600 });
    out.push(...batch);
    if (batch.length < 200) break;
  }
  return out.filter(isRide).sort((a, b) => a.start_date.localeCompare(b.start_date));
}

// ---------------------------------------------------------------- Routes

export interface StravaRoute {
  id: number;
  /** Route ids can exceed 2^53 — always use id_str. */
  id_str: string;
  name: string;
  description: string | null;
  distance: number;
  elevation_gain: number;
  estimated_moving_time?: number;
  /** 1 ride, 2 run */
  type: number;
  private: boolean;
  starred: boolean;
  timestamp?: number;
  created_at?: string;
}

export const listRoutes = (s: Session) =>
  api<StravaRoute[]>(s, `/athletes/${s.athleteId}/routes?per_page=100`, { revalidate: 600 });

export const getRoute = (s: Session, idStr: string) =>
  api<StravaRoute>(s, `/routes/${idStr}`, { revalidate: 3600 });

export interface RouteStreams {
  distance: number[];
  altitude: number[];
  latlng?: [number, number][];
}

export async function getRouteStreams(s: Session, idStr: string): Promise<RouteStreams> {
  const raw = await api<{ type: string; data: unknown[] }[] | Record<string, { data: unknown[] }>>(
    s,
    `/routes/${idStr}/streams`,
    { revalidate: 3600 },
  );
  const entries: [string, unknown[]][] = Array.isArray(raw)
    ? raw.map((x) => [x.type, x.data])
    : Object.entries(raw).map(([k, v]) => [k, v.data]);
  const m = Object.fromEntries(entries) as Record<string, unknown[]>;
  return {
    distance: (m.distance as number[]) ?? [],
    altitude: (m.altitude as number[]) ?? [],
    latlng: m.latlng as [number, number][] | undefined,
  };
}

// ---------------------------------------------------------------- Segments

export interface StravaSegment {
  id: number;
  name: string;
  distance: number;
  average_grade: number;
  maximum_grade?: number;
  elevation_high: number;
  elevation_low: number;
  climb_category: number;
  city?: string | null;
  starred?: boolean;
  activity_type?: string;
}

export interface SegmentEffort {
  id: number;
  elapsed_time: number;
  moving_time: number;
  start_date: string;
  start_date_local: string;
  average_watts?: number;
  device_watts?: boolean;
  average_heartrate?: number;
  max_heartrate?: number;
  average_cadence?: number;
  pr_rank?: number | null;
  activity: { id: number };
}

export const listStarredSegments = (s: Session) =>
  api<StravaSegment[]>(s, `/segments/starred?per_page=100`, { revalidate: 600 });

export const getSegment = (s: Session, id: number) => api<StravaSegment>(s, `/segments/${id}`, { revalidate: 3600 });

/** Your efforts on a segment between two dates (local time). */
export function getSegmentEfforts(s: Session, segmentId: number, from: Date, to: Date) {
  const q = new URLSearchParams({
    segment_id: String(segmentId),
    start_date_local: from.toISOString().slice(0, 19) + "Z",
    end_date_local: to.toISOString().slice(0, 19) + "Z",
    per_page: "200",
  });
  return api<SegmentEffort[]>(s, `/segment_efforts?${q}`, { revalidate: 3600 });
}

export const getActivity = (s: Session, id: number) =>
  api<DetailedActivity>(s, `/activities/${id}?include_all_efforts=false`, { revalidate: 86400 });

const STREAM_KEYS: StreamKey[] = [
  "time",
  "distance",
  "altitude",
  "velocity_smooth",
  "heartrate",
  "cadence",
  "watts",
  "grade_smooth",
  "moving",
  "temp",
];

export async function getStreams(s: Session, id: number): Promise<StreamSet> {
  const raw = await api<Record<string, { data: unknown[] }>>(
    s,
    `/activities/${id}/streams?keys=${STREAM_KEYS.join(",")}&key_by_type=true`,
    { revalidate: 86400 },
  );
  const out: StreamSet = {};
  for (const [k, v] of Object.entries(raw)) {
    (out as Record<string, unknown>)[k] = v.data;
  }
  return out;
}
