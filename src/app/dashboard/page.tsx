import Link from "next/link";
import { getSession } from "@/lib/session";
import { loadPerformance } from "@/lib/performance-data";
import { SyncBanner } from "@/components/sync-status";
import { fmt } from "@/lib/format";
import { groupBy, periodLabel, periodRange } from "@/lib/analytics/stats";
import type { RideRecord } from "@/lib/analytics/rides";
import { Kpi, PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { WeeklyVolumeChart } from "@/components/charts";
import { RidesTable } from "@/components/rides-table";
import { InstallCard } from "@/components/pwa";

const WEEKS = 12;

function weekly(rides: RideRecord[], now: Date) {
  const from = new Date(now.getTime() - (WEEKS - 1) * 7 * 86400e3);
  const groups = groupBy(rides, (r) => new Date(r.local), "week");
  return periodRange(from, now, "week").map((k) => {
    const rs = groups.get(k) ?? [];
    return {
      week: periodLabel(k, "week"),
      km: Math.round(rs.reduce((s, r) => s + r.distanceKm, 0)),
      gain: Math.round(rs.reduce((s, r) => s + r.gain, 0)),
      hours: +(rs.reduce((s, r) => s + r.movingSec, 0) / 3600).toFixed(1),
    };
  });
}

const EXPLORE = [
  { href: "/dashboard/profile", title: "Rider profile", text: "Your strengths, weaknesses and rider type from your best efforts — and what to train next." },
  { href: "/dashboard/racing", title: "Racing", text: "Races judged on race metrics: intensity, surges, finishing strength." },
  { href: "/dashboard/fitness", title: "Fitness & form", text: "Training load, fatigue and whether you're fresh for race day." },
  { href: "/dashboard/stats", title: "Stats", text: "Mean, median and spread of distance, speed, HR and power by week, month or year." },
  { href: "/dashboard/predict", title: "Predictor", text: "Predict speed and finishing time from target HR or power, with an uncertainty band." },
  { href: "/dashboard/routes", title: "Routes", text: "Pick a saved Strava route and get expected time, speed and climb-by-climb splits." },
  { href: "/dashboard/conditions", title: "Heat", text: "How temperature and humidity change your heart rate and speed." },
];

export default async function DashboardPage() {
  const session = (await getSession())!;
  let ctx;
  try {
    ctx = await loadPerformance(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const { athlete, model, records } = ctx;
  const now = new Date();
  const last28 = records.filter((r) => now.getTime() - new Date(r.date).getTime() < 28 * 86400e3);
  const sum = (f: (r: RideRecord) => number) => last28.reduce((s, r) => s + f(r), 0);

  return (
    <>
      <PageIntro
        title={`${athlete.firstname}'s overview`}
        what="Your last four weeks at a glance, recent training volume, and your latest rides. Use the tabs above for deeper analysis."
        how={[
          "The tiles cover the last 28 days. The chart shows 12 weeks: bars are distance, the line is elevation gain.",
          "FTP and weight come from Strava unless you set your own on the Rider model tab — they drive every W/kg, zone and TSS figure in the app.",
        ]}
        terms={["ftp", "wkg"]}
      >
        <Link href="/dashboard/settings" className="btn">
          FTP {model.ftp} W · {model.riderMass} kg{" "}
          <span className="faint">({model.sources.ftp === "you" ? "custom" : model.sources.ftp})</span>
        </Link>
      </PageIntro>

      <InstallCard dismissible />
      <SyncBanner status={ctx.status} compact />

      <div className="kpis">
        <Kpi label="FTP" value={String(model.ftp)} unit="W" foot={`${(model.ftp / model.riderMass).toFixed(2)} W/kg`} />
        <Kpi label="28-day distance" value={fmt(sum((r) => r.distanceKm))} unit="km" foot={`${last28.length} rides`} />
        <Kpi label="28-day climbing" value={fmt(sum((r) => r.gain))} unit="m" />
        <Kpi label="28-day time" value={fmt(sum((r) => r.movingSec) / 3600, 1)} unit="h" />
        <Kpi label="28-day energy" value={fmt(sum((r) => r.kj ?? 0))} unit="kJ" foot="Strava estimate" />
      </div>

      <div className="grid" style={{ marginBottom: 16 }}>
        <Panel title="Weekly volume" note="distance bars · elevation line">
          <WeeklyVolumeChart data={weekly(records, now)} />
        </Panel>
      </div>

      <div className="feature-list" style={{ marginTop: 0, marginBottom: 16 }}>
        {EXPLORE.map((e) => (
          <Link key={e.href} href={e.href} className="panel explore-card">
            <h3>{e.title} →</h3>
            <p className="sub" style={{ fontSize: "0.86rem" }}>{e.text}</p>
          </Link>
        ))}
      </div>

      <Panel title="Recent rides" note={<Link href="/dashboard/rides">All rides →</Link>}>
        <RidesTable rides={records} limit={8} />
      </Panel>
    </>
  );
}
