"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { RideRecord } from "@/lib/analytics/rides";
import { fmt, fmtDate, fmtDuration } from "@/lib/format";
import { QUALITY_HELP, QUALITY_LABEL, type QualityFlag } from "@/lib/analytics/derived";

export interface RideExtras {
  kind?: "race" | "endurance";
  flags?: QualityFlag[];
}

type Filter = "all" | "outdoor" | "race" | "indoor";
type SortKey = "date" | "distanceKm" | "gain" | "movingSec" | "speedKph" | "watts" | "hr";

const COLS: { key: SortKey; label: string }[] = [
  { key: "distanceKm", label: "Dist" },
  { key: "gain", label: "Elev" },
  { key: "movingSec", label: "Time" },
  { key: "speedKph", label: "Speed" },
  { key: "watts", label: "Power" },
  { key: "hr", label: "HR" },
];

export function RidesTable({ rides, limit, extras = {} }: { rides: RideRecord[]; limit?: number; extras?: Record<number, RideExtras> }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 });

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = rides.filter((r) => {
      if (filter === "outdoor" && r.trainer) return false;
      if (filter === "indoor" && !r.trainer) return false;
      if (filter === "race" && (extras[r.id]?.kind ?? (r.race ? "race" : "endurance")) !== "race") return false;
      return !needle || r.name.toLowerCase().includes(needle);
    });
    out.sort((a, b) => {
      const av = sort.key === "date" ? a.date : a[sort.key] ?? -Infinity;
      const bv = sort.key === "date" ? b.date : b[sort.key] ?? -Infinity;
      return (av < bv ? -1 : av > bv ? 1 : 0) * sort.dir;
    });
    return limit ? out.slice(0, limit) : out;
  }, [rides, filter, q, sort, limit, extras]);

  const head = (key: SortKey, label: string, num = true) => (
    <th
      className={num ? "num sortable" : "sortable"}
      onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((-s.dir) as 1 | -1) : -1 }))}
      aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
    >
      {label}
      {sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
    </th>
  );

  return (
    <>
      {!limit && (
        <div className="controls">
          <div className="seg" role="group" aria-label="Filter rides">
            {(["all", "outdoor", "race", "indoor"] as Filter[]).map((f) => (
              <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : f === "race" ? "Races" : f[0].toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
          <label className="ctl">
            Search
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ride name…" />
          </label>
          <span className="muted" style={{ fontSize: "0.85rem", alignSelf: "center" }}>
            {rows.length} rides
          </span>
        </div>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {head("date", "Date", false)}
              <th>Ride</th>
              {COLS.map((c) => head(c.key, c.label))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="muted">{fmtDate(r.local)}</td>
                <td>
                  <Link href={`/dashboard/activity/${r.id}`}>{r.name}</Link>
                  {(extras[r.id]?.kind ?? (r.race ? "race" : null)) === "race" && <span className="badge race" style={{ marginLeft: 6 }}>race</span>}
                  {extras[r.id]?.flags?.map((f) => (
                    <span key={f} className="badge warn" style={{ marginLeft: 6 }} title={QUALITY_HELP[f]}>
                      {QUALITY_LABEL[f]}
                    </span>
                  ))}
                  {r.trainer && <span className="badge" style={{ marginLeft: 6 }}>indoor</span>}
                </td>
                <td className="num">{fmt(r.distanceKm, 1)} km</td>
                <td className="num">{fmt(r.gain)} m</td>
                <td className="num">{fmtDuration(r.movingSec)}</td>
                <td className="num">{fmt(r.speedKph, 1)}</td>
                <td className="num">
                  {r.watts ? `${Math.round(r.watts)} W` : "—"}
                  {r.watts && !r.deviceWatts ? <span className="faint">*</span> : null}
                </td>
                <td className="num">{fmt(r.hr)}</td>
                <td>
                  <a className="view-strava" href={`https://www.strava.com/activities/${r.id}`} target="_blank" rel="noreferrer">
                    View on Strava
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="empty">No rides match.</p>}
      </div>
    </>
  );
}
