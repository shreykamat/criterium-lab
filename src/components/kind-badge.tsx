import type { KindSource } from "@/lib/analytics/performance";

export function KindSourceBadge({ source }: { source: KindSource }) {
  const label = source === "strava" ? "Strava tag" : source === "you" ? "set by you" : "auto";
  return <span className={`badge ${source === "auto" ? "auto" : ""}`}>{label}</span>;
}
