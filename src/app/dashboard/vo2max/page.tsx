import Link from "next/link";
import { getSession } from "@/lib/session";
import { loadPerformance } from "@/lib/performance-data";
import { vo2Points } from "@/lib/analytics/performance";
import { groupBy, periodLabel, periodRange, summarize } from "@/lib/analytics/stats";
import { fmt, fmtDate } from "@/lib/format";
import { Kpi, PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { SyncBanner } from "@/components/sync-status";
import { TimeScatterChart } from "@/components/charts2";
import { TempBinsChart } from "@/components/charts";

export default async function Vo2Page() {
  const session = (await getSession())!;
  let ctx;
  try {
    ctx = await loadPerformance(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const { riderMass, ftp } = ctx.physics;
  const pts = vo2Points([...ctx.derived.values()], riderMass, ftp);
  const now = new Date();
  const recent = pts.filter((p) => now.getTime() - new Date(p.date).getTime() < 90 * 86400e3);
  const top3 = [...recent].sort((a, b) => b.sitko - a.sitko).slice(0, 3);
  const current = top3.length ? top3.reduce((s, p) => s + p.sitko, 0) / top3.length : null;
  const currentAcsm = top3.length ? top3.reduce((s, p) => s + p.acsm, 0) / top3.length : null;
  const allStats = summarize(pts.map((p) => p.sitko));
  const names = new Map(ctx.records.map((r) => [r.id, r.name]));

  // rolling 90-day best, evaluated at each effort
  const line = pts.map((p) => {
    const t = new Date(p.date).getTime();
    const win = pts.filter((q) => {
      const tq = new Date(q.date).getTime();
      return tq <= t && t - tq < 90 * 86400e3;
    });
    return { t, y: +Math.max(...win.map((q) => q.sitko)).toFixed(1) };
  });
  const groups = groupBy(pts, (p) => new Date(p.local), "month");
  const monthly = periodRange(new Date(`${ctx.since}T00:00:00Z`), now, "month")
    .map((k) => {
      const s = summarize((groups.get(k) ?? []).map((p) => p.sitko));
      return { label: periodLabel(k, "month"), mean: s.mean != null ? +s.mean.toFixed(1) : null, err: s.std ?? 0, n: s.n };
    })
    .filter((m) => m.n > 0);
  const climbShare = pts.length ? pts.filter((p) => p.basis !== "modelled").length / pts.length : 0;

  return (
    <>
      <PageIntro
        title="VO₂max"
        what="An estimate of your aerobic ceiling from your hardest 5-minute efforts, how it has moved over time, and how consistent it is month to month."
        how={[
          "Each dot is one ride where you rode at least 5 minutes at or above FTP. The line is your best estimate over the trailing 90 days.",
          "The headline is the average of your top three estimates in the last 90 days, so one lucky ride doesn't inflate it.",
          "Without a power meter the app uses your best 5 minutes on a climb (3%+), where modelled power is most reliable.",
          "These are estimates from power, not a lab test. An independent check of the Sitko equation found it reads about 6–7 ml/kg/min low on average, so treat the number as a trend tracker more than an absolute value.",
          "To get a fair reading, include a genuine all-out 5-minute climb every few weeks.",
        ]}
        terms={["vo2", "climb5", "wkg", "std", "modelledPower"]}
      />
      <SyncBanner status={ctx.status} />
      <div className="kpis">
        <Kpi label="VO₂max (last 90 days)" value={fmt(current, 1)} unit="ml/kg/min" foot={currentAcsm ? `ACSM equation: ${currentAcsm.toFixed(1)}` : "needs a hard 5-min effort"} />
        <Kpi label="Mean ± σ (all efforts)" value={allStats.mean != null ? `${allStats.mean.toFixed(1)} ± ${fmt(allStats.std, 1)}` : "—"} foot={`median ${fmt(allStats.median, 1)}`} />
        <Kpi label="Best estimate" value={fmt(allStats.max, 1)} unit="ml/kg/min" foot={`since ${fmtDate(ctx.since)}`} />
        <Kpi label="Efforts used" value={String(pts.length)} foot={`${Math.round(climbShare * 100)}% measured or on climbs`} />
      </div>
      {pts.length === 0 ? (
        <Panel title="No qualifying efforts yet">
          <p className="empty">
            No analysed ride has a 5-minute effort at or above your FTP ({ftp} W). Check your FTP on the Rider model tab, or wait for the sync to finish.
          </p>
        </Panel>
      ) : (
        <div className="stack">
          <Panel title="Estimate over time" note="ml/kg/min · dots = rides · line = best of trailing 90 days">
            <TimeScatterChart
              points={pts.map((p) => ({ t: new Date(p.date).getTime(), y: +p.sitko.toFixed(1), label: names.get(p.id) ?? "" }))}
              line={line}
              unit="ml/kg/min"
              name="Ride estimate"
              lineName="90-day best"
            />
          </Panel>
          <div className="grid grid-2">
            <Panel title="Monthly mean" note="bar = mean · whisker = ±1σ">
              <TempBinsChart data={monthly} unit="" name="VO₂max" color="#22d3ee" />
            </Panel>
            <Panel title="Efforts used">
              <div className="table-wrap" style={{ maxHeight: 300, overflowY: "auto" }}>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Ride</th>
                      <th className="num">5-min W/kg</th>
                      <th className="num">VO₂max</th>
                      <th>Effort</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...pts].reverse().map((p) => (
                      <tr key={p.id}>
                        <td className="muted">{fmtDate(p.local)}</td>
                        <td>
                          <Link href={`/dashboard/activity/${p.id}`}>{names.get(p.id) ?? p.id}</Link>
                        </td>
                        <td className="num">{p.wkg5.toFixed(2)}</td>
                        <td className="num">{p.sitko.toFixed(1)}</td>
                        <td className="faint">{p.basis === "measured" ? "power meter" : p.basis === "climb" ? "climb" : "flat (rough)"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>
      )}
    </>
  );
}
