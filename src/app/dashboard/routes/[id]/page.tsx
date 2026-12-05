import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { getRoute, getRouteStreams } from "@/lib/strava";
import { loadHistory } from "@/lib/history";
import { PageIntro, StravaErrorPanel } from "@/components/ui";
import { RoutePredictor } from "@/components/route-predictor";

/** Keep at most ~4000 points; the simulation resamples to 50 m anyway. */
function thin(distance: number[], altitude: number[]) {
  const step = Math.max(1, Math.ceil(distance.length / 4000));
  const d: number[] = [];
  const a: number[] = [];
  for (let i = 0; i < distance.length; i += step) {
    d.push(distance[i]);
    a.push(altitude[i]);
  }
  if (d[d.length - 1] !== distance[distance.length - 1]) {
    d.push(distance[distance.length - 1]);
    a.push(altitude[altitude.length - 1]);
  }
  return { d, a };
}

export default async function RoutePage({ params }: PageProps<"/dashboard/routes/[id]">) {
  const { id } = await params;
  if (!/^\d{1,25}$/.test(id)) notFound();
  const session = (await getSession())!;
  let data;
  try {
    data = await Promise.all([getRoute(session, id), getRouteStreams(session, id), loadHistory(session)]);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const [route, streams, ctx] = data;
  const { d, a } = thin(streams.distance, streams.altitude);
  const m = ctx.model;
  const model = { riderMass: m.riderMass, equipmentMass: m.equipmentMass, cda: m.cda, crr: m.crr, rho: m.rho, eta: m.eta, ftp: m.ftp, lthr: m.lthr };

  return (
    <>
      <div className="sub" style={{ marginBottom: 6 }}>
        <Link href="/dashboard/routes">← Routes</Link>
      </div>
      <PageIntro
        title={route.name}
        what="Predicted time, speed and climb splits for this route at the power you choose, plus a cross-check against your ride history."
        how={[
          "Set a target power (or tap a preset). On climbs of 3% or more you can add a little extra effort, as most riders naturally do.",
          "Descents: below the coasting grade you stop pedalling, and speed is capped at the descent limit for bends and traffic — lower it for technical ghats.",
          "The physics estimate assumes still air and solo riding. The history check uses your past rides at a similar effort and terrain, so it already includes your typical stops, wind and traffic.",
          "If the two estimates disagree a lot, your rider model (Rider model tab) probably needs tuning.",
        ]}
        terms={["physicsSim", "sensitivity", "predBand", "vam", "wkg", "ftp"]}
      >
        <a className="view-strava" href={`https://www.strava.com/routes/${route.id_str}`} target="_blank" rel="noreferrer">
          View on Strava
        </a>
      </PageIntro>
      {d.length < 2 ? (
        <div className="callout">This route has no elevation data to simulate.</div>
      ) : (
        <RoutePredictor
          distance={d}
          altitude={a}
          model={model}
          rides={ctx.records}
          stravaEstimate={route.estimated_moving_time ?? null}
        />
      )}
    </>
  );
}
