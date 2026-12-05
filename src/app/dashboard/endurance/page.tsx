import Link from "next/link";
import { getSession } from "@/lib/session";
import { loadPerformance } from "@/lib/performance-data";
import { POWER_BIN_W, hrOk, powerOk } from "@/lib/analytics/derived";
import { decoupling, medianOf } from "@/lib/analytics/performance";
import { groupBy, periodLabel, periodRange, slope } from "@/lib/analytics/stats";
import { fmt, fmtDate, fmtDuration } from "@/lib/format";
import { Kpi, PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { SyncBanner } from "@/components/sync-status";
import { BarsLineChart, TimeScatterChart } from "@/components/charts2";
import { KindSelect } from "@/components/kind-select";
import { KindSourceBadge } from "@/components/kind-badge";

export default async function EndurancePage() {
  const session = (await getSession())!;
  let ctx;
  try {
    ctx = await loadPerformance(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const { ftp } = ctx.physics;
  const rides = ctx.records
    .filter((r) => !r.trainer && ctx.kinds.get(r.id)?.kind === "endurance")
    .sort((a, b) => b.date.localeCompare(a.date));
  const rd = rides.map((r) => ({ r, d: ctx.derived.get(r.id), k: ctx.kinds.get(r.id)! }));
  const ef = (x: (typeof rd)[number]) => (x.d && powerOk(x.d) && hrOk(x.d) && x.d.np ? x.d.np / x.d.avgHr! : null);
  const IF = (x: (typeof rd)[number]) => (x.d && powerOk(x.d) && x.d.np ? x.d.np / ftp : null);
  const drift = (x: (typeof rd)[number]) => (x.d && x.d.movingSec >= 3600 ? decoupling(x.d) : null);

  let z2 = 0, total = 0;
  for (const { d } of rd) {
    if (!d || !powerOk(d)) continue;
    d.hist.forEach((c, b) => {
      const w = b * POWER_BIN_W + POWER_BIN_W / 2;
      total += c;
      if (w >= 0.55 * ftp && w < 0.75 * ftp) z2 += c;
    });
  }

  const efPts = rd
    .filter((x) => ef(x) != null)
    .map((x) => ({ t: new Date(x.r.date).getTime(), y: +ef(x)!.toFixed(2), label: x.r.name }))
    .sort((a, b) => a.t - b.t);
  const efTrend = slope(efPts.map((p) => p.t / 86400e3 / 30), efPts.map((p) => p.y)); // per month
  const efLine = efTrend && efPts.length
    ? [efPts[0], efPts[efPts.length - 1]].map((p) => ({ t: p.t, y: +(efTrend.intercept + efTrend.slope * (p.t / 86400e3 / 30)).toFixed(2) }))
    : undefined;
  const efChangePct = efTrend && efLine ? ((efLine[1].y - efLine[0].y) / efLine[0].y) * 100 : null;

  const now = new Date();
  const from = new Date(now.getTime() - 26 * 7 * 86400e3);
  const groups = groupBy(rides, (r) => new Date(r.local), "week");
  const weekly = periodRange(from, now, "week").map((k) => {
    const rs = groups.get(k) ?? [];
    const ifs = rs.map((r) => {
      const d = ctx.derived.get(r.id);
      return d && powerOk(d) && d.np ? d.np / ftp : null;
    });
    return { label: periodLabel(k, "week"), hours: +(rs.reduce((s, r) => s + r.movingSec, 0) / 3600).toFixed(1), if: medianOf(ifs) != null ? +medianOf(ifs)!.toFixed(2) : null };
  });
  const longest = rides.reduce((m, r) => (r.movingSec > (m?.movingSec ?? 0) ? r : m), rides[0]);

  return (
    <>
      <PageIntro
        title="Endurance"
        what="Your steady rides judged on endurance metrics: aerobic efficiency and how it's trending, how well you hold output late in long rides, and how much true Zone 2 you do."
        how={[
          "Efficiency factor (EF) = normalized power ÷ average heart rate. Rising EF over months at similar effort means your aerobic engine is improving — the line shows the trend.",
          "Aerobic drift (Pw:HR decoupling) compares output per heartbeat in the second half of a ride with the first. Under 5% on a steady ride of an hour or more = good durability.",
          "Zone 2 share is the time at 55–75% of FTP across these rides — the base most endurance plans build on.",
          "Races are on the Racing tab. If a ride is filed in the wrong place, change it in the Type column.",
        ]}
        terms={["ef", "decoupling", "zones", "if", "raceDetect", "quality"]}
      />
      <SyncBanner status={ctx.status} compact />
      <div className="kpis">
        <Kpi label="Endurance rides" value={String(rides.length)} foot={`${fmt(rides.reduce((s, r) => s + r.movingSec, 0) / 3600, 0)} h total`} />
        <Kpi label="Efficiency trend" value={efChangePct != null ? `${efChangePct >= 0 ? "+" : ""}${efChangePct.toFixed(1)}%` : "—"} foot="EF change over the period" />
        <Kpi label="Median EF" value={fmt(medianOf(rd.map(ef)), 2)} unit="W/bpm" />
        <Kpi label="Median drift" value={fmt(medianOf(rd.map(drift)), 1, "%")} foot="rides ≥ 1 h" />
        <Kpi label="Zone 2 share" value={total ? `${Math.round((z2 / total) * 100)}%` : "—"} foot="55–75% FTP" />
        <Kpi label="Median IF" value={fmt(medianOf(rd.map(IF)), 2)} />
        <Kpi label="Longest ride" value={longest ? fmtDuration(longest.movingSec) : "—"} foot={longest ? `${fmt(longest.distanceKm, 0)} km` : undefined} />
      </div>
      <div className="stack">
        <div className="grid grid-2">
          <Panel title="Aerobic efficiency over time" note="dots = rides · line = trend">
            {efPts.length >= 3 ? (
              <TimeScatterChart points={efPts} line={efLine} unit="W/bpm" name="EF" lineName="Trend" />
            ) : (
              <p className="muted">Needs at least 3 analysed rides with both power and heart rate.</p>
            )}
          </Panel>
          <Panel title="Weekly endurance volume" note="last 26 weeks · bars = hours · line = median IF">
            <BarsLineChart data={weekly} bar={{ key: "hours", name: "Hours" }} line={{ key: "if", name: "Median IF" }} barUnit="h" />
          </Panel>
        </div>
        <Panel title="Endurance rides" note={rd.length > 60 ? `latest 60 of ${rd.length}` : undefined}>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Ride</th>
                  <th className="num">Time</th>
                  <th className="num">Dist</th>
                  <th className="num">NP</th>
                  <th className="num">IF</th>
                  <th className="num">Avg HR</th>
                  <th className="num">EF</th>
                  <th className="num">Drift</th>
                  <th>Why</th>
                  <th>Type</th>
                </tr>
              </thead>
              <tbody>
                {rd.slice(0, 60).map((x) => (
                  <tr key={x.r.id}>
                    <td className="muted">{fmtDate(x.r.local)}</td>
                    <td>
                      <Link href={`/dashboard/activity/${x.r.id}`}>{x.r.name}</Link>
                    </td>
                    <td className="num">{fmtDuration(x.r.movingSec)}</td>
                    <td className="num">{fmt(x.r.distanceKm, 1)}</td>
                    <td className="num">{fmt(x.d?.np)}</td>
                    <td className="num">{fmt(IF(x), 2)}</td>
                    <td className="num">{fmt(x.r.hr)}</td>
                    <td className="num">{fmt(ef(x), 2)}</td>
                    <td className="num" style={{ color: drift(x) == null ? undefined : drift(x)! < 5 ? "var(--good)" : "var(--warn)" }}>{fmt(drift(x), 1, "%")}</td>
                    <td>
                      <KindSourceBadge source={x.k.source} />
                    </td>
                    <td>
                      <KindSelect id={x.r.id} value={ctx.overrides[x.r.id] ?? "auto"} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
