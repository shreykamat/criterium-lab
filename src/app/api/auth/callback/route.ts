import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode } from "@/lib/strava";
import { SESSION_COOKIE, STATE_COOKIE, sealSession, sessionCookieOptions } from "@/lib/session";

function fail(request: NextRequest, code: string) {
  const res = NextResponse.redirect(new URL(`/?error=${code}`, request.url));
  res.cookies.delete(STATE_COOKIE);
  return res;
}

export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const expectedState = request.cookies.get(STATE_COOKIE)?.value;

  if (p.get("error")) return fail(request, "access_denied");
  if (!expectedState || p.get("state") !== expectedState) return fail(request, "bad_state");

  const code = p.get("code");
  const scope = p.get("scope") ?? "";
  if (!code) return fail(request, "missing_code");
  // Athletes can untick scopes on Strava's consent screen; we can't work without activity access.
  if (!scope.split(",").some((s) => s.startsWith("activity:read"))) {
    return fail(request, "scope");
  }

  try {
    const session = await exchangeCode(code, scope);
    const res = NextResponse.redirect(new URL("/dashboard", request.url));
    res.cookies.set(SESSION_COOKIE, await sealSession(session), sessionCookieOptions);
    res.cookies.delete(STATE_COOKIE);
    return res;
  } catch (e) {
    console.error("Strava token exchange failed", e);
    return fail(request, "token_exchange");
  }
}
