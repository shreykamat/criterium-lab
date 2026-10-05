import Link from "next/link";
import { getSession } from "@/lib/session";
import { getAthlete, isRide, listActivities, type StravaAthlete, type SummaryActivity } from "@/lib/strava";
import { getPrefs, resolveModel } from "@/lib/prefs";
import { fmt, fmtDate, fmtDuration } from "@/lib/format";
import { Kpi, Panel, StravaErrorPanel } from "@/components/ui";
import { WeeklyVolumeChart } from "@/components/charts";

const WEEKS = 12;

function weekStart(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7; // Monday = 0
  x.setUTCDate(x.getUTCDate() - dow);
  return x;
}

function weekly(rides: SummaryActivity[], now: Date) {
  const start = weekStart(now);
  start.setUTCDate(start.getUTCDate() - 7 * (WEEKS - 1));
  const buckets = Array.from({ length: WEEKS }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + 7 * i);
    return { key: d.getTime(), week: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }), km: 0, gain: 0, hours: 0 };
  });
  for (const r of rides) {
    const k = weekStart(new Date(r.start_date_local)).getTime();
    const b = buckets.find((x) => x.key === k);
    if (!b) continue;
    b.km += r.distance / 1000;
    b.gain += r.total_elevation_gain;
    b.hours += r.moving_time / 3600;
  }
  return buckets.map((b) => ({ week: b.week, km: Math.round(b.km), gain: Math.round(b.gain), hours: +b.hours.toFixed(1) }));
}

export default async function DashboardPage() {
  const session = (await getSession())!;
  const now = new Date();
  const after = Math.floor(now.getTime() / 1000) - WEEKS * 7 * 86400;

  let athlete: StravaAthlete;
  let activities: SummaryActivity[];
  try {
    [athlete, activities] = await Promise.all([
      getAthlete(session),
      // 12 weeks fits in one page of 100 for most riders; fetch a second page only if needed.
      listActivities(session, { after, perPage: 100 }),
    ]);
    if (activities.length === 100) {
      activities = activities.concat(await listActivities(session, { after, perPage: 100, page: 2 }));
    }
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }

  const model = resolveModel(await getPrefs(), athlete);
  const rides = activities.filter(isRide).sort((a, b) => b.start_date.localeCompare(a.start_date));
  const last28 = rides.filter((r) => now.getTime() - new Date(r.start_date).getTime() < 28 * 86400e3);
  const sum = (arr: SummaryActivity[], f: (a: SummaryActivity) => number) => arr.reduce((s, a) => s + f(a), 0);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{athlete.firstname}&apos;s rides</h1>
          <div className="sub">
            Last {WEEKS} weeks · {rides.length} rides
            {athlete.city ? ` · ${athlete.city}` : ""}
          </div>
        </div>
        <Link href="/dashboard/settings" className="btn">
          FTP {model.ftp} W · {model.riderMass} kg{" "}
          <span className="faint">({model.sources.ftp === "you" ? "custom" : model.sources.ftp})</span>
        </Link>
      </div>

      <div className="kpis">
        <Kpi label="FTP" value={String(model.ftp)} unit="W" foot={`${(model.ftp / model.riderMass).toFixed(2)} W/kg`} />
        <Kpi label="28-day distance" value={fmt(sum(last28, (a) => a.distance) / 1000)} unit="km" foot={`${last28.length} rides`} />
        <Kpi label="28-day climbing" value={fmt(sum(last28, (a) => a.total_elevation_gain))} unit="m" />
        <Kpi label="28-day time" value={fmt(sum(last28, (a) => a.moving_time) / 3600, 1)} unit="h" />
        <Kpi
          label="28-day energy"
          value={fmt(sum(last28, (a) => a.kilojoules ?? 0))}
          unit="kJ"
          foot="Strava estimate"
        />
      </div>

      <div className="grid" style={{ marginBottom: 16 }}>
        <Panel title="Weekly volume" note="distance bars · elevation line">
          <WeeklyVolumeChart data={weekly(rides, now)} />
        </Panel>
      </div>

      <Panel title="Rides" note="Open a ride for gradient, power and pacing analysis">
        {rides.length === 0 ? (
          <p className="muted">No rides in the last {WEEKS} weeks.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Ride</th>
                  <th className="num">Dist</th>
                  <th className="num">Elev</th>
                  <th className="num">Time</th>
                  <th className="num">Speed</th>
                  <th className="num">Power</th>
                  <th className="num">HR</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rides.map((r) => (
                  <tr key={r.id}>
                    <td className="muted">{fmtDate(r.start_date_local)}</td>
                    <td>
                      <Link href={`/dashboard/activity/${r.id}`}>{r.name}</Link>
                      {r.trainer && <span className="badge" style={{ marginLeft: 6 }}>indoor</span>}
                    </td>
                    <td className="num">{fmt(r.distance / 1000, 1)} km</td>
                    <td className="num">{fmt(r.total_elevation_gain)} m</td>
                    <td className="num">{fmtDuration(r.moving_time)}</td>
                    <td className="num">{fmt(r.average_speed * 3.6, 1)}</td>
                    <td className="num">
                      {r.average_watts ? `${Math.round(r.average_watts)} W` : "—"}
                      {r.average_watts && !r.device_watts ? <span className="faint">*</span> : null}
                    </td>
                    <td className="num">{fmt(r.average_heartrate)}</td>
                    <td>
                      <a className="view-strava" href={`https://www.strava.com/activities/${r.id}`} target="_blank" rel="noreferrer">
                        View on Strava
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="panel-note" style={{ marginTop: 10 }}>* Strava&apos;s own power estimate (no power meter).</p>
          </div>
        )}
      </Panel>
    </>
  );
}
