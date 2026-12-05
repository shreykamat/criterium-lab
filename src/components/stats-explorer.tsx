"use client";

import { useMemo, useState } from "react";
import type { RideRecord } from "@/lib/analytics/rides";
import { groupBy, periodLabel, periodRange, summarize, type Period, type Summary } from "@/lib/analytics/stats";
import { fmt } from "@/lib/format";
import { Panel } from "./ui";
import { StatsTrendChart, TotalsChart } from "./charts";

interface MetricDef {
  key: string;
  label: string;
  unit: string;
  digits: number;
  get: (r: RideRecord) => number | null;
  /** Totals make sense (distance, time…) vs only averages (speed, HR…) */
  additive: boolean;
}

export const METRICS: MetricDef[] = [
  { key: "distance", label: "Distance", unit: "km", digits: 1, get: (r) => r.distanceKm, additive: true },
  { key: "time", label: "Moving time", unit: "h", digits: 2, get: (r) => r.movingSec / 3600, additive: true },
  { key: "gain", label: "Elevation gain", unit: "m", digits: 0, get: (r) => r.gain, additive: true },
  { key: "speed", label: "Avg speed", unit: "km/h", digits: 1, get: (r) => r.speedKph, additive: false },
  { key: "hr", label: "Avg heart rate", unit: "bpm", digits: 0, get: (r) => r.hr, additive: false },
  { key: "watts", label: "Avg power", unit: "W", digits: 0, get: (r) => r.watts, additive: false },
  { key: "climb", label: "Climbing rate", unit: "m/km", digits: 1, get: (r) => r.climbRate, additive: false },
  { key: "kj", label: "Energy", unit: "kJ", digits: 0, get: (r) => r.kj, additive: true },
];

type Preset = "30d" | "90d" | "365d" | "ytd" | "lastyear" | "all" | "custom";
const PRESETS: { key: Preset; label: string }[] = [
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "365d", label: "365 days" },
  { key: "ytd", label: "This year" },
  { key: "lastyear", label: "Last year" },
  { key: "all", label: "All" },
  { key: "custom", label: "Custom" },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);

function presetRange(p: Preset, since: string, now: Date): [string, string] {
  const y = now.getUTCFullYear();
  const back = (days: number) => iso(new Date(now.getTime() - days * 86400e3));
  switch (p) {
    case "30d":
      return [back(30), iso(now)];
    case "90d":
      return [back(90), iso(now)];
    case "365d":
      return [back(365), iso(now)];
    case "ytd":
      return [`${y}-01-01`, iso(now)];
    case "lastyear":
      return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    default:
      return [since, iso(now)];
  }
}

export function StatsExplorer({ rides, since }: { rides: RideRecord[]; since: string }) {
  const now = useMemo(() => new Date(), []);
  const [preset, setPreset] = useState<Preset>("365d");
  const [custom, setCustom] = useState<[string, string]>(() => presetRange("365d", since, new Date()));
  const [period, setPeriod] = useState<Period>("month");
  const [metricKey, setMetricKey] = useState("distance");
  const [indoor, setIndoor] = useState(false);

  const metric = METRICS.find((m) => m.key === metricKey)!;
  const [from, to] = preset === "custom" ? custom : presetRange(preset, since, now);

  const selected = useMemo(
    () =>
      rides.filter((r) => {
        const d = r.local.slice(0, 10);
        return d >= from && d <= to && (indoor || !r.trainer);
      }),
    [rides, from, to, indoor],
  );

  const periods = useMemo(() => {
    if (!selected.length) return [];
    const groups = groupBy(selected, (r) => new Date(r.local), period);
    return periodRange(new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`), period).map((k) => {
      const rs = groups.get(k) ?? [];
      const s = summarize(rs.map(metric.get));
      return { key: k, label: periodLabel(k, period), rides: rs.length, s };
    });
  }, [selected, period, metric, from, to]);

  const overall = summarize(selected.map(metric.get));
  const allMetrics = METRICS.map((m) => ({ m, s: summarize(selected.map(m.get)) }));
  const f = (x: number | null) => fmt(x, metric.digits);

  return (
    <>
      <div className="controls">
        <div className="seg" role="group" aria-label="Date range">
          {PRESETS.map((p) => (
            <button key={p.key} className={preset === p.key ? "on" : ""} onClick={() => setPreset(p.key)}>
              {p.label}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <>
            <label className="ctl">
              From
              <input type="date" min={since} max={custom[1]} value={custom[0]} onChange={(e) => setCustom([e.target.value, custom[1]])} />
            </label>
            <label className="ctl">
              To
              <input type="date" min={custom[0]} value={custom[1]} onChange={(e) => setCustom([custom[0], e.target.value])} />
            </label>
          </>
        )}
      </div>
      <div className="controls">
        <label className="ctl">
          Metric
          <select value={metricKey} onChange={(e) => setMetricKey(e.target.value)}>
            {METRICS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label} ({m.unit})
              </option>
            ))}
          </select>
        </label>
        <div className="seg" role="group" aria-label="Group by">
          {(["week", "month", "year"] as Period[]).map((p) => (
            <button key={p} className={period === p ? "on" : ""} onClick={() => setPeriod(p)}>
              By {p}
            </button>
          ))}
        </div>
        <label className="ctl" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <input type="checkbox" checked={indoor} onChange={(e) => setIndoor(e.target.checked)} /> Include indoor rides
        </label>
      </div>

      {selected.length === 0 ? (
        <Panel title="No rides">
          <p className="empty">No rides between {from} and {to}.</p>
        </Panel>
      ) : (
        <div className="stack">
          <div className="kpis" style={{ marginBottom: 0 }}>
            <StatTile label="Rides" value={String(selected.length)} foot={`${from} → ${to}`} />
            {metric.additive && <StatTile label={`Total ${metric.label.toLowerCase()}`} value={f(overall.sum)} unit={metric.unit} />}
            <StatTile label="Mean per ride" value={f(overall.mean)} unit={metric.unit} />
            <StatTile label="Median per ride" value={f(overall.median)} unit={metric.unit} />
            <StatTile label="Std deviation" value={overall.std != null ? `±${f(overall.std)}` : "—"} unit={metric.unit} />
            <StatTile label="Middle 50%" value={`${f(overall.p25)}–${f(overall.p75)}`} unit={metric.unit} />
          </div>

          <Panel title={`${metric.label} per ride, by ${period}`} note="line = mean · dashed = median · band = mean ± 1σ">
            <StatsTrendChart
              unit={metric.unit}
              data={periods.map((p) => ({
                label: p.label,
                mean: round(p.s.mean, metric.digits),
                median: round(p.s.median, metric.digits),
                band: p.s.mean != null && p.s.std != null ? [round(p.s.mean - p.s.std, metric.digits)!, round(p.s.mean + p.s.std, metric.digits)!] : null,
                rides: p.rides,
              }))}
            />
          </Panel>

          {metric.additive && (
            <Panel title={`Total ${metric.label.toLowerCase()} by ${period}`}>
              <TotalsChart unit={metric.unit} data={periods.map((p) => ({ label: p.label, total: round(p.s.sum, metric.digits) ?? 0 }))} />
            </Panel>
          )}

          <Panel title={`By ${period}`}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{period[0].toUpperCase() + period.slice(1)}</th>
                    <th className="num">Rides</th>
                    {metric.additive && <th className="num">Total</th>}
                    <th className="num">Mean</th>
                    <th className="num">Median</th>
                    <th className="num">σ</th>
                    <th className="num">Min</th>
                    <th className="num">Max</th>
                  </tr>
                </thead>
                <tbody>
                  {[...periods].reverse().map((p) => (
                    <tr key={p.key}>
                      <td>{p.label}</td>
                      <td className="num">{p.rides}</td>
                      {metric.additive && <td className="num">{p.rides ? f(p.s.sum) : "—"}</td>}
                      <td className="num">{f(p.s.mean)}</td>
                      <td className="num">{f(p.s.median)}</td>
                      <td className="num">{f(p.s.std)}</td>
                      <td className="num">{f(p.s.min)}</td>
                      <td className="num">{f(p.s.max)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="All metrics for this range" note="per-ride statistics">
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th className="num">Rides</th>
                    <th className="num">Mean</th>
                    <th className="num">Median</th>
                    <th className="num">σ</th>
                    <th className="num">p25–p75</th>
                    <th className="num">Min</th>
                    <th className="num">Max</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {allMetrics.map(({ m, s }) => (
                    <SummaryRow key={m.key} m={m} s={s} />
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}

function round(x: number | null, d: number) {
  return x == null ? null : +x.toFixed(d);
}

function StatTile({ label, value, unit, foot }: { label: string; value: string; unit?: string; foot?: string }) {
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">
        {value}
        {unit && <span className="kpi-unit">{unit}</span>}
      </div>
      {foot && <div className="kpi-foot">{foot}</div>}
    </div>
  );
}

function SummaryRow({ m, s }: { m: MetricDef; s: Summary }) {
  const f = (x: number | null) => fmt(x, m.digits);
  return (
    <tr>
      <td>
        {m.label} <span className="faint">{m.unit}</span>
      </td>
      <td className="num">{s.n}</td>
      <td className="num">{f(s.mean)}</td>
      <td className="num">{f(s.median)}</td>
      <td className="num">{f(s.std)}</td>
      <td className="num">
        {f(s.p25)}–{f(s.p75)}
      </td>
      <td className="num">{f(s.min)}</td>
      <td className="num">{f(s.max)}</td>
      <td className="num">{m.additive ? f(s.sum) : "—"}</td>
    </tr>
  );
}
