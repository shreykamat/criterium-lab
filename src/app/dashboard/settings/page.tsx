import { getSession } from "@/lib/session";
import { getAthlete, type StravaAthlete } from "@/lib/strava";
import { PREF_LIMITS, getPrefs, resolveModel } from "@/lib/prefs";
import type { RiderModel } from "@/lib/analytics/types";
import { Panel } from "@/components/ui";
import { resetPrefs, savePrefs } from "./actions";

export default async function SettingsPage({ searchParams }: PageProps<"/dashboard/settings">) {
  const session = (await getSession())!;
  const saved = (await searchParams).saved === "1";
  const prefs = await getPrefs();
  let athlete: StravaAthlete | null = null;
  try {
    athlete = await getAthlete(session);
  } catch {
    athlete = null;
  }
  const model = resolveModel(prefs, athlete);
  const keys = Object.keys(PREF_LIMITS) as (keyof RiderModel)[];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Rider model</h1>
          <div className="sub">Drives virtual power, W/kg, zones and training load. Leave a field blank to use Strava&apos;s value or the default.</div>
        </div>
      </div>

      {saved && <div className="callout ok" style={{ marginBottom: 16 }}>Saved.</div>}

      <div className="stack">
        <Panel title="Parameters">
          <form action={savePrefs}>
            <div className="form-grid">
              {keys.map((k) => {
                const lim = PREF_LIMITS[k];
                const src = model.sources[k];
                return (
                  <div className="field" key={k}>
                    <label htmlFor={k}>
                      {lim.label} {lim.unit && <span className="faint">({lim.unit})</span>}
                    </label>
                    <input
                      id={k}
                      name={k}
                      type="number"
                      min={lim.min}
                      max={lim.max}
                      step={lim.step}
                      defaultValue={prefs[k] ?? ""}
                      placeholder={`${model[k] ?? "—"} (${src})`}
                    />
                    <div className="help">{lim.help}</div>
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 18 }}>
              <button type="submit" className="btn">Save</button>
              <button type="submit" formAction={resetPrefs} className="btn btn-ghost">Reset to defaults</button>
            </div>
          </form>
        </Panel>

        <Panel title="Strava connection">
          <p className="muted" style={{ marginTop: 0 }}>
            Signed in as athlete #{session.athleteId}. Scopes granted: <span className="mono">{session.scope}</span>
          </p>
          <form action="/api/auth/logout?revoke=1" method="post">
            <button type="submit" className="btn btn-danger">Disconnect from Strava</button>
          </form>
          <p className="panel-note" style={{ marginTop: 8 }}>
            Revokes Criterium Lab&apos;s access on Strava and clears cached data. Nothing is stored in a database.
          </p>
        </Panel>
      </div>
    </>
  );
}
