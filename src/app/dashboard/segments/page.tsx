import Link from "next/link";
import { getSession } from "@/lib/session";
import { listStarredSegments, type StravaSegment } from "@/lib/strava";
import { PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { fmt } from "@/lib/format";

export default async function SegmentsPage() {
  const session = (await getSession())!;
  let segs: StravaSegment[];
  try {
    segs = (await listStarredSegments(session)).filter((s) => !s.activity_type || s.activity_type === "Ride");
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  return (
    <>
      <PageIntro
        title="Segments"
        what="Every attempt you've made on your starred Strava segments, side by side — time, estimated power, heart rate and how you're trending."
        how={[
          "Star segments in Strava (on a segment page, tap the star) — e.g. your benchmark climbs — and they appear here.",
          "Open a segment to see all your attempts since the start of last year, your best, and whether you're getting faster.",
        ]}
        terms={["wkg", "vam", "modelledPower"]}
      />
      <Panel title={`${segs.length} starred segments`}>
        {segs.length === 0 ? (
          <p className="empty">No starred cycling segments yet. Star your benchmark climbs in Strava, then refresh.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Segment</th>
                  <th className="num">Length</th>
                  <th className="num">Avg grade</th>
                  <th className="num">Elevation</th>
                  <th>Place</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {segs.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link href={`/dashboard/segments/${s.id}`}>{s.name}</Link>
                    </td>
                    <td className="num">{fmt(s.distance / 1000, 2)} km</td>
                    <td className="num">{fmt(s.average_grade, 1)}%</td>
                    <td className="num">{fmt(s.elevation_high - s.elevation_low)} m</td>
                    <td className="muted">{s.city ?? ""}</td>
                    <td>
                      <a className="view-strava" href={`https://www.strava.com/segments/${s.id}`} target="_blank" rel="noreferrer">
                        View on Strava
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
