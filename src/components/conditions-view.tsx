"use client";

import { useMemo, useState } from "react";
import type { RideRecord } from "@/lib/analytics/rides";
import { tempBins, tempEffect, tempOf, tempRides, type TempBasis } from "@/lib/analytics/conditions";
import { slope, summarize } from "@/lib/analytics/stats";
import { fmt } from "@/lib/format";
import { Panel } from "./ui";
import { TempBinsChart, TempScatterChart } from "./charts";

function effectText(e: { slope: number; se: number; n: number } | null, unit: string, per = 5) {
  if (!e) return { value: "—", foot: "not enough rides" };
  const v = e.slope * per;
  const ci = 1.96 * e.se * per;
  const significant = Math.abs(e.slope) > 1.96 * e.se;
  return {
    value: `${v > 0 ? "+" : ""}${v.toFixed(1)}`,
    foot: `per +${per} °C · 95% CI ±${ci.toFixed(1)} ${unit} · ${significant ? "clear effect" : "not distinguishable from zero"}`,
  };
}

export function ConditionsView({ rides }: { rides: RideRecord[] }) {
  const [basis, setBasis] = useState<TempBasis>("feels");
  const rs = useMemo(() => tempRides(rides, basis), [rides, basis]);
  const bins = useMemo(() => tempBins(rides, basis).filter((b) => b.n > 0), [rides, basis]);
  const eff = useMemo(() => tempEffect(rides, basis), [rides, basis]);
  const outdoor = rides.filter((r) => !r.trainer).length;
  const device = rs.filter((r) => r.tempSource === "device").length;

  if (rs.length < 5) {
    return (
      <Panel title="Not enough temperature data">
        <p className="empty">
          Only {rs.length} outdoor rides have a temperature. Rides need GPS (for the weather lookup) or a device with a temperature sensor.
        </p>
      </Panel>
    );
  }

  const hrE = effectText(eff.hrPerDeg, "bpm");
  const spE = effectText(eff.speedPerDeg, "km/h");
  const temps = summarize(rs.map((r) => tempOf(r, basis)));
  const hum = summarize(rs.map((r) => r.humidity));
  const withHr = rs.filter((r) => r.hr != null);
  const speedFit = slope(rs.map((r) => tempOf(r, basis)!), rs.map((r) => r.speedKph));
  const effFit = slope(withHr.map((r) => tempOf(r, basis)!), withHr.map((r) => (r.speedKph / r.hr!) * 100));

  return (
    <div className="stack">
      <div className="controls" style={{ marginBottom: 0 }}>
        <div className="seg" role="group" aria-label="Temperature basis">
          <button className={basis === "feels" ? "on" : ""} onClick={() => setBasis("feels")}>
            Feels-like temperature
          </button>
          <button className={basis === "air" ? "on" : ""} onClick={() => setBasis("air")}>
            Air temperature
          </button>
        </div>
        <span className="muted" style={{ fontSize: "0.85rem" }}>
          {rs.length} of {outdoor} outdoor rides have weather · {device} from your device, {rs.length - device} from Open-Meteo
        </span>
      </div>

      <div className="kpis" style={{ marginBottom: 0 }}>
        <div className="kpi">
          <div className="kpi-label">Heart rate in the heat</div>
          <div className="kpi-value">
            {hrE.value}
            <span className="kpi-unit">bpm</span>
          </div>
          <div className="kpi-foot">{hrE.foot} · same speed & terrain</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Speed in the heat</div>
          <div className="kpi-value">
            {spE.value}
            <span className="kpi-unit">km/h</span>
          </div>
          <div className="kpi-foot">{spE.foot} · same HR & terrain</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Temperature range</div>
          <div className="kpi-value">
            {fmt(temps.min, 0)}–{fmt(temps.max, 0)}
            <span className="kpi-unit">°C</span>
          </div>
          <div className="kpi-foot">median {fmt(temps.median, 1)} °C</div>
        </div>
        <div className="kpi">
          <div className="kpi-label">Humidity</div>
          <div className="kpi-value">
            {fmt(hum.median, 0)}
            <span className="kpi-unit">%</span>
          </div>
          <div className="kpi-foot">median over rides{hum.n ? ` (n=${hum.n})` : ""}</div>
        </div>
      </div>

      <div className="grid grid-2">
        <Panel title="Average heart rate by temperature" note="bar = mean · whisker = ±1σ">
          <TempBinsChart
            name="Avg HR"
            unit="bpm"
            data={bins.map((b) => ({ label: b.label, mean: b.hr.mean != null ? +b.hr.mean.toFixed(1) : null, err: b.hr.std ?? 0, n: b.hr.n }))}
          />
        </Panel>
        <Panel title="Average speed by temperature" note="bar = mean · whisker = ±1σ">
          <TempBinsChart
            name="Avg speed"
            unit="km/h"
            color="#22d3ee"
            data={bins.map((b) => ({ label: b.label, mean: b.speed.mean != null ? +b.speed.mean.toFixed(1) : null, err: b.speed.std ?? 0, n: b.speed.n }))}
          />
        </Panel>
        <Panel title="Efficiency by temperature" note="km/h per 100 bpm · higher = more speed per heartbeat">
          <TempBinsChart
            name="Efficiency"
            unit=""
            color="#3ddc97"
            data={bins.map((b) => ({ label: b.label, mean: b.eff.mean != null ? +b.eff.mean.toFixed(2) : null, err: b.eff.std ?? 0, n: b.eff.n }))}
          />
          {effFit && (
            <p className="panel-note">
              Trend: {effFit.slope > 0 ? "+" : ""}
              {(effFit.slope * 5).toFixed(2)} per +5 °C (raw, not adjusted for terrain).
            </p>
          )}
        </Panel>
        <Panel title="Every ride: speed vs temperature" note="line = straight-line trend (raw)">
          <TempScatterChart
            data={rs.map((r) => ({ t: +tempOf(r, basis)!.toFixed(1), y: +r.speedKph.toFixed(1), name: r.name }))}
            yLabel="Avg speed"
            yUnit="km/h"
            fit={speedFit ? { a: speedFit.intercept, b: speedFit.slope } : undefined}
          />
        </Panel>
      </div>

      <Panel title="By temperature band">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Temperature</th>
                <th className="num">Rides</th>
                <th className="num">HR mean ± σ</th>
                <th className="num">HR median</th>
                <th className="num">Speed mean ± σ</th>
                <th className="num">Speed median</th>
                <th className="num">Efficiency</th>
              </tr>
            </thead>
            <tbody>
              {bins.map((b) => (
                <tr key={b.label}>
                  <td>{b.label}C</td>
                  <td className="num">{b.n}</td>
                  <td className="num">
                    {fmt(b.hr.mean)} ± {fmt(b.hr.std)}
                  </td>
                  <td className="num">{fmt(b.hr.median)}</td>
                  <td className="num">
                    {fmt(b.speed.mean, 1)} ± {fmt(b.speed.std, 1)}
                  </td>
                  <td className="num">{fmt(b.speed.median, 1)}</td>
                  <td className="num">{fmt(b.eff.mean, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="panel-note" style={{ marginTop: 10 }}>
          Bands with few rides are noisy. The adjusted heat effect at the top accounts for speed and terrain; the band averages do not.
        </p>
      </Panel>
    </div>
  );
}
