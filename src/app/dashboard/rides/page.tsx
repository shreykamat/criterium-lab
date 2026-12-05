import { getSession } from "@/lib/session";
import { loadPerformance } from "@/lib/performance-data";
import { SyncBanner } from "@/components/sync-status";
import type { RideExtras } from "@/components/rides-table";
import { PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { RidesTable } from "@/components/rides-table";
import { fmtDate } from "@/lib/format";

function extrasOf(ctx: Awaited<ReturnType<typeof loadPerformance>>): Record<number, RideExtras> {
  const out: Record<number, RideExtras> = {};
  for (const r of ctx.records) {
    const d = ctx.derived.get(r.id);
    out[r.id] = { kind: ctx.kinds.get(r.id)?.kind, flags: d?.quality.filter((f) => f !== "short") };
  }
  return out;
}

export default async function RidesPage() {
  const session = (await getSession())!;
  let ctx;
  try {
    ctx = await loadPerformance(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  return (
    <>
      <PageIntro
        title="Rides"
        what={`Every ride since ${fmtDate(ctx.since)}. Open one for its full gradient, power, climb and pacing analysis.`}
        how={[
          "Click a column header to sort; filter by outdoor, indoor or races (rides tagged Race in Strava).",
          "Power marked * is Strava's estimate (no power meter). Inside a ride, Criterium Lab recomputes power from your own rider model.",
          "Red 'race' badges include rides auto-detected as races; amber badges flag data problems (hover for details). Flagged rides are left out of the analyses they'd distort.",
        ]}
        terms={["stravaPower", "raceDetect", "quality"]}
      />
      <SyncBanner status={ctx.status} compact />
      <Panel title={`${ctx.records.length} rides`}>
        <RidesTable rides={ctx.records} extras={extrasOf(ctx)} />
      </Panel>
    </>
  );
}
