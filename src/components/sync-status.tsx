import type { SyncStatus } from "@/lib/performance-data";
import { syncNow } from "@/app/dashboard/actions";
import { AutoRefresh } from "./auto-refresh";

/** Progress of the background ride analysis + a manual "Sync now". */
export function SyncBanner({ status, compact = false }: { status: SyncStatus; compact?: boolean }) {
  if (!status.configured) {
    return (
      <div className="callout" style={{ marginBottom: 16 }}>
        <strong>Ride analysis store isn&apos;t set up yet.</strong> This page needs the short-term cache (Upstash Redis) — the app owner adds it once in
        Vercel → Storage → Upstash for Redis, then redeploys. Until then this page only shows what ride summaries allow.
      </div>
    );
  }
  const missing = status.total - status.ready;
  if (missing <= 0) return compact ? null : <p className="panel-note" style={{ margin: "-6px 0 14px" }}>All {status.total} rides analysed.</p>;
  const pct = status.total ? Math.round((status.ready / status.total) * 100) : 0;
  return (
    <div className="sync-banner">
      <AutoRefresh seconds={40} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div>
          <strong>Analysing your rides:</strong> {status.ready} of {status.total} done ({pct}%).{" "}
          <span className="muted">Strava limits how fast rides can be fetched, so this fills in over a few minutes; numbers below update as it goes.</span>
        </div>
        <div className="progress">
          <div style={{ width: `${pct}%` }} />
        </div>
      </div>
      <form action={syncNow}>
        <button className="btn" type="submit">Sync now</button>
      </form>
    </div>
  );
}
