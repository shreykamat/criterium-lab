import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { getSegment, getSegmentEfforts, historyStart, StravaError, type SegmentEffort, type StravaSegment } from "@/lib/strava";
import { getPrefs, resolveModel } from "@/lib/prefs";
import { getAthlete } from "@/lib/strava";
import { physics } from "@/lib/performance-data";
import { powerForSpeed } from "@/lib/analytics/route";
import { slope, summarize } from "@/lib/analytics/stats";
import { fmt, fmtDate, fmtDuration } from "@/lib/format";
import { Kpi, PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { TimeScatterChart } from "@/components/charts2";

export default async function SegmentPage({ params }: PageProps<"/dashboard/segments/[id]">) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const session = (await getSession())!;
  let seg: StravaSegment;
  let efforts: SegmentEffort[];
  let model;
  try {
    const [s, athlete, prefs] = await Promise.all([getSegment(session, id), getAthlete(session), getPrefs()]);
    seg = s;
    model = physics(resolveModel(prefs, athlete));
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  try {
    efforts = await getSegmentEfforts(session, id, historyStart(), new Date());
  } catch (e) {
    if (e instanceof StravaError && (e.status === 402 || e.status === 403)) {
      return (
        <>
          <PageIntro title={seg.name} what="Your attempts on this segment." />
          <div className="callout">Strava only shares your segment attempts with apps when your Strava account has an active subscription.</div>
        </>
      );
    }
    return <StravaErrorPanel error={e} />;
  }
  efforts.sort((a, b) => a.start_date.localeCompare(b.start_date));
  const gain = Math.max(0, seg.elevation_high - seg.elevation_low);
  const est = (e: SegmentEffort) => powerForSpeed(seg.distance / e.elapsed_time, seg.average_grade, model);
  const best = efforts.reduce<SegmentEffort | null>((m, e) => (!m || e.elapsed_time < m.elapsed_time ? e : m), null);
  const times = summarize(efforts.map((e) => e.elapsed_time));
  const trend = slope(efforts.map((e) => new Date(e.start_date).getTime() / 86400e3 / 30), efforts.map((e) => e.elapsed_time));
  const climbing = seg.average_grade >= 2;

  return (
    <>
      <PageIntro
        title={seg.name}
        what={`${fmt(seg.distance / 1000, 2)} km at ${fmt(seg.average_grade, 1)}% · ${fmt(gain)} m. Every attempt since ${fmtDate(historyStart().toISOString())}, compared.`}
        how={[
          "Each dot is one attempt; lower is faster. The trend line shows whether you're getting quicker month by month.",
          "Estimated power is the steady power your rider model needs to ride the segment in that time. It's solid on climbs, rough on flat or downhill segments (wind, drafting).",
          climbing ? "VAM (vertical metres per hour) lets you compare climbing efforts across different climbs." : "On flat segments, drafting and wind dominate — compare times, not power.",
        ]}
        terms={["wkg", "vam", "modelledPower"]}
      >
        <a className="view-strava" href={`https://www.strava.com/segments/${seg.id}`} target="_blank" rel="noreferrer">
          View on Strava
        </a>
      </PageIntro>
      <div className="kpis">
        <Kpi label="Attempts" value={String(efforts.length)} />
        <Kpi label="Best time" value={best ? fmtDuration(best.elapsed_time) : "—"} foot={best ? fmtDate(best.start_date_local) : undefined} />
        <Kpi label="Median time" value={times.median != null ? fmtDuration(times.median) : "—"} foot={times.std != null ? `σ ${fmtDuration(times.std)}` : undefined} />
        <Kpi
          label="Trend"
          value={trend ? `${trend.slope > 0 ? "+" : "−"}${fmtDuration(Math.abs(trend.slope))}` : "—"}
          foot={trend ? `per month · ${trend.slope < 0 ? "getting faster" : "getting slower"}` : "needs 5+ attempts"}
        />
        {best && (
          <Kpi label="Best est. power" value={fmt(est(best))} unit="W" foot={`${(est(best) / model.riderMass).toFixed(2)} W/kg`} />
        )}
        {best && climbing && <Kpi label="Best VAM" value={fmt((gain / best.elapsed_time) * 3600)} unit="m/h" />}
      </div>
      {efforts.length === 0 ? (
        <Panel title="No attempts">
          <p className="empty">No attempts on this segment since the start of last year.</p>
        </Panel>
      ) : (
        <div className="stack">
          <Panel title="Attempts over time" note="lower = faster">
            <TimeScatterChart
              points={efforts.map((e) => ({ t: new Date(e.start_date).getTime(), y: +(e.elapsed_time / 60).toFixed(2), label: fmtDate(e.start_date_local) }))}
              line={
                trend
                  ? [efforts[0], efforts[efforts.length - 1]].map((e) => {
                      const t = new Date(e.start_date).getTime();
                      return { t, y: +((trend.intercept + trend.slope * (t / 86400e3 / 30)) / 60).toFixed(2) };
                    })
                  : undefined
              }
              unit="min"
              name="Attempt"
              lineName="Trend"
              refY={best ? { y: +(best.elapsed_time / 60).toFixed(2), label: "best" } : undefined}
            />
          </Panel>
          <Panel title="All attempts">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="num">Time</th>
                    <th className="num">vs best</th>
                    <th className="num">Speed</th>
                    <th className="num">Est. power</th>
                    <th className="num">W/kg</th>
                    {climbing && <th className="num">VAM</th>}
                    <th className="num">Avg HR</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {[...efforts].reverse().map((e) => (
                    <tr key={e.id}>
                      <td className="muted">{fmtDate(e.start_date_local)}</td>
                      <td className="num">
                        {fmtDuration(e.elapsed_time)} {e === best && <span className="badge measured">best</span>}
                      </td>
                      <td className="num">{best && e !== best ? `+${fmtDuration(e.elapsed_time - best.elapsed_time)}` : "—"}</td>
                      <td className="num">{fmt((seg.distance / e.elapsed_time) * 3.6, 1)}</td>
                      <td className="num">
                        {fmt(e.device_watts && e.average_watts ? e.average_watts : est(e))}
                        {e.device_watts ? "" : <span className="faint">~</span>}
                      </td>
                      <td className="num">{fmt((e.device_watts && e.average_watts ? e.average_watts : est(e)) / model.riderMass, 2)}</td>
                      {climbing && <td className="num">{fmt((gain / e.elapsed_time) * 3600)}</td>}
                      <td className="num">{fmt(e.average_heartrate)}</td>
                      <td>
                        <Link href={`/dashboard/activity/${e.activity.id}`}>Ride →</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="panel-note" style={{ marginTop: 8 }}>~ = estimated from time, gradient and your rider model.</p>
          </Panel>
        </div>
      )}
    </>
  );
}
