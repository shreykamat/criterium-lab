"use client";

import { useMemo, useState } from "react";
import type { RideRecord } from "@/lib/analytics/rides";
import { buildSpeedModel, effects, predictSpeed, predictTime, type ModelKind, type SpeedModel } from "@/lib/analytics/predict";
import { summarize } from "@/lib/analytics/stats";
import { fmt, fmtDuration } from "@/lib/format";
import { Panel } from "./ui";
import { PredictionBandChart, PredVsActualChart } from "./charts";

export function Predictor({ rides, riderMass }: { rides: RideRecord[]; riderMass: number }) {
  const now = useMemo(() => new Date(), []);
  const models = useMemo(
    () => ({
      hr: buildSpeedModel(rides, "hr", riderMass, now),
      power: buildSpeedModel(rides, "power", riderMass, now),
    }),
    [rides, riderMass, now],
  );
  const [kind, setKind] = useState<ModelKind>(models.hr ? "hr" : "power");
  const m = models[kind];

  const medianHr = summarize(rides.map((r) => r.hr)).median;
  const medianW = summarize(rides.map((r) => r.watts)).median;
  const [distance, setDistance] = useState(40);
  const [gain, setGain] = useState(400);
  const [hr, setHr] = useState(Math.round(medianHr ?? 150));
  const [watts, setWatts] = useState(Math.round(medianW ?? 150));
  const [race, setRace] = useState(false);

  if (!models.hr && !models.power) {
    return (
      <Panel title="Not enough data yet">
        <p className="empty">
          The predictor needs at least 8 outdoor rides (≥ 10 km, ≥ 20 min) with heart rate or power since the start of last year.
        </p>
      </Panel>
    );
  }

  return (
    <div className="stack">
      <div className="controls">
        <div className="seg" role="group" aria-label="Model">
          <button className={kind === "hr" ? "on" : ""} disabled={!models.hr} onClick={() => setKind("hr")}>
            Heart-rate model
          </button>
          <button className={kind === "power" ? "on" : ""} disabled={!models.power} onClick={() => setKind("power")}>
            Power model
          </button>
        </div>
      </div>
      {m ? (
        <ModelView
          m={m}
          kind={kind}
          rides={rides}
          riderMass={riderMass}
          inputs={{ distance, gain, hr, watts, race }}
          set={{ setDistance, setGain, setHr, setWatts, setRace }}
        />
      ) : (
        <Panel title="Model unavailable">
          <p className="empty">Not enough rides with {kind === "hr" ? "heart rate" : "power"} data for this model.</p>
        </Panel>
      )}
    </div>
  );
}

function ModelView({
  m,
  kind,
  rides,
  riderMass,
  inputs,
  set,
}: {
  m: SpeedModel;
  kind: ModelKind;
  rides: RideRecord[];
  riderMass: number;
  inputs: { distance: number; gain: number; hr: number; watts: number; race: boolean };
  set: {
    setDistance: (n: number) => void;
    setGain: (n: number) => void;
    setHr: (n: number) => void;
    setWatts: (n: number) => void;
    setRace: (b: boolean) => void;
  };
}) {
  const x = kind === "hr" ? inputs.hr : inputs.watts / riderMass;
  const climb = inputs.distance > 0 ? inputs.gain / inputs.distance : 0;
  const p = predictTime(m, inputs.distance, inputs.gain, x, inputs.race);
  const eff = effects(m);
  const outside = x < m.xRange[0] || x > m.xRange[1] || climb < m.climbRange[0] || climb > m.climbRange[1];

  const curve = useMemo(() => {
    const [lo, hi] = m.xRange;
    return Array.from({ length: 40 }, (_, i) => {
      const xv = lo + ((hi - lo) * i) / 39;
      const s = predictSpeed(m, xv, climb, inputs.race);
      return {
        x: kind === "hr" ? Math.round(xv) : +xv.toFixed(2),
        mean: +s.mean.toFixed(2),
        band1: [+(s.mean - s.sd).toFixed(2), +(s.mean + s.sd).toFixed(2)] as [number, number],
        band2: [+(s.mean - 2 * s.sd).toFixed(2), +(s.mean + 2 * s.sd).toFixed(2)] as [number, number],
      };
    });
  }, [m, climb, inputs.race, kind]);

  const used = rides.filter((r) => (kind === "hr" ? r.hr != null : r.watts != null) && !r.trainer && r.distanceKm >= 10);
  const nearby = used
    .filter((r) => Math.abs(r.climbRate - climb) <= 5 && (!m.includesRace || r.race === inputs.race))
    .map((r) => ({ x: kind === "hr" ? r.hr! : +(r.watts! / riderMass).toFixed(2), speed: +r.speedKph.toFixed(1), name: r.name }));
  const pva = used.map((r) => ({
    predicted: +predictSpeed(m, kind === "hr" ? r.hr! : r.watts! / riderMass, r.climbRate, r.race).mean.toFixed(1),
    actual: +r.speedKph.toFixed(1),
    name: r.name,
  }));

  return (
    <>
      <div className="grid grid-2">
        <Panel title="Your planned ride">
          <div className="form-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
            <label className="ctl">
              Distance (km)
              <input type="number" min={1} max={400} value={inputs.distance} onChange={(e) => set.setDistance(+e.target.value)} />
            </label>
            <label className="ctl">
              Elevation gain (m)
              <input type="number" min={0} max={8000} step={10} value={inputs.gain} onChange={(e) => set.setGain(+e.target.value)} />
            </label>
            {kind === "hr" ? (
              <label className="ctl">
                Target avg HR (bpm)
                <input type="number" min={90} max={200} value={inputs.hr} onChange={(e) => set.setHr(+e.target.value)} />
              </label>
            ) : (
              <label className="ctl">
                Target avg power (W)
                <input type="number" min={50} max={500} value={inputs.watts} onChange={(e) => set.setWatts(+e.target.value)} />
              </label>
            )}
            {m.includesRace && (
              <label className="ctl" style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "end" }}>
                <input type="checkbox" checked={inputs.race} onChange={(e) => set.setRace(e.target.checked)} /> Race / group
              </label>
            )}
          </div>
          <p className="panel-note" style={{ marginTop: 12 }}>
            Climbing rate: {climb.toFixed(1)} m/km{kind === "power" ? ` · ${(inputs.watts / riderMass).toFixed(2)} W/kg` : ""}
          </p>
        </Panel>

        <Panel title="Prediction">
          {p ? (
            <>
              <div className="big-number">{fmtDuration(p.time)}</div>
              <div className="range-text">
                68%: {fmtDuration(p.time1[0])} – {fmtDuration(p.time1[1])} · 95%: {fmtDuration(p.time2[0])} –{" "}
                {Number.isFinite(p.time2[1]) ? fmtDuration(p.time2[1]) : "—"}
              </div>
              <div className="kpis" style={{ marginTop: 14, marginBottom: 0 }}>
                <div className="kpi">
                  <div className="kpi-label">Avg speed</div>
                  <div className="kpi-value">
                    {p.speed.mean.toFixed(1)}
                    <span className="kpi-unit">km/h</span>
                  </div>
                  <div className="kpi-foot">± {p.speed.sd.toFixed(1)} km/h (1σ)</div>
                </div>
              </div>
              {outside && (
                <div className="callout" style={{ marginTop: 12 }}>
                  These inputs are outside the range of your past rides, so the prediction is an extrapolation — treat it loosely.
                </div>
              )}
            </>
          ) : (
            <p className="muted">Inputs give an implausible speed — check them.</p>
          )}
        </Panel>
      </div>

      <Panel
        title={`Speed vs ${kind === "hr" ? "heart rate" : "W/kg"} at ${climb.toFixed(1)} m/km climbing`}
        note={`line = prediction · bands = ±1σ / ±2σ · dots = your ${m.includesRace ? (inputs.race ? "race/group " : "solo ") : ""}rides with similar climbing (±5 m/km)`}
      >
        <PredictionBandChart
          curve={curve}
          rides={nearby}
          xLabel={kind === "hr" ? "Avg heart rate" : "Avg power"}
          xUnit={kind === "hr" ? "bpm" : "W/kg"}
          marker={p ? { x: kind === "hr" ? inputs.hr : +(inputs.watts / riderMass).toFixed(2), y: +p.speed.mean.toFixed(1) } : undefined}
        />
      </Panel>

      <div className="grid grid-2">
        <Panel title="How good is the model?">
          <div className="kpis" style={{ marginBottom: 12 }}>
            <div className="kpi">
              <div className="kpi-label">Rides used</div>
              <div className="kpi-value">{m.n}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">R²</div>
              <div className="kpi-value">{m.fit.r2.toFixed(2)}</div>
              <div className="kpi-foot">{m.fit.r2 > 0.6 ? "good" : m.fit.r2 > 0.35 ? "moderate" : "weak"}</div>
            </div>
            <div className="kpi">
              <div className="kpi-label">Typical error</div>
              <div className="kpi-value">
                ±{m.fit.rmse.toFixed(1)}
                <span className="kpi-unit">km/h</span>
              </div>
            </div>
          </div>
          <ul className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: "0.88rem" }}>
            <li>
              {kind === "hr"
                ? `Each +10 bpm average HR → ${fmt(eff.perUnit * 10, 1)} km/h faster.`
                : `Each +0.5 W/kg → ${fmt(eff.perUnit * 0.5, 1)} km/h faster.`}
            </li>
            <li>Each +10 m/km of climbing → {fmt(eff.perClimb10, 1)} km/h.</li>
            {eff.race != null && <li>Race/group rides: {fmt(eff.race, 1)} km/h vs solo at the same effort (drafting).</li>}
          </ul>
          {kind === "power" && m.estimatedPowerShare > 0.5 && (
            <div className="callout" style={{ marginTop: 12 }}>
              {Math.round(m.estimatedPowerShare * 100)}% of these rides use Strava&apos;s estimated power, which Strava itself calculates
              from speed — so this model partly predicts speed from speed. The heart-rate model is the more independent one.
            </div>
          )}
        </Panel>
        <Panel title="Predicted vs actual" note="dots on the dashed line = perfect prediction">
          <PredVsActualChart data={pva} />
        </Panel>
      </div>
    </>
  );
}
