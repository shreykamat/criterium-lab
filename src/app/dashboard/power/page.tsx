import Link from "next/link";
import { getSession } from "@/lib/session";
import { loadPerformance } from "@/lib/performance-data";
import { powerOk, type RideDerived } from "@/lib/analytics/derived";
import { bestCurve, cpPower, estimateFtp, fitCp, thresholdCurve } from "@/lib/analytics/performance";
import { groupBy, periodLabel, periodRange, summarize } from "@/lib/analytics/stats";
import { fmt, fmtCurveLabel } from "@/lib/format";
import { Kpi, PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { SyncBanner } from "@/components/sync-status";
import { CpChart, CurveCompareChart, MonthlyTrendChart } from "@/components/charts2";

const COMPARE_SECS = [5, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600];
const TABLE_SECS = [5, 60, 300, 1200];
const TREND_SECS = [60, 300, 1200];

export default async function PowerPage({ searchParams }: PageProps<"/dashboard/power">) {
  const session = (await getSession())!;
  const sp = await searchParams;
  const d = TREND_SECS.includes(Number(sp.d)) ? Number(sp.d) : 300;
  let ctx;
  try {
    ctx = await loadPerformance(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const mass = ctx.physics.riderMass;
  const now = new Date();
  const year = now.getUTCFullYear();
  const rides = [...ctx.derived.values()].filter(powerOk);
  const inYear = (y: number) => rides.filter((r) => r.local.startsWith(String(y)));
  const lastDays = (from: number, to = 0) =>
    rides.filter((r) => {
      const age = (now.getTime() - new Date(r.date).getTime()) / 86400e3;
      return age < from && age >= to;
    });
  const r90 = lastDays(90);
  const p90 = lastDays(180, 90);
  const modelledShare = rides.length ? rides.filter((r) => r.source === "modelled").length / rides.length : 0;

  const series = [
    { name: String(year - 1), values: bestCurve(inYear(year - 1)) },
    { name: String(year), values: bestCurve(inYear(year)) },
    { name: "Last 90 days", values: bestCurve(r90) },
  ];
  const wkgSeries = series.map((s) => ({
    name: s.name,
    values: Object.fromEntries(Object.entries(s.values).map(([k, v]) => [k, (v as number) / mass])),
  }));

  // CP / FTP only from threshold-safe efforts (all efforts with a power meter, climbs only without).
  const cpNow = fitCp(thresholdCurve(r90));
  const cpPrev = fitCp(thresholdCurve(p90));
  const est = estimateFtp(r90);
  const eftp = est?.watts ?? null;

  const yearStats = (rs: RideDerived[], s: number) => summarize(rs.map((r) => r.curve[s] ?? null));
  const pct = (a: number | null | undefined, b: number | null | undefined) => (a && b ? ((a - b) / b) * 100 : null);

  const groups = groupBy(rides, (r) => new Date(r.local), "month");
  const monthly = periodRange(new Date(`${ctx.since}T00:00:00Z`), now, "month").map((k) => {
    const s = summarize((groups.get(k) ?? []).map((r) => r.curve[d] ?? null));
    const r1 = (x: number | null) => (x == null ? null : Math.round(x));
    return {
      label: periodLabel(k, "month"),
      mean: r1(s.mean),
      median: r1(s.median),
      best: r1(s.max),
      band: s.mean != null && s.std != null ? ([Math.round(s.mean - s.std), Math.round(s.mean + s.std)] as [number, number]) : null,
      n: s.n,
    };
  });

  const cpModel = cpNow ? [60, 90, 120, 180, 300, 480, 720, 1200, 1800, 2400].map((s) => ({ sec: s, watts: Math.round(cpPower(cpNow, s)) })) : [];

  return (
    <>
      <PageIntro
        title="Power trends"
        what="How your best power at every duration has changed — last year vs this year vs the last 90 days — with month-by-month averages, spread and bests, plus your critical power."
        how={[
          "The curve chart overlays your best power for each duration in each period. A higher line = stronger at that duration.",
          "The table gives, for each year, your single best plus the mean, median and spread of each ride's best — the best shows your peak, the median shows your typical hard ride.",
          "The monthly chart tracks one duration over time; pick 1 min, 5 min or 20 min.",
          "Without a power meter all power is modelled from speed and gradient. The curves show every effort, so group rides and races (where you draft) read high. FTP, critical power and W′ therefore use only climbing efforts, where gravity dominates and drafting barely matters.",
        ]}
        terms={["powerCurve", "wkg", "cp", "wPrime", "median", "std", "modelledPower", "quality", "syncCache"]}
      />
      <SyncBanner status={ctx.status} />

      <div className="kpis">
        <Kpi label="Estimated FTP" value={fmt(eftp)} unit="W" foot={eftp ? `${(eftp / mass).toFixed(2)} W/kg · ${est?.method === "cp" ? "CP" : "95% of best 20 min"}${modelledShare > 0.5 ? " on climbs" : ""} · setting ${ctx.physics.ftp} W` : `no hard climbs in 90 days · setting ${ctx.physics.ftp} W`} />
        <Kpi label="Critical power" value={fmt(cpNow?.cp)} unit="W" foot={cpPrev && cpNow ? `${pct(cpNow.cp, cpPrev.cp)! >= 0 ? "+" : ""}${pct(cpNow.cp, cpPrev.cp)!.toFixed(1)}% vs previous 90 days` : "last 90 days"} />
        <Kpi label="W′" value={cpNow ? (cpNow.wPrime / 1000).toFixed(1) : "—"} unit="kJ" foot={cpPrev && cpNow ? `previous 90 days ${(cpPrev.wPrime / 1000).toFixed(1)} kJ` : undefined} />
        <Kpi label="Best 5 min (90 d)" value={fmt(bestCurve(r90)[300])} unit="W" foot={bestCurve(r90)[300] ? `${(bestCurve(r90)[300]! / mass).toFixed(2)} W/kg` : undefined} />
        <Kpi label="Rides analysed" value={String(rides.length)} foot={modelledShare > 0.5 ? `${Math.round(modelledShare * 100)}% modelled power` : "power meter data"} />
      </div>

      <div className="stack">
        <div className="grid grid-2">
          <Panel title="Best power by duration" note="watts">
            <CurveCompareChart secs={COMPARE_SECS} series={series} />
          </Panel>
          <Panel title="Best power per kg" note="W/kg — what decides climbing">
            <CurveCompareChart secs={COMPARE_SECS} series={wkgSeries} unit="W/kg" />
          </Panel>
        </div>

        <Panel title="Year on year" note="per-ride best efforts">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Duration</th>
                  <th className="num">{year - 1} best</th>
                  <th className="num">{year} best</th>
                  <th className="num">Change</th>
                  <th className="num">{year - 1} mean ± σ</th>
                  <th className="num">{year} mean ± σ</th>
                  <th className="num">{year - 1} median</th>
                  <th className="num">{year} median</th>
                  <th className="num">Rides ({year - 1} / {year})</th>
                </tr>
              </thead>
              <tbody>
                {TABLE_SECS.map((s) => {
                  const a = yearStats(inYear(year - 1), s);
                  const b = yearStats(inYear(year), s);
                  const ch = pct(b.max, a.max);
                  return (
                    <tr key={s}>
                      <td>{fmtCurveLabel(s)}</td>
                      <td className="num">{fmt(a.max)}</td>
                      <td className="num">{fmt(b.max)}</td>
                      <td className="num" style={{ color: ch == null ? undefined : ch >= 0 ? "var(--good)" : "var(--bad)" }}>
                        {ch == null ? "—" : `${ch >= 0 ? "+" : ""}${ch.toFixed(1)}%`}
                      </td>
                      <td className="num">{a.mean != null ? `${fmt(a.mean)} ± ${fmt(a.std)}` : "—"}</td>
                      <td className="num">{b.mean != null ? `${fmt(b.mean)} ± ${fmt(b.std)}` : "—"}</td>
                      <td className="num">{fmt(a.median)}</td>
                      <td className="num">{fmt(b.median)}</td>
                      <td className="num">
                        {a.n} / {b.n}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel
          title={`${fmtCurveLabel(d)} power, month by month`}
          note={
            <span className="seg" role="group" aria-label="Duration">
              {TREND_SECS.map((s) => (
                <Link key={s} href={`/dashboard/power?d=${s}`} className={s === d ? "on seg-link" : "seg-link"} scroll={false}>
                  {fmtCurveLabel(s)}
                </Link>
              ))}
            </span>
          }
        >
          <MonthlyTrendChart data={monthly} unit="W" />
        </Panel>

        <Panel title="Critical power model" note={`last 90 days · best 3–20 min efforts${modelledShare > 0.5 ? " on climbs" : ""}`}>
          {cpNow ? (
            <>
              <CpChart points={cpNow.points} model={cpModel} />
              <p className="panel-note">
                CP {Math.round(cpNow.cp)} W ({(cpNow.cp / mass).toFixed(2)} W/kg) · W′ {(cpNow.wPrime / 1000).toFixed(1)} kJ · fit R² {cpNow.r2.toFixed(3)}. In a crit, W′ ≈{" "}
                {Math.round(cpNow.wPrime / (cpNow.cp * 0.5 * 10))} ten-second surges at 150% of CP before you need to recover.
                {modelledShare > 0.5 && " With modelled power W′ is a rough estimate."}
              </p>
            </>
          ) : (
            <p className="muted">
              Needs at least three hard efforts between 3 and 20 minutes in the last 90 days{modelledShare > 0.5 ? " on climbs of 3% or steeper (without a power meter, flat and group efforts aren't trustworthy for this)" : ""}.
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}
