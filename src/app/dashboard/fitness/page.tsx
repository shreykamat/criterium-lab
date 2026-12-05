import Link from "next/link";
import { getSession } from "@/lib/session";
import { loadPerformance } from "@/lib/performance-data";
import { fitnessSeries, formLabel, hrTssOf, tssOf } from "@/lib/analytics/performance";
import { fmt } from "@/lib/format";
import { Kpi, PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { SyncBanner } from "@/components/sync-status";
import { FitnessChart } from "@/components/charts2";

const RANGES = [
  { key: "90", label: "90 days", days: 90 },
  { key: "180", label: "6 months", days: 180 },
  { key: "all", label: "All", days: 10000 },
];

export default async function FitnessPage({ searchParams }: PageProps<"/dashboard/fitness">) {
  const session = (await getSession())!;
  const sp = await searchParams;
  const range = RANGES.find((r) => r.key === sp.range) ?? RANGES[1];
  let ctx;
  try {
    ctx = await loadPerformance(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const { ftp, lthr } = ctx.physics;
  const maxHrSeen = Math.max(0, ...[...ctx.derived.values()].map((d) => d.maxHr ?? 0));
  const lthrUsed = lthr ?? (maxHrSeen > 0 ? Math.round(maxHrSeen * 0.92) : 170);

  const daily = new Map<string, number>();
  const src = { power: 0, hr: 0, guess: 0 };
  for (const r of ctx.records) {
    const d = ctx.derived.get(r.id);
    let tss = d ? tssOf(d, ftp) : null;
    if (tss != null) src.power++;
    else {
      tss = hrTssOf(r.movingSec, r.hr, lthrUsed);
      if (tss != null) src.hr++;
      else {
        tss = (r.movingSec / 3600) * 50; // ~IF 0.7 endurance riding
        src.guess++;
      }
    }
    const day = r.local.slice(0, 10);
    daily.set(day, (daily.get(day) ?? 0) + tss);
  }
  const today = new Date().toISOString().slice(0, 10);
  const series = fitnessSeries(daily, ctx.since, today);
  const last = series[series.length - 1];
  const weekAgo = series[series.length - 8];
  const ramp = last && weekAgo ? last.ctl - weekAgo.ctl : null;
  const week = series.slice(-7).reduce((s, d) => s + d.tss, 0);
  const shown = series.slice(-range.days);
  const peak = series.reduce((m, d) => (d.ctl > m.ctl ? d : m), series[0]);

  return (
    <>
      <PageIntro
        title="Fitness, fatigue & form"
        what="Your training load day by day: how fit you are, how tired you are, and whether you're fresh enough to race."
        how={[
          "Every ride gets a Training Stress Score (TSS). Fitness is the ~6-week average of daily TSS, fatigue the ~1-week average, and form is the difference.",
          "Build phases look like rising fitness with negative form. Before a race, ease off for a few days so form climbs into the green +5 to +15 band.",
          "Ramp rate is how much fitness rose in the last 7 days. More than ~5–8 per week is hard to sustain.",
          `TSS comes from ride power where analysed, otherwise from heart rate (threshold HR ${lthrUsed} bpm${lthr ? "" : ", estimated — set yours on the Rider model tab"}), otherwise a duration-based guess.`,
        ]}
        terms={["tss", "hrTss", "ctl", "atl", "tsb", "ftp"]}
      />
      <SyncBanner status={ctx.status} compact />
      <div className="kpis">
        <Kpi label="Fitness (CTL)" value={fmt(last?.ctl)} foot={peak ? `peak ${fmt(peak.ctl)} on ${peak.date}` : undefined} />
        <Kpi label="Fatigue (ATL)" value={fmt(last?.atl)} />
        <Kpi label="Form (TSB)" value={last ? `${last.tsb > 0 ? "+" : ""}${last.tsb.toFixed(0)}` : "—"} foot={last ? formLabel(last.tsb) : undefined} />
        <Kpi label="Ramp rate" value={ramp != null ? `${ramp > 0 ? "+" : ""}${ramp.toFixed(1)}` : "—"} unit="/wk" foot={ramp != null && ramp > 8 ? "steep — watch fatigue" : "CTL change, last 7 days"} />
        <Kpi label="TSS last 7 days" value={fmt(week)} />
      </div>
      <Panel
        title="Performance management chart"
        note={
          <span className="seg" role="group" aria-label="Range">
            {RANGES.map((r) => (
              <Link key={r.key} href={`/dashboard/fitness?range=${r.key}`} className={r.key === range.key ? "on seg-link" : "seg-link"} scroll={false}>
                {r.label}
              </Link>
            ))}
          </span>
        }
      >
        <FitnessChart data={shown} />
        <p className="panel-note" style={{ marginTop: 8 }}>
          Lower chart: form. Green dashed line +5 (fresh), red dashed −30 (very fatigued). TSS sources: {src.power} rides from power, {src.hr} from heart rate,{" "}
          {src.guess} estimated from duration. Load before {ctx.since} isn&apos;t included, so fitness starts from zero then.
        </p>
      </Panel>
    </>
  );
}
