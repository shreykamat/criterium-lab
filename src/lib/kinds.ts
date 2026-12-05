import { cookies } from "next/headers";
import type { RideKind } from "./analytics/performance";

/** Your manual race/endurance overrides — your own labels, kept in a cookie on your device. */
export const KINDS_COOKIE = "cl_kinds";
export const MAX_OVERRIDES = 250;

export async function getKindOverrides(): Promise<Record<number, RideKind>> {
  const raw = (await cookies()).get(KINDS_COOKIE)?.value;
  if (!raw) return {};
  try {
    const v = JSON.parse(raw) as Record<string, string>;
    const out: Record<number, RideKind> = {};
    for (const [k, kind] of Object.entries(v)) if ((kind === "race" || kind === "endurance") && /^\d+$/.test(k)) out[+k] = kind;
    return out;
  } catch {
    return {};
  }
}
