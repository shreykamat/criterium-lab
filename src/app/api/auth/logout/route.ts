import { NextResponse, type NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { SESSION_COOKIE, getSession } from "@/lib/session";
import { athleteTag, revokeToken } from "@/lib/strava";

/**
 * POST /api/auth/logout            → sign out (keep Strava authorization)
 * POST /api/auth/logout?revoke=1   → disconnect: revoke on Strava + purge cached data
 */
export async function POST(request: NextRequest) {
  const session = await getSession();
  const revoke = request.nextUrl.searchParams.get("revoke") === "1";

  if (session) {
    revalidateTag(athleteTag(session.athleteId), { expire: 0 });
    if (revoke) await revokeToken(session.refreshToken);
  }

  const res = NextResponse.redirect(new URL(revoke ? "/?disconnected=1" : "/", request.url), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
