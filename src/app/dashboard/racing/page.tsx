import Link from "next/link";
import { getSession } from "@/lib/session";
import { loadPerformance } from "@/lib/performance-data";
import { POWER_BIN_W, powerOk } from "@/lib/analytics/derived";
import { bestCurve, medianOf, surgeCount } from "@/lib/analytics/performance";
import { fmt, fmtDate, fmtDuration } from "@/lib/format";
import { Kpi, PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { SyncBanner } from "@/components/sync-status";
import { BarsLineChart, CurveCompareChart } from "@/components/charts2";
import { KindSelect } from "@/components/kind-select";
import { KindSourceBadge } from "@/components/kind-badge";

export default async function RacingPage() {
  const session = (await getSession())!;
  let ctx;
  try {
    ctx = await loadPerformance(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const { ftp, riderMass: mass } = ctx.physics;
  const races = ctx.records
    .filter((r) => ctx.kinds.get(r.id)?.kind === "race")
    .sort((a, b) => b.date.localeCompare(a.date));
  const rd = races.map((r) => ({ r, d: ctx.derived.get(r.id), k: ctx.kinds.get(r.id)! }));
  const withPower = rd.filter((x) => x.d && powerOk(x.d));
  const enduranceDerived = ctx.records
    .filter((r) => ctx.kinds.get(r.id)?.kind === "endurance")
    .map((r) => ctx.derived.get(r.id))
    .filter((d): d is NonNullable<typeof d> => !!d && powerOk(d));

  const IF = (x: (typeof rd)[number]) => (x.d?.np ? x.d.np / ftp : null);
  const VI = (x: (typeof rd)[number]) => (x.d?.np && x.d.avgP ? x.d.np / x.d.avgP : null);
  const sph = (x: (typeof rd)[number]) => (x.d ? surgeCount(x.d, ftp) / (x.d.movingSec / 3600) : null);
  const fin = (x: (typeof rd)[number]) => (x.d?.last10P && x.d.avgP ? x.d.last10P / x.d.avgP : null);
  let above = 0, total = 0;
  for (const { d } of withPower) {
    d!.hist.forEach((c, b) => {
      total += c;
      if (b * POWER_BIN_W >= ftp) above += c;
    });
  }
  const raceCurve = bestCurve(withPower.map((x) => x.d!));
  const chart = [...withPower].reverse().map((x) => ({
    label: fmtDate(x.r.local).replace(/ \d{4}$/, ""),
    np: Math.round(x.d!.np ?? 0),
    surges: +(sph(x) ?? 0).toFixed(1),
  }));

  return (
    <>
      <PageIntro
        title="Racing"
        what="Your races and race-like rides judged on race metrics: how hard and how surgy they were, how many attacks you could answer, and whether you faded at the end."
        how={[
          "A ride counts as a race if you tag it Race in Strava, if you set it here, or if the data looks like racing (hard, surgy and under 3 hours). Use the dropdown on any row to correct it.",
          "Intensity Factor (IF) shows how hard the race was relative to your FTP; Variability Index (VI) shows how surgy it was.",
          "Surges per hour count separate 10-second efforts above 150% of FTP — the attacks and accelerations crits are made of.",
          "Finishing strength compares your power in the last 10% of the race with your race average.",
          "Without a power meter, drafting makes modelled power read high in races, so compare races with each other rather than with lab numbers.",
        ]}
        terms={["raceDetect", "if", "vi", "np", "surges", "finishRatio", "powerCurve", "modelledPower"]}
      />
      <SyncBanner status={ctx.status} compact />
      <div className="kpis">
        <Kpi label="Races" value={String(races.length)} foot={`${races.filter((r) => ctx.kinds.get(r.id)?.source === "auto").length} auto-detected`} />
        <Kpi label="Median speed" value={fmt(medianOf(races.map((r) => r.speedKph)), 1)} unit="km/h" />
        <Kpi label="Median IF" value={fmt(medianOf(withPower.map(IF)), 2)} />
        <Kpi label="Median VI" value={fmt(medianOf(withPower.map(VI)), 2)} />
        <Kpi label="Surges / hour" value={fmt(medianOf(withPower.map(sph)), 0)} foot="median" />
        <Kpi label="Finishing strength" value={fmt((medianOf(withPower.map(fin)) ?? NaN) * 100, 0, "%")} foot="last 10% vs average" />
        <Kpi label="Time above FTP" value={total ? `${Math.round((above / total) * 100)}%` : "—"} />
        <Kpi label="Best race 1 min" value={fmt(raceCurve[60])} unit="W" foot={raceCurve[60] ? `${(raceCurve[60] / mass).toFixed(1)} W/kg` : undefined} />
      </div>

      {races.length === 0 ? (
        <Panel title="No races yet">
          <p className="empty">Tag a ride as Race in Strava, or open the Endurance tab and switch a ride to Race.</p>
        </Panel>
      ) : (
        <div className="stack">
          <div className="grid grid-2">
            <Panel title="Race by race" note="bars = NP · line = surges per hour">
              <BarsLineChart data={chart} bar={{ key: "np", name: "NP (W)" }} line={{ key: "surges", name: "Surges / h" }} barUnit="W" />
            </Panel>
            <Panel title="Race vs endurance power" note="best power by duration">
              <CurveCompareChart
                secs={[5, 15, 30, 60, 120, 300, 600, 1200]}
                series={[
                  { name: "Races", values: raceCurve },
                  { name: "Endurance rides", values: bestCurve(enduranceDerived) },
                ]}
              />
            </Panel>
          </div>
          <Panel title="Races">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Ride</th>
                    <th>Why</th>
                    <th className="num">Time</th>
                    <th className="num">Speed</th>
                    <th className="num">NP</th>
                    <th className="num">IF</th>
                    <th className="num">VI</th>
                    <th className="num">Surges/h</th>
                    <th className="num">Max HR</th>
                    <th className="num">Finish</th>
                    <th>Type</th>
                  </tr>
                </thead>
                <tbody>
                  {rd.map((x) => (
                    <tr key={x.r.id}>
                      <td className="muted">{fmtDate(x.r.local)}</td>
                      <td>
                        <Link href={`/dashboard/activity/${x.r.id}`}>{x.r.name}</Link>
                      </td>
                      <td>
                        <KindSourceBadge source={x.k.source} />
                      </td>
                      <td className="num">{fmtDuration(x.r.movingSec)}</td>
                      <td className="num">{fmt(x.r.speedKph, 1)}</td>
                      <td className="num">{fmt(x.d?.np)}</td>
                      <td className="num">{fmt(IF(x), 2)}</td>
                      <td className="num">{fmt(VI(x), 2)}</td>
                      <td className="num">{fmt(sph(x), 0)}</td>
                      <td className="num">{fmt(x.d?.maxHr)}</td>
                      <td className="num">{fin(x) ? `${Math.round(fin(x)! * 100)}%` : "—"}</td>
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
      )}
    </>
  );
}
