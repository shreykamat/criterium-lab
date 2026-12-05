import { getSession } from "@/lib/session";
import { loadHistory } from "@/lib/history";
import { PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { RidesTable } from "@/components/rides-table";
import { fmtDate } from "@/lib/format";

export default async function RidesPage() {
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
        title="Rides"
        what={`Every ride since ${fmtDate(ctx.since)}. Open one for its full gradient, power, climb and pacing analysis.`}
        how={[
          "Click a column header to sort; filter by outdoor, indoor or races (rides tagged Race in Strava).",
          "Power marked * is Strava's estimate (no power meter). Inside a ride, Criterium Lab recomputes power from your own rider model.",
        ]}
        terms={["stravaPower"]}
      />
      <Panel title={`${ctx.records.length} rides`}>
        <RidesTable rides={ctx.records} />
      </Panel>
    </>
  );
}
