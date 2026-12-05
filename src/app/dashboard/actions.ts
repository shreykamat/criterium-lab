"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/session";
import { getKindOverrides, KINDS_COOKIE, MAX_OVERRIDES } from "@/lib/kinds";
import { syncRides } from "@/lib/sync";
import { getRideHistory, getAthlete } from "@/lib/strava";
import { getPrefs, resolveModel } from "@/lib/prefs";
import { physics } from "@/lib/performance-data";

export async function setRideKind(id: number, kind: "race" | "endurance" | "auto") {
  if (!Number.isSafeInteger(id)) return;
  const current = await getKindOverrides();
  if (kind === "auto") delete current[id];
  else current[id] = kind;
  const entries = Object.entries(current).slice(-MAX_OVERRIDES);
  (await cookies()).set(KINDS_COOKIE, JSON.stringify(Object.fromEntries(entries)), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/dashboard", "layout");
}

/** "Sync now": run a small sync batch while the user waits, then refresh the pages. */
export async function syncNow() {
  const session = await getSession();
  if (!session) return;
  const [athlete, rides, prefs] = await Promise.all([getAthlete(session), getRideHistory(session), getPrefs()]);
  await syncRides(session, physics(resolveModel(prefs, athlete)), rides, 15);
  revalidatePath("/dashboard", "layout");
}
