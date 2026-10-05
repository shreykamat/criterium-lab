"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PREFS_COOKIE, sanitizePrefs } from "@/lib/prefs";

export async function savePrefs(formData: FormData) {
  const prefs = sanitizePrefs(Object.fromEntries(formData.entries()));
  (await cookies()).set(PREFS_COOKIE, JSON.stringify(prefs), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect("/dashboard/settings?saved=1");
}

export async function resetPrefs() {
  (await cookies()).delete(PREFS_COOKIE);
  redirect("/dashboard/settings?saved=1");
}
