import { sealData, unsealData } from "iron-session";
import { cookies } from "next/headers";
import { env } from "./env";

export const SESSION_COOKIE = "cl_session";
export const STATE_COOKIE = "cl_oauth_state";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days; Strava refresh tokens are long-lived

export interface Session {
  athleteId: number;
  firstname: string;
  lastname: string;
  profile: string | null;
  accessToken: string;
  refreshToken: string;
  /** Unix seconds */
  expiresAt: number;
  scope: string;
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
};

export async function sealSession(session: Session): Promise<string> {
  return sealData(session, { password: env.sessionSecret, ttl: SESSION_TTL_SECONDS });
}

export async function unsealSession(sealed: string | undefined): Promise<Session | null> {
  if (!sealed) return null;
  try {
    const data = await unsealData<Session>(sealed, {
      password: env.sessionSecret,
      ttl: SESSION_TTL_SECONDS,
    });
    return data && typeof data.athleteId === "number" ? data : null;
  } catch {
    return null;
  }
}

/** Read the session in Server Components / Route Handlers. Token refresh happens in proxy.ts. */
export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  return unsealSession(jar.get(SESSION_COOKIE)?.value);
}
