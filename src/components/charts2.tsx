"use client";

import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fmtCurveLabel, fmtDuration } from "@/lib/format";

const C = {
  grid: "#1f2b3a",
  axis: "#5b6878",
  power: "#f5a524",
  hr: "#f04f5e",
  elev: "#3ddc97",
  accent: "#22d3ee",
  violet: "#a78bfa",
  muted: "#8b98a8",
};
const SERIES = [C.accent, C.power, C.elev, C.violet, C.hr];
const axisProps = { stroke: C.axis, tick: { fill: C.axis, fontSize: 11 }, tickLine: false } as const;
const tooltipStyle = {
  contentStyle: { background: "#161f2b", border: "1px solid #1f2b3a", borderRadius: 8, fontSize: 12 },
  labelStyle: { color: "#8b98a8" },
};
const legendStyle = { wrapperStyle: { fontSize: 12, color: C.muted } };

/** Several best-power curves overlaid (e.g. 2025 vs 2026 vs last 90 days). */
export function CurveCompareChart({ secs, series, unit = "W" }: { secs: number[]; series: { name: string; values: Partial<Record<number, number>> }[]; unit?: string }) {
  const data = secs.map((s) => {
    const row: Record<string, number | string | null> = { label: fmtCurveLabel(s) };
    for (const se of series) row[se.name] = se.values[s] != null ? Math.round(se.values[s]! * 100) / 100 : null;
    return row;
  });
  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={data} margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} unit={` ${unit}`} width={70} domain={["auto", "auto"]} />
        <Tooltip {...tooltipStyle} />
        <Legend {...legendStyle} />
        {series.map((s, i) => (
          <Line key={s.name} dataKey={s.name} stroke={SERIES[i % SERIES.length]} strokeWidth={2} dot={{ r: 2.5 }} connectNulls isAnimationActive={false} />
        ))}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Monthly: per-ride mean/median with ±1σ band, and the month's best. */
export function MonthlyTrendChart({
  data,
  unit,
}: {
  data: { label: string; mean: number | null; median: number | null; best: number | null; band: [number, number] | null; n: number }[];
  unit: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={270}>
      <ComposedChart data={data} margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={10} />
        <YAxis {...axisProps} unit={` ${unit}`} width={70} domain={["auto", "auto"]} />
        <Tooltip {...tooltipStyle} formatter={(v, name) => (Array.isArray(v) ? [`${v[0]} – ${v[1]}`, name] : [v, name])} />
        <Legend {...legendStyle} />
        <Area dataKey="band" name="Mean ± 1σ" stroke="none" fill={C.accent} fillOpacity={0.12} connectNulls isAnimationActive={false} />
        <Line dataKey="mean" name="Mean" stroke={C.accent} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
        <Line dataKey="median" name="Median" stroke={C.muted} strokeDasharray="5 4" strokeWidth={1.5} dot={false} connectNulls isAnimationActive={false} />
        <Line dataKey="best" name="Best" stroke={C.power} strokeWidth={2} dot={{ r: 2.5 }} connectNulls isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Values over time (numeric date axis): dots per ride + optional rolling line. */
export function TimeScatterChart({
  points,
  line,
  unit,
  name,
  lineName,
  refY,
}: {
  points: { t: number; y: number; label: string }[];
  line?: { t: number; y: number }[];
  unit: string;
  name: string;
  lineName?: string;
  refY?: { y: number; label: string };
}) {
  const fmt = (t: number) => new Date(t).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
  return (
    <ResponsiveContainer width="100%" height={270}>
      <ComposedChart margin={{ top: 10, right: 12, left: -6, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} />
        <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={fmt} {...axisProps} allowDuplicatedCategory={false} />
        <YAxis dataKey="y" type="number" {...axisProps} unit={unit.length <= 5 ? ` ${unit}` : ""} width={70} domain={["auto", "auto"]} />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(t) => new Date(Number(t)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
          formatter={(v) => (typeof v === "number" ? v.toFixed(1) : v)}
        />
        <Legend {...legendStyle} />
        {refY && <ReferenceLine y={refY.y} stroke={C.elev} strokeDasharray="4 4" label={{ value: refY.label, fill: C.elev, fontSize: 11, position: "insideTopLeft" }} />}
        <Scatter data={points} dataKey="y" name={name} fill={C.power} fillOpacity={0.65} isAnimationActive={false} />
        {line && <Line data={line} dataKey="y" name={lineName} stroke={C.accent} strokeWidth={2} dot={false} isAnimationActive={false} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function FitnessChart({ data }: { data: { date: string; tss: number; ctl: number; atl: number; tsb: number }[] }) {
  const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <div className="stack" style={{ gap: 4 }}>
      <ResponsiveContainer width="100%" height={260}>
        <ComposedChart data={data} syncId="pmc" margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" hide />
          <YAxis yAxisId="load" {...axisProps} width={50} />
          <YAxis yAxisId="tss" orientation="right" {...axisProps} width={40} />
          <Tooltip {...tooltipStyle} labelFormatter={(d) => fmt(String(d))} />
          <Legend {...legendStyle} />
          <Bar yAxisId="tss" dataKey="tss" name="Daily TSS" fill={C.muted} fillOpacity={0.35} isAnimationActive={false} />
          <Line yAxisId="load" dataKey="ctl" name="Fitness (CTL)" stroke={C.accent} strokeWidth={2.2} dot={false} isAnimationActive={false} />
          <Line yAxisId="load" dataKey="atl" name="Fatigue (ATL)" stroke={C.hr} strokeWidth={1.4} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
      <ResponsiveContainer width="100%" height={150}>
        <ComposedChart data={data} syncId="pmc" margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="date" tickFormatter={fmt} {...axisProps} interval="preserveStartEnd" minTickGap={30} />
          <YAxis {...axisProps} width={50} />
          <Tooltip {...tooltipStyle} labelFormatter={(d) => fmt(String(d))} />
          <ReferenceLine y={0} stroke={C.axis} />
          <ReferenceLine y={5} stroke={C.elev} strokeDasharray="3 3" />
          <ReferenceLine y={-30} stroke={C.hr} strokeDasharray="3 3" />
          <Area dataKey="tsb" name="Form (TSB)" stroke={C.elev} fill={C.elev} fillOpacity={0.18} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Best efforts (dots) with the fitted CP model curve. */
export function CpChart({ points, model }: { points: { sec: number; watts: number }[]; model: { sec: number; watts: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart margin={{ top: 10, right: 12, left: -6, bottom: 10 }}>
        <CartesianGrid stroke={C.grid} />
        <XAxis dataKey="sec" type="number" scale="log" domain={[60, 2400]} ticks={[60, 120, 180, 300, 600, 1200, 2400]} tickFormatter={(s) => fmtCurveLabel(Number(s))} {...axisProps} allowDuplicatedCategory={false} />
        <YAxis dataKey="watts" type="number" {...axisProps} unit=" W" width={62} domain={["auto", "auto"]} />
        <Tooltip {...tooltipStyle} labelFormatter={(s) => fmtDuration(Number(s))} formatter={(v) => (typeof v === "number" ? `${Math.round(v)} W` : v)} />
        <Legend {...legendStyle} />
        <Line data={model} dataKey="watts" name="CP model" stroke={C.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Scatter data={points} dataKey="watts" name="Your best efforts" fill={C.power} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

/** Generic bars over time/categories with an optional second series line. */
export function BarsLineChart({
  data,
  bar,
  line,
  barUnit,
  lineUnit,
}: {
  data: Record<string, number | string | null>[];
  bar: { key: string; name: string };
  line?: { key: string; name: string };
  barUnit: string;
  lineUnit?: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <ComposedChart data={data} margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={10} />
        <YAxis yAxisId="a" {...axisProps} unit={barUnit ? ` ${barUnit}` : ""} width={62} />
        {line && <YAxis yAxisId="b" orientation="right" {...axisProps} unit={lineUnit ? ` ${lineUnit}` : ""} width={50} domain={["auto", "auto"]} />}
        <Tooltip {...tooltipStyle} />
        <Legend {...legendStyle} />
        <Bar yAxisId="a" dataKey={bar.key} name={bar.name} fill={C.power} fillOpacity={0.8} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        {line && <Line yAxisId="b" dataKey={line.key} name={line.name} stroke={C.accent} strokeWidth={2} dot={{ r: 2.5 }} connectNulls isAnimationActive={false} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
