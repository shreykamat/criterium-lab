import Link from "next/link";
import { getSession } from "@/lib/session";
import { hasScope, listRoutes, type StravaRoute } from "@/lib/strava";
import { PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { fmt, fmtDuration } from "@/lib/format";

export default async function RoutesPage() {
  const session = (await getSession())!;
  let routes: StravaRoute[];
  try {
    routes = (await listRoutes(session)).filter((r) => r.type === 1);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const canSeePrivate = hasScope(session.scope, "read_all");

  return (
    <>
      <PageIntro
        title="Route predictor"
        what="Pick one of your saved Strava routes to predict your time, speed and climb-by-climb splits at the power you choose."
        how={[
          "Create or star routes in Strava (Maps → Routes); they appear here automatically.",
          "On the route page, choose a target power — or a preset like Endurance or Threshold based on your FTP — and the prediction updates instantly.",
        ]}
        terms={["physicsSim", "sensitivity"]}
      />
      {!canSeePrivate && (
        <div className="callout" style={{ marginBottom: 16 }}>
          Private routes need an extra Strava permission. <a href="/api/auth/login">Reconnect with Strava</a> to grant it — public routes are shown below either way.
        </div>
      )}
      <Panel title={`${routes.length} saved ride routes`}>
        {routes.length === 0 ? (
          <p className="empty">No saved cycling routes yet. Create one in Strava (Maps → Create route) and refresh.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Route</th>
                  <th className="num">Distance</th>
                  <th className="num">Elevation</th>
                  <th className="num">Climbing rate</th>
                  <th className="num">Strava estimate</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {routes.map((r) => (
                  <tr key={r.id_str}>
                    <td>
                      <Link href={`/dashboard/routes/${r.id_str}`}>{r.name}</Link>
                      {r.starred && <span className="badge" style={{ marginLeft: 6 }}>★</span>}
                      {r.private && <span className="badge" style={{ marginLeft: 6 }}>private</span>}
                    </td>
                    <td className="num">{fmt(r.distance / 1000, 1)} km</td>
                    <td className="num">{fmt(r.elevation_gain)} m</td>
                    <td className="num">{fmt(r.elevation_gain / (r.distance / 1000), 1)} m/km</td>
                    <td className="num">{r.estimated_moving_time ? fmtDuration(r.estimated_moving_time) : "—"}</td>
                    <td>
                      <a className="view-strava" href={`https://www.strava.com/routes/${r.id_str}`} target="_blank" rel="noreferrer">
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
