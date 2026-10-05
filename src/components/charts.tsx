"use client";

import {
  Area,
  Bar,

  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceArea,
  ReferenceLine,
  Cell,
} from "recharts";
import type { ChartPoint } from "@/lib/analytics/analyze";
import type { CurvePoint } from "@/lib/analytics/metrics";
import type { GradeBandStat } from "@/lib/analytics/terrain";
import type { Split } from "@/lib/analytics/pacing";
import { fmtCurveLabel, fmtDuration } from "@/lib/format";

const C = {
  grid: "#1f2b3a",
  axis: "#5b6878",
  power: "#f5a524",
  hr: "#f04f5e",
  elev: "#3ddc97",
  accent: "#22d3ee",
  violet: "#a78bfa",
};
const axisProps = { stroke: C.axis, tick: { fill: C.axis, fontSize: 11 }, tickLine: false } as const;
const tooltipStyle = {
  contentStyle: { background: "#161f2b", border: "1px solid #1f2b3a", borderRadius: 8, fontSize: 12 },
  labelStyle: { color: "#8b98a8" },
};

export function WeeklyVolumeChart({ data }: { data: { week: string; km: number; gain: number; hours: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={data} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="week" {...axisProps} />
        <YAxis yAxisId="km" {...axisProps} />
        <YAxis yAxisId="gain" orientation="right" {...axisProps} />
        <Tooltip {...tooltipStyle} />
        <Bar yAxisId="km" dataKey="km" name="Distance (km)" fill={C.accent} radius={[4, 4, 0, 0]} />
        <Line yAxisId="gain" dataKey="gain" name="Elevation (m)" stroke={C.elev} strokeWidth={2} dot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function RideProfileChart({
  data,
  climbs,
  showHr,
}: {
  data: ChartPoint[];
  climbs: { startKm: number; endKm: number }[];
  showHr: boolean;
}) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      <ResponsiveContainer width="100%" height={180}>
        <ComposedChart data={data} syncId="ride" margin={{ top: 6, right: 6, left: -6, bottom: 0 }}>
          <defs>
            <linearGradient id="elevFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.elev} stopOpacity={0.45} />
              <stop offset="100%" stopColor={C.elev} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="km" type="number" domain={["dataMin", "dataMax"]} hide />
          <YAxis yAxisId="alt" {...axisProps} domain={["dataMin - 10", "dataMax + 10"]} unit=" m" width={62} />
          <YAxis yAxisId="grade" orientation="right" {...axisProps} unit="%" width={40} />
          <Tooltip {...tooltipStyle} labelFormatter={(v) => `${v} km`} />
          {climbs.map((c, i) => (
            <ReferenceArea key={i} yAxisId="alt" x1={c.startKm} x2={c.endKm} fill={C.elev} fillOpacity={0.08} />
          ))}
          <Area yAxisId="alt" dataKey="alt" name="Altitude (m)" stroke={C.elev} fill="url(#elevFill)" strokeWidth={1.5} isAnimationActive={false} />
          <Line yAxisId="grade" dataKey="grade" name="Grade (%)" stroke={C.violet} strokeWidth={1} dot={false} strokeOpacity={0.6} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={data} syncId="ride" margin={{ top: 6, right: 6, left: -6, bottom: 0 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="km" type="number" domain={["dataMin", "dataMax"]} {...axisProps} unit=" km" />
          <YAxis yAxisId="w" {...axisProps} unit=" W" width={62} />
          <YAxis yAxisId="hr" orientation="right" {...axisProps} domain={[80, "dataMax + 5"]} width={40} hide={!showHr} />
          <Tooltip {...tooltipStyle} labelFormatter={(v) => `${v} km`} />
          <Line yAxisId="w" dataKey="watts" name="Power (W, 10 s)" stroke={C.power} strokeWidth={1.2} dot={false} isAnimationActive={false} />
          {showHr && (
            <Line yAxisId="hr" dataKey="hr" name="HR (bpm)" stroke={C.hr} strokeWidth={1.2} dot={false} isAnimationActive={false} connectNulls />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PowerCurveChart({ data, ftp }: { data: CurvePoint[]; ftp: number }) {
  const rows = data.map((d) => ({ ...d, label: fmtCurveLabel(d.sec), watts: Math.round(d.watts), wkg: +d.wkg.toFixed(2) }));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={rows} margin={{ top: 6, right: 10, left: -12, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} unit=" W" width={62} />
        <Tooltip {...tooltipStyle} formatter={(v, name, item) => (name === "Best power" ? [`${v} W · ${item.payload.wkg} W/kg`, name] : [v, name])} />
        <ReferenceLine y={ftp} stroke={C.accent} strokeDasharray="4 4" label={{ value: `FTP ${ftp} W`, fill: C.accent, fontSize: 11, position: "insideTopRight" }} />
        <Line dataKey="watts" name="Best power" stroke={C.power} strokeWidth={2.2} dot={{ r: 3, fill: C.power }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function GradeBandChart({ data }: { data: GradeBandStat[] }) {
  const rows = data.map((b) => ({ label: b.label, minutes: +(b.seconds / 60).toFixed(1), power: b.avgPower ? Math.round(b.avgPower) : null, speed: b.avgSpeedKph ? +b.avgSpeedKph.toFixed(1) : null }));
  const colors = ["#60a5fa", "#22d3ee", "#3ddc97", "#a3e635", "#f5a524", "#f04f5e"];
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={rows} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis yAxisId="min" {...axisProps} unit="m" />
        <YAxis yAxisId="w" orientation="right" {...axisProps} unit=" W" width={56} />
        <Tooltip {...tooltipStyle} />
        <Bar yAxisId="min" dataKey="minutes" name="Time (min)" radius={[4, 4, 0, 0]}>
          {rows.map((_, i) => (
            <Cell key={i} fill={colors[i]} fillOpacity={0.85} />
          ))}
        </Bar>
        <Line yAxisId="w" dataKey="power" name="Avg power (W)" stroke={C.power} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function SplitsChart({ data, showHr }: { data: Split[]; showHr: boolean }) {
  const rows = data.map((s) => ({
    label: `${s.endKm.toFixed(0)}`,
    power: s.avgPower ? Math.round(s.avgPower) : null,
    hr: s.avgHr ? Math.round(s.avgHr) : null,
    speed: +s.speedKph.toFixed(1),
    grade: +s.avgGrade.toFixed(1),
    time: fmtDuration(s.seconds),
  }));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={rows} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps} unit=" km" />
        <YAxis yAxisId="w" {...axisProps} unit=" W" width={62} />
        <YAxis yAxisId="hr" orientation="right" {...axisProps} domain={["dataMin - 5", "dataMax + 5"]} hide={!showHr} />
        <Tooltip {...tooltipStyle} />
        <Bar yAxisId="w" dataKey="power" name="Avg power (W)" fill={C.power} fillOpacity={0.8} radius={[4, 4, 0, 0]} />
        {showHr && <Line yAxisId="hr" dataKey="hr" name="Avg HR" stroke={C.hr} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

