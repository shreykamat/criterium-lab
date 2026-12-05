import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { getActivity, getAthlete, getStreams, getZones } from "@/lib/strava";
import { getPrefs, resolveModel } from "@/lib/prefs";
import { analyzeActivity } from "@/lib/analytics/analyze";
import { fmt, fmtDate, fmtDuration, fmtCurveLabel } from "@/lib/format";
import { Kpi, PageIntro, Panel, StravaErrorPanel, ZoneBars } from "@/components/ui";
import { KindSelect } from "@/components/kind-select";
import { getKindOverrides } from "@/lib/kinds";
import { deriveRide, QUALITY_HELP, QUALITY_LABEL } from "@/lib/analytics/derived";
import { physics } from "@/lib/performance-data";
import { GradeBandChart, PowerCurveChart, RideProfileChart, SplitsChart } from "@/components/charts";

export default async function ActivityPage({ params }: PageProps<"/dashboard/activity/[id]">) {
  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();

  const session = (await getSession())!;
  let data;
  try {
    data = await Promise.all([
      getActivity(session, id),
      getStreams(session, id),
      getAthlete(session),
      getZones(session),
    ]);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const [activity, streams, athlete, zones] = data;
  const model = resolveModel(await getPrefs(), athlete);
  const a = analyzeActivity(streams, model, zones);

  const header = (
    <>
      <div className="sub" style={{ marginBottom: 6 }}>
        {fmtDate(activity.start_date_local)}
        {activity.device_name ? ` · ${activity.device_name}` : ""}
      </div>
      <PageIntro
        title={activity.name}
        what="A second-by-second breakdown of this ride: effort and training load, how you rode each gradient, every climb, your pacing, and time in each intensity zone."
        how={[
          "Top tiles summarise the ride. Hover the profile charts to line up altitude, gradient, power and heart rate at any point.",
          "Gradient analysis groups every second by steepness; the climbs table auto-detects sustained climbs and scores how evenly you paced them.",
          "Without a power meter, power is modelled from physics — trust it most on steady solo climbs.",
        ]}
        terms={["modelledPower", "np", "vi", "if", "tss", "hrTss", "wkg", "powerCurve", "gradeBand", "vam", "pacingCv", "decoupling", "zones"]}
      >
        <a className="view-strava" href={`https://www.strava.com/activities/${activity.id}`} target="_blank" rel="noreferrer">
          View on Strava
        </a>
      </PageIntro>
    </>
  );

  const overrides = await getKindOverrides();
  const quality = deriveRide(streams, physics(model), {
    id: activity.id,
    date: activity.start_date,
    local: activity.start_date_local,
    trainer: activity.trainer || activity.sport_type === "VirtualRide",
  }).quality.filter((f) => f !== "short");
  const kindBar = (
    <div className="controls" style={{ marginBottom: 12, alignItems: "center" }}>
      <span className="muted" style={{ fontSize: "0.85rem" }}>
        Ride type{activity.workout_type === 11 ? " (tagged Race in Strava)" : ""}:
      </span>
      <KindSelect id={activity.id} value={overrides[activity.id] ?? "auto"} />
      {quality.map((f) => (
        <span key={f} className="badge warn" title={QUALITY_HELP[f]}>
          {QUALITY_LABEL[f]}
        </span>
      ))}
    </div>
  );

  if (!a) {
    return (
      <>
        {header}
        <div className="callout">This activity has no usable GPS/time streams (indoor or manual entry), so there&apos;s nothing to analyse.</div>
      </>
    );
  }

  const L = a.load;
  const climbRanges = a.climbs.map((c) => ({ startKm: c.startKm, endKm: c.startKm + c.lengthKm }));
  const best = (sec: number) => a.curve.find((p) => p.sec === sec);
  const b5 = best(300);
  const b1 = best(60);

  return (
    <>
      {header}

      {kindBar}
      {quality.length > 0 && (
        <div className="callout" style={{ marginBottom: 16 }}>
          <strong>Data check:</strong> {quality.map((f) => QUALITY_HELP[f]).join(" ")}
        </div>
      )}
      {a.powerSource === "modelled" && (
        <div className="callout" style={{ marginBottom: 16 }}>
          <span className="badge modelled">modelled power</span>&nbsp; No power meter on this ride — power is computed from speed,
          gradient and your rider model ({model.riderMass} kg + {model.equipmentMass} kg, CdA {model.cda}, Crr {model.crr}). It&apos;s most
          reliable on steady climbs, where gravity dominates; flats and descents are sensitive to wind and drafting.{" "}
          <Link href="/dashboard/settings">Tune the model</Link>.
        </div>
      )}

      <div className="kpis">
        <Kpi label="Distance" value={fmt(a.distanceKm, 1)} unit="km" foot={`${fmt(a.gain)} m gain`} />
        <Kpi label="Moving time" value={fmtDuration(a.movingSec)} foot={`${fmt(a.avgSpeedKph, 1)} km/h`} />
        <Kpi label="Avg power" value={fmt(L?.avgPower)} unit="W" foot={`${fmt(a.wkgAvg, 2)} W/kg`} />
        <Kpi label="Normalized" value={fmt(L?.np)} unit="W" foot={`${fmt(a.wkgNp, 2)} W/kg · VI ${fmt(L?.vi, 2)}`} />
        <Kpi label="IF · TSS" value={`${fmt(L?.if, 2)} · ${fmt(L?.tss)}`} foot={`FTP ${model.ftp} W${L?.hrTss ? ` · hrTSS ${fmt(L.hrTss)}` : ""}`} />
        <Kpi label="Heart rate" value={fmt(a.avgHr)} unit="bpm" foot={a.maxHr ? `max ${a.maxHr}` : "no HR data"} />
        <Kpi label="Best 5 min" value={fmt(b5?.watts)} unit="W" foot={b5 ? `${b5.wkg.toFixed(2)} W/kg` : undefined} />
        <Kpi label="Best 1 min" value={fmt(b1?.watts)} unit="W" foot={b1 ? `${b1.wkg.toFixed(2)} W/kg` : undefined} />
      </div>

      <div className="stack">
        <Panel
          title="Ride profile"
          note={
            <>
              <span className={`badge ${a.powerSource}`}>{a.powerSource} power</span> · climbs shaded
            </>
          }
        >
          <RideProfileChart data={a.chart} climbs={climbRanges} showHr={a.hasHr} />
        </Panel>

        <div className="grid grid-2">
          <Panel title="Gradient analysis" note="time & avg power by grade band">
            <GradeBandChart data={a.bands} />
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table>
                <thead>
                  <tr>
                    <th>Grade</th>
                    <th className="num">Time</th>
                    <th className="num">Dist</th>
                    <th className="num">Speed</th>
                    <th className="num">Power</th>
                    <th className="num">HR</th>
                    <th className="num">VAM</th>
                  </tr>
                </thead>
                <tbody>
                  {a.bands.map((b) => (
                    <tr key={b.label}>
                      <td>{b.label}</td>
                      <td className="num">{b.seconds ? fmtDuration(b.seconds) : "—"}</td>
                      <td className="num">{fmt(b.distanceKm, 1)}</td>
                      <td className="num">{fmt(b.avgSpeedKph, 1)}</td>
                      <td className="num">{fmt(b.avgPower)}</td>
                      <td className="num">{fmt(b.avgHr)}</td>
                      <td className="num">{fmt(b.vam)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Power curve" note={a.ftpEstimate20 ? `20-min × 0.95 = ${Math.round(a.ftpEstimate20)} W` : undefined}>
            <PowerCurveChart data={a.curve} ftp={model.ftp} />
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table>
                <thead>
                  <tr>
                    {a.curve.map((p) => (
                      <th key={p.sec} className="num">{fmtCurveLabel(p.sec)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {a.curve.map((p) => (
                      <td key={p.sec} className="num">{Math.round(p.watts)}</td>
                    ))}
                  </tr>
                  <tr>
                    {a.curve.map((p) => (
                      <td key={p.sec} className="num faint">{p.wkg.toFixed(1)}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            {a.ftpEstimate20 && (
              <p className="panel-note" style={{ marginTop: 10 }}>
                The 20-min figure is an FTP signal only if this ride contained a maximal 20-min effort; otherwise it&apos;s a lower bound.
                {a.ftpEstimate20 > model.ftp * 1.03 && " It exceeds your current FTP — consider updating it."}
              </p>
            )}
          </Panel>
        </div>

        <Panel title="Climbs" note="auto-detected: ≥ 500 m, ≥ 25 m gain, ≥ 3% sustained">
          {a.climbs.length === 0 ? (
            <p className="muted">No sustained climbs on this ride.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Start</th>
                    <th className="num">Length</th>
                    <th className="num">Gain</th>
                    <th className="num">Avg / max grade</th>
                    <th className="num">Time</th>
                    <th className="num">VAM</th>
                    <th className="num">Power</th>
                    <th className="num">W/kg</th>
                    <th className="num">HR</th>
                    <th className="num">Pacing CV</th>
                  </tr>
                </thead>
                <tbody>
                  {a.climbs.map((c) => (
                    <tr key={c.startIdx}>
                      <td className="mono">km {c.startKm.toFixed(1)}</td>
                      <td className="num">{c.lengthKm.toFixed(2)} km</td>
                      <td className="num">{Math.round(c.gain)} m</td>
                      <td className="num">
                        {c.avgGrade.toFixed(1)}% / {c.maxGrade.toFixed(0)}%
                      </td>
                      <td className="num">{fmtDuration(c.seconds)}</td>
                      <td className="num">{Math.round(c.vam)}</td>
                      <td className="num">{fmt(c.avgPower)}</td>
                      <td className="num">{fmt(c.wkg, 2)}</td>
                      <td className="num">{fmt(c.avgHr)}</td>
                      <td className="num" style={{ color: c.pacingCv == null ? undefined : c.pacingCv < 0.1 ? "var(--good)" : c.pacingCv < 0.2 ? "var(--warn)" : "var(--bad)" }}>
                        {c.pacingCv == null ? "—" : `${(c.pacingCv * 100).toFixed(0)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="panel-note" style={{ marginTop: 10 }}>
                Pacing CV = variability of 30-s power across the climb. Under 10% is even pacing; above 20% means surging.
              </p>
            </div>
          )}
        </Panel>

        <div className="grid grid-2">
          <Panel title="Pacing" note={`${a.splits.length} splits`}>
            <SplitsChart data={a.splits} showHr={a.hasHr} />
            <div className="kpis" style={{ marginTop: 12, marginBottom: 0 }}>
              <Kpi
                label="Pw:HR decoupling"
                value={fmt(a.pacing.decouplingPct, 1, "%")}
                foot={a.pacing.decouplingPct == null ? "needs HR" : a.pacing.decouplingPct < 5 ? "aerobically durable" : "drift — valid on steady rides only"}
              />
              <Kpi label="2nd-half power" value={a.pacing.halfPowerDeltaPct == null ? "—" : `${a.pacing.halfPowerDeltaPct > 0 ? "+" : ""}${a.pacing.halfPowerDeltaPct.toFixed(1)}%`} foot="vs 1st half" />
              <Kpi label="Split variability" value={a.pacing.splitPowerCv == null ? "—" : `${(a.pacing.splitPowerCv * 100).toFixed(0)}%`} foot="CV of split power" />
            </div>
          </Panel>

          <Panel title="Time in zones">
            <h3 className="muted" style={{ marginBottom: 10 }}>Power · FTP {model.ftp} W</h3>
            <ZoneBars zones={a.powerZones} unit="W" />
            {a.hrZones.length > 0 && (
              <>
                <h3 className="muted" style={{ margin: "18px 0 10px" }}>Heart rate · Strava zones</h3>
                <ZoneBars zones={a.hrZones} unit="bpm" />
              </>
            )}
          </Panel>
        </div>

        {a.breakdown && (
          <Panel title="Where the watts went" note="mean modelled power by resistance">
            <div className="kpis" style={{ marginBottom: 0 }}>
              <Kpi label="Gravity" value={fmt(a.breakdown.gravity)} unit="W" />
              <Kpi label="Aerodynamic" value={fmt(a.breakdown.aero)} unit="W" />
              <Kpi label="Rolling" value={fmt(a.breakdown.rolling)} unit="W" />
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}
