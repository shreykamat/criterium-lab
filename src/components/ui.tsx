import { StravaError } from "@/lib/strava";
import type { ZoneTime } from "@/lib/analytics/metrics";
import { fmtDuration } from "@/lib/format";

export function Kpi({ label, value, unit, foot }: { label: string; value: string; unit?: string; foot?: string }) {
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">
        {value}
        {unit && <span className="kpi-unit">{unit}</span>}
      </div>
      {foot && <div className="kpi-foot">{foot}</div>}
    </div>
  );
}

export function Panel({ title, note, children, className }: { title: string; note?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`panel ${className ?? ""}`}>
      <div className="panel-head">
        <h2>{title}</h2>
        {note && <span className="panel-note">{note}</span>}
      </div>
      {children}
    </section>
  );
}

const ZONE_COLORS = ["#60a5fa", "#22d3ee", "#3ddc97", "#a3e635", "#f5a524", "#f97316", "#f04f5e"];

export function ZoneBars({ zones, unit }: { zones: ZoneTime[]; unit: string }) {
  const max = Math.max(...zones.map((z) => z.pct), 0.01);
  return (
    <div className="zones">
      {zones.map((z, i) => (
        <div className="zone-row" key={z.name}>
          <span>
            {z.name}{" "}
            <span className="faint mono">
              {Math.round(z.lo)}
              {z.hi != null ? `–${Math.round(z.hi)}` : "+"} {unit}
            </span>
          </span>
          <div className="zone-track">
            <div
              className="zone-fill"
              style={{ width: `${(z.pct / max) * 100}%`, background: ZONE_COLORS[Math.round((i / Math.max(1, zones.length - 1)) * 6)] }}
            />
          </div>
          <span className="mono" style={{ textAlign: "right" }}>
            {fmtDuration(z.seconds)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function StravaErrorPanel({ error }: { error: unknown }) {
  if (error instanceof StravaError && error.isRateLimited) {
    const rl = error.rateLimit;
    return (
      <div className="callout error">
        <strong>Strava rate limit reached.</strong> The app shares Strava&apos;s request budget across all users
        {rl ? ` (15-min: ${rl.usage[0]}/${rl.limit[0]}, daily: ${rl.usage[1]}/${rl.limit[1]})` : ""}. Try again in a
        few minutes.
      </div>
    );
  }
  if (error instanceof StravaError && error.isUnauthorized) {
    return (
      <div className="callout error">
        Strava rejected the request — your authorization may have been revoked.{" "}
        <a href="/api/auth/login">Reconnect with Strava</a>.
      </div>
    );
  }
  if (error instanceof StravaError && error.status === 404) {
    return <div className="callout error">Activity not found, or it isn&apos;t yours.</div>;
  }
  throw error;
}
