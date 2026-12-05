import { getSession } from "@/lib/session";
import { loadHistory } from "@/lib/history";
import { PageIntro, StravaErrorPanel } from "@/components/ui";
import { StatsExplorer } from "@/components/stats-explorer";
import { fmtDate } from "@/lib/format";

export default async function StatsPage() {
  const session = (await getSession())!;
  let ctx;
  try {
    ctx = await loadHistory(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  return (
    <>
      <PageIntro
        title="Stats"
        what={`Choose a date range and a metric to see totals and the typical ride — mean, median and spread — grouped by week, month or year. Data goes back to ${fmtDate(ctx.since)}.`}
        how={[
          "Mean and median are per ride. When they differ a lot, a few unusual rides (a century, a short spin) are skewing the mean — trust the median for a 'typical' ride.",
          "The shaded band is mean ± 1 standard deviation: a wide band means your rides in that period were very different from each other.",
          "Indoor rides are excluded by default because their speed and distance aren't comparable with the road.",
          "Average power without a power meter is Strava's estimate.",
        ]}
        terms={["mean", "median", "std", "iqr", "climbRate", "stravaPower"]}
      />
      <StatsExplorer rides={ctx.records} since={ctx.since} />
    </>
  );
}
