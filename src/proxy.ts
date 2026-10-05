import { NextResponse, type NextRequest } from "next/server";
import {
  SESSION_COOKIE,
  sealSession,
  sessionCookieOptions,
  unsealSession,
} from "@/lib/session";
import { needsRefresh, refreshSession } from "@/lib/strava";

/**
 * Guards /dashboard and keeps the Strava access token fresh (they expire every 6 h).
 * Refreshing here — rather than in a Server Component — means the rotated tokens can be
 * written back to the cookie before the page renders.
 */
export async function proxy(request: NextRequest) {
  const session = await unsealSession(request.cookies.get(SESSION_COOKIE)?.value);

  if (!session) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    const res = NextResponse.redirect(url);
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }

  if (!needsRefresh(session)) return NextResponse.next();

  try {
    const fresh = await refreshSession(session);
    const sealed = await sealSession(fresh);
    // Forward the new cookie to this request's render…
    request.cookies.set(SESSION_COOKIE, sealed);
    const res = NextResponse.next({ request });
    // …and persist it in the browser.
    res.cookies.set(SESSION_COOKIE, sealed, sessionCookieOptions);
    return res;
  } catch {
    // Refresh token revoked (athlete disconnected the app on strava.com) → sign out.
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "?error=session_expired";
    const res = NextResponse.redirect(url);
    res.cookies.delete(SESSION_COOKIE);
    return res;
  }
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
