"use client";

import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ErrorBar,
  Scatter,
  ScatterChart,
  ZAxis,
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


// ---------------------------------------------------------------- Phase 1 charts

export function StatsTrendChart({
  data,
  unit,
}: {
  data: { label: string; mean: number | null; median: number | null; band: [number, number] | null; rides: number }[];
  unit: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={data} margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={12} />
        <YAxis {...axisProps} unit={` ${unit}`} width={70} domain={["auto", "auto"]} />
        <Tooltip {...tooltipStyle} formatter={(v, name) => (Array.isArray(v) ? [`${v[0]} – ${v[1]}`, name] : [v, name])} />
        <Area dataKey="band" name="Mean ± 1σ" stroke="none" fill={C.accent} fillOpacity={0.12} isAnimationActive={false} connectNulls />
        <Line dataKey="mean" name="Mean" stroke={C.accent} strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} connectNulls />
        <Line dataKey="median" name="Median" stroke={C.power} strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function TotalsChart({ data, unit }: { data: { label: string; total: number }[]; unit: string }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 6, right: 10, left: -6, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={12} />
        <YAxis {...axisProps} unit={` ${unit}`} width={70} />
        <Tooltip {...tooltipStyle} />
        <Bar dataKey="total" name={`Total (${unit})`} fill={C.accent} fillOpacity={0.85} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Predicted speed vs the predictor (HR or W/kg) with ±1σ / ±2σ bands, plus actual rides. */
export function PredictionBandChart({
  curve,
  rides,
  xLabel,
  xUnit,
  marker,
}: {
  curve: { x: number; mean: number; band1: [number, number]; band2: [number, number] }[];
  rides: { x: number; speed: number; name: string }[];
  xLabel: string;
  xUnit: string;
  marker?: { x: number; y: number };
}) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={curve} margin={{ top: 10, right: 12, left: -6, bottom: 10 }}>
        <CartesianGrid stroke={C.grid} />
        <XAxis
          dataKey="x"
          type="number"
          domain={["dataMin", "dataMax"]}
          {...axisProps}
          unit={xUnit ? ` ${xUnit}` : ""}
          label={{ value: xLabel, fill: C.axis, fontSize: 11, position: "insideBottom", offset: -4 }}
        />
        <YAxis {...axisProps} unit=" km/h" width={70} domain={["auto", "auto"]} />
        <Tooltip
          {...tooltipStyle}
          formatter={(v, name) => (Array.isArray(v) ? [`${(+v[0]).toFixed(1)} – ${(+v[1]).toFixed(1)} km/h`, name] : [typeof v === "number" ? v.toFixed(1) : v, name])}
          labelFormatter={(v) => `${xLabel}: ${Number(v).toFixed(xUnit === "W/kg" ? 2 : 0)} ${xUnit}`}
        />
        <Area dataKey="band2" name="±2σ (~95%)" stroke="none" fill={C.accent} fillOpacity={0.08} isAnimationActive={false} />
        <Area dataKey="band1" name="±1σ (~68%)" stroke="none" fill={C.accent} fillOpacity={0.18} isAnimationActive={false} />
        <Line dataKey="mean" name="Predicted speed" stroke={C.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Scatter data={rides} dataKey="speed" name="Your rides" fill={C.power} fillOpacity={0.55} isAnimationActive={false} />
        {marker && <ReferenceLine x={marker.x} stroke={C.elev} strokeDasharray="4 4" />}
        {marker && <ReferenceLine y={marker.y} stroke={C.elev} strokeDasharray="4 4" />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function PredVsActualChart({ data }: { data: { predicted: number; actual: number; name: string }[] }) {
  const all = data.flatMap((d) => [d.predicted, d.actual]);
  const lo = Math.floor(Math.min(...all));
  const hi = Math.ceil(Math.max(...all));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ScatterChart margin={{ top: 10, right: 12, left: -6, bottom: 10 }}>
        <CartesianGrid stroke={C.grid} />
        <XAxis dataKey="predicted" type="number" domain={[lo, hi]} {...axisProps} unit=" km/h" name="Predicted"
          label={{ value: "Predicted", fill: C.axis, fontSize: 11, position: "insideBottom", offset: -4 }} />
        <YAxis dataKey="actual" type="number" domain={[lo, hi]} {...axisProps} unit=" km/h" width={70} name="Actual" />
        <ZAxis range={[36, 36]} />
        <Tooltip {...tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(1) : v)} />
        <ReferenceLine segment={[{ x: lo, y: lo }, { x: hi, y: hi }]} stroke={C.axis} strokeDasharray="4 4" />
        <Scatter data={data} fill={C.power} fillOpacity={0.6} isAnimationActive={false} />
      </ScatterChart>
    </ResponsiveContainer>
  );
}

export function RouteProfileChart({
  data,
  climbs,
}: {
  data: { km: number; alt: number; speed: number; grade: number }[];
  climbs: { startKm: number; endKm: number }[];
}) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      <ResponsiveContainer width="100%" height={200}>
        <ComposedChart data={data} syncId="route" margin={{ top: 6, right: 6, left: -6, bottom: 0 }}>
          <defs>
            <linearGradient id="routeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={C.elev} stopOpacity={0.45} />
              <stop offset="100%" stopColor={C.elev} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="km" type="number" domain={["dataMin", "dataMax"]} hide />
          <YAxis {...axisProps} unit=" m" width={62} domain={["dataMin - 10", "dataMax + 10"]} />
          <Tooltip {...tooltipStyle} labelFormatter={(v) => `${Number(v).toFixed(1)} km`} />
          {climbs.map((c, i) => (
            <ReferenceArea key={i} x1={c.startKm} x2={c.endKm} fill={C.elev} fillOpacity={0.08} />
          ))}
          <Area dataKey="alt" name="Altitude (m)" stroke={C.elev} fill="url(#routeFill)" strokeWidth={1.5} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
      <ResponsiveContainer width="100%" height={170}>
        <ComposedChart data={data} syncId="route" margin={{ top: 6, right: 6, left: -6, bottom: 0 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="km" type="number" domain={["dataMin", "dataMax"]} {...axisProps} unit=" km" tickFormatter={(v) => (+v).toFixed(0)} />
          <YAxis {...axisProps} unit=" km/h" width={62} />
          <Tooltip {...tooltipStyle} labelFormatter={(v) => `${Number(v).toFixed(1)} km`} />
          <Line dataKey="speed" name="Predicted speed (km/h)" stroke={C.accent} strokeWidth={1.4} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Mean per temperature bin with ±1σ error bars. */
export function TempBinsChart({
  data,
  unit,
  name,
  color = C.hr,
}: {
  data: { label: string; mean: number | null; err: number; n: number }[];
  unit: string;
  name: string;
  color?: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <BarChart data={data} margin={{ top: 10, right: 6, left: -6, bottom: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="label" {...axisProps} />
        <YAxis {...axisProps} unit={` ${unit}`} width={70} domain={["auto", "auto"]} />
        <Tooltip {...tooltipStyle} formatter={(v, n, item) => [`${typeof v === "number" ? v.toFixed(1) : v} ${unit} (±${item.payload.err.toFixed(1)}, n=${item.payload.n})`, n]} />
        <Bar dataKey="mean" name={name} fill={color} fillOpacity={0.75} radius={[4, 4, 0, 0]} isAnimationActive={false}>
          <ErrorBar dataKey="err" width={6} stroke="#e6edf3" strokeOpacity={0.7} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TempScatterChart({
  data,
  yLabel,
  yUnit,
  fit,
}: {
  data: { t: number; y: number; name: string }[];
  yLabel: string;
  yUnit: string;
  fit?: { a: number; b: number };
}) {
  const ts = data.map((d) => d.t);
  const lo = Math.min(...ts);
  const hi = Math.max(...ts);
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ScatterChart margin={{ top: 10, right: 12, left: -6, bottom: 10 }}>
        <CartesianGrid stroke={C.grid} />
        <XAxis dataKey="t" type="number" domain={["dataMin - 1", "dataMax + 1"]} {...axisProps} unit="°C" name="Temperature" />
        <YAxis dataKey="y" type="number" domain={["auto", "auto"]} {...axisProps} unit={` ${yUnit}`} width={70} name={yLabel} />
        <ZAxis range={[30, 30]} />
        <Tooltip {...tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(1) : v)} />
        <Scatter data={data} fill={C.hr} fillOpacity={0.55} isAnimationActive={false} />
        {fit && <ReferenceLine segment={[{ x: lo, y: fit.a + fit.b * lo }, { x: hi, y: fit.a + fit.b * hi }]} stroke={C.accent} strokeWidth={2} />}
      </ScatterChart>
    </ResponsiveContainer>
  );
}
