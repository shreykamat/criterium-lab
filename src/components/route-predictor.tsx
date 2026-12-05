"use client";

import { useMemo, useState } from "react";
import type { RiderModel } from "@/lib/analytics/types";
import type { RideRecord } from "@/lib/analytics/rides";
import { DEFAULT_PLAN, sensitivity, simulateRoute, type PacingPlan } from "@/lib/analytics/route";
import { buildSpeedModel, predictTime } from "@/lib/analytics/predict";
import { summarize } from "@/lib/analytics/stats";
import { fmt, fmtDuration } from "@/lib/format";
import { Panel } from "./ui";
import { RouteProfileChart } from "./charts";

const PRESETS = [
  { label: "Endurance", pct: 0.65 },
  { label: "Tempo", pct: 0.8 },
  { label: "Sweet spot", pct: 0.9 },
  { label: "Threshold", pct: 1.0 },
];

export function RoutePredictor({
  distance,
  altitude,
  model,
  rides,
  stravaEstimate,
}: {
  distance: number[];
  altitude: number[];
  model: RiderModel;
  rides: RideRecord[];
  stravaEstimate: number | null;
}) {
  const now = useMemo(() => new Date(), []);
  const recentWatts = summarize(
    rides.filter((r) => !r.trainer && now.getTime() - new Date(r.date).getTime() < 90 * 86400e3).map((r) => r.watts),
  ).median;
  const [power, setPower] = useState(Math.round(model.ftp * 0.7));
  const [climbBoost, setClimbBoost] = useState(DEFAULT_PLAN.climbBoost);
  const [maxDescentKph, setMaxDescent] = useState(DEFAULT_PLAN.maxDescentKph);
  const [hr, setHr] = useState(Math.round(summarize(rides.map((r) => r.hr)).median ?? 150));

  const plan: PacingPlan = { power, climbBoost, maxDescentKph, coastBelowPct: DEFAULT_PLAN.coastBelowPct };
  const sim = useMemo(() => simulateRoute(distance, altitude, model, plan), [distance, altitude, model, power, climbBoost, maxDescentKph]); // eslint-disable-line react-hooks/exhaustive-deps
  const range = useMemo(() => sensitivity(distance, altitude, model, plan), [distance, altitude, model, power, climbBoost, maxDescentKph]); // eslint-disable-line react-hooks/exhaustive-deps

  const powerModel = useMemo(() => buildSpeedModel(rides, "power", model.riderMass, now), [rides, model.riderMass, now]);
  const hrModel = useMemo(() => buildSpeedModel(rides, "hr", model.riderMass, now), [rides, model.riderMass, now]);

  if (!sim) return <div className="callout">Couldn&apos;t simulate this route.</div>;

  const histPower = powerModel ? predictTime(powerModel, sim.distanceKm, sim.gain, sim.avgPower / model.riderMass) : null;
  const histHr = hrModel ? predictTime(hrModel, sim.distanceKm, sim.gain, hr) : null;

  const step = Math.max(1, Math.floor(sim.segments.length / 600));
  const chart = sim.segments
    .filter((_, i) => i % step === 0)
    .map((s) => ({ km: +s.km.toFixed(2), alt: Math.round(s.alt), speed: +s.speedKph.toFixed(1), grade: +s.grade.toFixed(1) }));

  const cpEvery = sim.distanceKm > 60 ? 10 : 5;
  const checkpoints: { km: number; t: number; seg: number }[] = [];
  let nextCp = cpEvery;
  let lastT = 0;
  for (const s of sim.segments) {
    if (s.km >= nextCp || s === sim.segments[sim.segments.length - 1]) {
      checkpoints.push({ km: s.km, t: s.t, seg: s.t - lastT });
      lastT = s.t;
      nextCp += cpEvery;
    }
  }

  return (
    <div className="stack">
      <Panel title="Pacing plan">
        <div className="controls" style={{ marginBottom: 8 }}>
          <label className="ctl" style={{ minWidth: 260, flex: 1 }}>
            <span>
              Target power: <strong className="mono" style={{ color: "var(--text)" }}>{power} W</strong> ·{" "}
              {(power / model.riderMass).toFixed(2)} W/kg · {Math.round((power / model.ftp) * 100)}% FTP
            </span>
            <input type="range" min={60} max={Math.round(model.ftp * 1.3)} value={power} onChange={(e) => setPower(+e.target.value)} />
          </label>
        </div>
        <div className="controls" style={{ marginBottom: 0 }}>
          <div className="seg" role="group" aria-label="Power presets">
            {PRESETS.map((p) => (
              <button key={p.label} className={power === Math.round(model.ftp * p.pct) ? "on" : ""} onClick={() => setPower(Math.round(model.ftp * p.pct))}>
                {p.label} {Math.round(p.pct * 100)}%
              </button>
            ))}
            {recentWatts && (
              <button className={power === Math.round(recentWatts) ? "on" : ""} onClick={() => setPower(Math.round(recentWatts))}>
                Your typical ({Math.round(recentWatts)} W)
              </button>
            )}
          </div>
          <label className="ctl">
            Extra on climbs ≥3%
            <select value={climbBoost} onChange={(e) => setClimbBoost(+e.target.value)}>
              {[0, 0.05, 0.1, 0.15, 0.2].map((b) => (
                <option key={b} value={b}>
                  +{Math.round(b * 100)}%
                </option>
              ))}
            </select>
          </label>
          <label className="ctl">
            Max descent speed
            <select value={maxDescentKph} onChange={(e) => setMaxDescent(+e.target.value)}>
              {[35, 40, 45, 50, 55, 60, 70].map((v) => (
                <option key={v} value={v}>
                  {v} km/h
                </option>
              ))}
            </select>
          </label>
        </div>
      </Panel>

      <div className="grid grid-3">
        <Panel title="Physics estimate">
          <div className="big-number">{fmtDuration(sim.seconds)}</div>
          {range && (
            <div className="range-text">
              setup range {fmtDuration(range[0])} – {fmtDuration(range[1])}
            </div>
          )}
          <p className="panel-note" style={{ marginTop: 8 }}>
            {fmt(sim.avgSpeedKph, 1)} km/h · avg {fmt(sim.avgPower)} W · {fmt(sim.kj)} kJ · {fmt(sim.distanceKm, 1)} km, {fmt(sim.gain)} m
          </p>
        </Panel>
        <Panel title="History check · power">
          {histPower ? (
            <>
              <div className="big-number">{fmtDuration(histPower.time)}</div>
              <div className="range-text">
                68%: {fmtDuration(histPower.time1[0])} – {fmtDuration(histPower.time1[1])}
              </div>
              <p className="panel-note" style={{ marginTop: 8 }}>
                Your past rides at {(sim.avgPower / model.riderMass).toFixed(2)} W/kg on {(sim.gain / sim.distanceKm).toFixed(1)} m/km terrain.
              </p>
            </>
          ) : (
            <p className="muted">Not enough rides with power data.</p>
          )}
        </Panel>
        <Panel title="History check · heart rate">
          {histHr ? (
            <>
              <div className="big-number">{fmtDuration(histHr.time)}</div>
              <div className="range-text">
                68%: {fmtDuration(histHr.time1[0])} – {fmtDuration(histHr.time1[1])}
              </div>
              <label className="ctl" style={{ marginTop: 8, flexDirection: "row", alignItems: "center", gap: 8 }}>
                at avg HR
                <input type="number" min={100} max={200} value={hr} onChange={(e) => setHr(+e.target.value)} style={{ width: 80 }} /> bpm
              </label>
            </>
          ) : (
            <p className="muted">Not enough rides with heart-rate data.</p>
          )}
        </Panel>
      </div>
      {stravaEstimate && (
        <p className="panel-note" style={{ marginTop: -6 }}>
          For reference, Strava&apos;s own estimate for this route is {fmtDuration(stravaEstimate)} (based on your recent average speeds, not effort).
        </p>
      )}

      <Panel title="Route profile & predicted speed" note="climbs shaded">
        <RouteProfileChart data={chart} climbs={sim.climbs.map((c) => ({ startKm: c.startKm, endKm: c.startKm + c.lengthKm }))} />
      </Panel>

      <div className="grid grid-2">
        <Panel title="Climbs" note="≥ 500 m, ≥ 25 m gain">
          {sim.climbs.length === 0 ? (
            <p className="muted">No sustained climbs on this route.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Start</th>
                    <th className="num">Length</th>
                    <th className="num">Gain</th>
                    <th className="num">Grade</th>
                    <th className="num">Time</th>
                    <th className="num">VAM</th>
                    <th className="num">W/kg</th>
                  </tr>
                </thead>
                <tbody>
                  {sim.climbs.map((c, i) => (
                    <tr key={i}>
                      <td className="mono">km {c.startKm.toFixed(1)}</td>
                      <td className="num">{c.lengthKm.toFixed(2)} km</td>
                      <td className="num">{Math.round(c.gain)} m</td>
                      <td className="num">
                        {c.avgGrade.toFixed(1)}% <span className="faint">/ {c.maxGrade.toFixed(0)}%</span>
                      </td>
                      <td className="num">{fmtDuration(c.seconds)}</td>
                      <td className="num">{Math.round(c.vam)}</td>
                      <td className="num">{c.wkg.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel title="Checkpoints" note={`every ${cpEvery} km`}>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>At</th>
                  <th className="num">Elapsed</th>
                  <th className="num">Split</th>
                  <th className="num">Split speed</th>
                </tr>
              </thead>
              <tbody>
                {checkpoints.map((c, i) => {
                  const prevKm = i ? checkpoints[i - 1].km : 0;
                  return (
                    <tr key={i}>
                      <td className="mono">km {c.km.toFixed(0)}</td>
                      <td className="num">{fmtDuration(c.t)}</td>
                      <td className="num">{fmtDuration(c.seg)}</td>
                      <td className="num">{c.seg > 0 ? (((c.km - prevKm) / c.seg) * 3600).toFixed(1) : "—"} km/h</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
