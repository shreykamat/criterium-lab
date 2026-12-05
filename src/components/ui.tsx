import { StravaError } from "@/lib/strava";
import type { ZoneTime } from "@/lib/analytics/metrics";
import { fmtDuration } from "@/lib/format";
import { GLOSSARY, type GlossaryKey } from "@/lib/glossary";

/**
 * Top-of-page explainer: one sentence on what the page does (always visible) and an
 * expandable "how to read it" section with the metric definitions used on the page.
 */
export function PageIntro({
  title,
  what,
  how,
  terms = [],
  children,
}: {
  title: string;
  what: React.ReactNode;
  how?: React.ReactNode[];
  terms?: GlossaryKey[];
  children?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      <div style={{ flex: 1, minWidth: 260 }}>
        <h1>{title}</h1>
        <p className="sub" style={{ maxWidth: 760 }}>{what}</p>
        {(how?.length || terms.length) ? (
          <details className="explainer">
            <summary>How to read this page</summary>
            <div className="explainer-body">
              {how && how.length > 0 && (
                <ul>
                  {how.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              )}
              {terms.length > 0 && (
                <dl>
                  {terms.map((t) => (
                    <div key={t}>
                      <dt>{TERM_LABEL[t]}</dt>
                      <dd>{definition(t)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </details>
        ) : null}
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

/** Glossary entries start with "Name: …"; drop that lead-in since the term is shown as a heading. */
function definition(t: GlossaryKey): string {
  const text: string = GLOSSARY[t];
  const m = text.match(/^[^:.]{1,60}:\s+([\s\S]*)$/);
  if (!m) return text;
  return m[1].charAt(0).toUpperCase() + m[1].slice(1);
}

const TERM_LABEL: Record<GlossaryKey, string> = {
  modelledPower: "Modelled power",
  stravaPower: "Strava estimated power",
  np: "Normalized Power (NP)",
  vi: "Variability Index (VI)",
  ftp: "Functional Threshold Power (FTP)",
  if: "Intensity Factor (IF)",
  tss: "Training Stress Score (TSS)",
  hrTss: "hrTSS",
  wkg: "Watts per kilogram (W/kg)",
  powerCurve: "Power curve",
  vam: "VAM (vertical ascent rate)",
  gradeBand: "Grade bands",
  pacingCv: "Pacing CV",
  decoupling: "Pw:HR decoupling",
  ef: "Efficiency factor (EF)",
  zones: "Zones",
  mean: "Mean",
  median: "Median",
  std: "Standard deviation (σ)",
  iqr: "Interquartile range (IQR)",
  regression: "Regression model",
  recency: "Recency weighting",
  r2: "R²",
  rmse: "RMSE",
  predBand: "Prediction band",
  climbRate: "Climbing rate",
  physicsSim: "Physics simulation",
  sensitivity: "Sensitivity range",
  tempSource: "Temperature source",
  feelsLike: "Feels-like temperature",
  tempEffect: "Temperature effect",
  cp: "Critical Power (CP)",
  wPrime: "W′ (W-prime)",
  ctl: "Fitness (CTL)",
  atl: "Fatigue (ATL)",
  tsb: "Form (TSB)",
  vo2: "VO₂max estimate",
  coggan: "Power profile",
  phenotype: "Rider type",
  surges: "Surges",
  finishRatio: "Finishing strength",
  quality: "Data-quality flags",
  raceDetect: "Racing vs endurance",
  climb5: "Best climbing 5 minutes",
  syncCache: "Ride analysis cache",
};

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
