import { env } from "./env";
import type { Session } from "./session";

// STRAVA_BASE_URL is only for local testing against a mock server.
const BASE = process.env.STRAVA_BASE_URL ?? "https://www.strava.com";
const OAUTH_BASE = `${BASE}/oauth`;
const API_BASE = `${BASE}/api/v3`;

/** Own activities incl. "Only me" rides; HR zones need profile:read_all. */
export const STRAVA_SCOPES = "read,activity:read_all,profile:read_all";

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
  if (!res.ok) {
    throw new StravaError(res.status, `Strava API ${path} → ${res.status}`, parseRateLimit(res.headers));
  }
  return res.json() as Promise<T>;
}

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
