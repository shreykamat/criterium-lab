import Link from "next/link";
import { getSession } from "@/lib/session";
import { loadPerformance } from "@/lib/performance-data";
import { hrOk, powerOk } from "@/lib/analytics/derived";
import {
  bestCurve,
  decoupling,
  estimateFtp,
  thresholdCurve,
  insights,
  medianOf,
  phenotype,
  powerProfile,
  surgeCount,
  vo2Points,
} from "@/lib/analytics/performance";
import { fmt } from "@/lib/format";
import { Kpi, PageIntro, Panel, StravaErrorPanel } from "@/components/ui";
import { SyncBanner } from "@/components/sync-status";

const WINDOWS = [
  { key: "90", label: "90 days", days: 90 },
  { key: "365", label: "365 days", days: 365 },
  { key: "all", label: "All", days: 10000 },
];

export default async function ProfilePage({ searchParams }: PageProps<"/dashboard/profile">) {
  const session = (await getSession())!;
  const sp = await searchParams;
  const win = WINDOWS.find((w) => w.key === sp.w) ?? WINDOWS[0];
  let ctx;
  try {
    ctx = await loadPerformance(session);
  } catch (e) {
    return <StravaErrorPanel error={e} />;
  }
  const { riderMass: mass, ftp } = ctx.physics;
  const now = new Date().getTime();
  const inWin = [...ctx.derived.values()].filter((d) => now - new Date(d.date).getTime() < win.days * 86400e3);
  const pw = inWin.filter(powerOk);
  const curve = bestCurve(pw);
  const modelledShare = pw.length ? pw.filter((d) => d.source === "modelled").length / pw.length : 0;
  const est = estimateFtp(pw);
  const ftpEst = est?.watts ?? ftp;
  const ftpSource = est ? (est.method === "cp" ? "critical power from climbs" : "95% of best 20-min climb") : "your FTP setting";
  // Without a power meter, use climbing efforts for 5 min too (flat/bunch efforts read high).
  const tc = thresholdCurve(pw);
  const profileCurve = modelledShare > 0.5 ? { ...curve, 300: tc[300] ?? curve[300] } : curve;
  const dims = powerProfile(profileCurve, ftpEst, mass, modelledShare);
  const type = phenotype(dims);

  const kindOf = (id: number) => ctx.kinds.get(id)?.kind ?? "endurance";
  const races = pw.filter((d) => kindOf(d.id) === "race");
  const endurance = pw.filter((d) => kindOf(d.id) === "endurance");

  let pc = 0, sc = 0, pf = 0, sf = 0;
  for (const d of pw) {
    if (d.pClimb != null) { pc += d.pClimb * d.secClimb; sc += d.secClimb; }
    if (d.pFlat != null) { pf += d.pFlat * d.secFlat; sf += d.secFlat; }
  }
  const pClimb = sc ? pc / sc : null;
  const pFlat = sf ? pf / sf : null;
  const climbVsFlat = pClimb && pFlat ? pClimb / pFlat : null;
  const bestVam = Math.max(0, ...pw.map((d) => d.bestVam ?? 0)) || null;
  const flatSpeed = medianOf(pw.map((d) => d.vFlatKph));
  const decouplingMedian = medianOf(endurance.filter((d) => d.movingSec >= 3600 && hrOk(d)).map(decoupling));
  const raceHours = races.reduce((s, d) => s + d.movingSec / 3600, 0);
  const surgesPerRaceHour = races.length ? races.reduce((s, d) => s + surgeCount(d, ftp), 0) / raceHours : null;
  const finishRatio = races.length ? medianOf(races.map((d) => (d.last10P && d.avgP ? d.last10P / d.avgP : null))) : null;
  const vo2 = vo2Points(inWin, mass, ftp);
  const vo2Best = vo2.length ? Math.max(...vo2.map((p) => p.sitko)) : null;
  const ins = insights({ dims, climbVsFlat, decouplingMedian, surgesPerRaceHour, finishRatio, vo2: vo2Best });

  return (
    <>
      <PageIntro
        title="Rider profile"
        what="What kind of rider your data says you are: where you're strong, where you're limited, and what to train next — based on your best efforts and how you ride climbs, flats and races."
        how={[
          "The power profile places your best 5 s, 1 min, 5 min and threshold W/kg on Coggan's reference scale. The bars show where each sits from untrained (left) to world class (right).",
          "Your rider type comes from which duration ranks highest relative to the others — it's about your shape, not your absolute level.",
          "Strengths, weaknesses and suggestions are generated from these numbers with simple rules; treat them as a starting point, not a coach.",
          "Without a power meter, threshold and 5-minute power come only from climbs (3%+ roads), because on flats and in groups drafting and wind make speed-based power read far too high. If you've had no hard climbs in the window, your FTP setting is used.",
          "Without a power meter, the 5-second sprint value is unreliable (GPS speed reacts too slowly to real sprints) and is left out of the comparison; the 1-minute value is approximate and probably reads low for the same reason.",
          "Choose the window at the top right: 90 days reflects current form; 365 days your season.",
        ]}
        terms={["coggan", "phenotype", "wkg", "cp", "surges", "finishRatio", "decoupling", "vam", "modelledPower"]}
      >
        <span className="seg" role="group" aria-label="Window">
          {WINDOWS.map((w) => (
            <Link key={w.key} href={`/dashboard/profile?w=${w.key}`} className={w.key === win.key ? "on seg-link" : "seg-link"} scroll={false}>
              {w.label}
            </Link>
          ))}
        </span>
      </PageIntro>
      <SyncBanner status={ctx.status} />

      <div className="grid grid-2">
        <Panel title="Rider type">
          <div className="big-number" style={{ fontSize: "1.7rem" }}>{type.name}</div>
          <p className="muted" style={{ marginTop: 6 }}>{type.why}</p>
          <div className="kpis" style={{ marginTop: 14, marginBottom: 0 }}>
            <Kpi label="Threshold est." value={fmt(ftpEst)} unit="W" foot={`${(ftpEst / mass).toFixed(2)} W/kg · ${ftpSource}${est ? ` · setting ${ftp} W` : ""}`} />
            <Kpi label="VO₂max est." value={fmt(vo2Best, 1)} unit="ml/kg/min" />
            <Kpi label="Rides" value={`${pw.length}`} foot={`${races.length} races · ${endurance.length} endurance`} />
          </div>
        </Panel>
        <Panel title="Power profile" note="Coggan scale · untrained → world class">
          <div className="zones" style={{ gap: 12 }}>
            {dims.map((d) => (
              <div key={d.key}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}>
                  <span>
                    {d.label} {!d.reliable && <span className="badge warn">unreliable without power meter</span>}
                    {d.approximate && <span className="badge warn">approximate — likely reads low</span>}
                  </span>
                  <span className="mono">{d.wkg != null ? `${d.wkg.toFixed(2)} W/kg` : "—"}</span>
                </div>
                <div className="zone-track" style={{ height: 12, marginTop: 4 }}>
                  <div
                    className="zone-fill"
                    style={{ width: `${d.score ?? 0}%`, background: d.reliable ? "linear-gradient(90deg, #22d3ee, #3ddc97)" : "#5b6878" }}
                  />
                </div>
                <div className="faint" style={{ fontSize: "0.75rem", marginTop: 2 }}>{d.category ?? "no data"}</div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid grid-3" style={{ marginTop: 16 }}>
        {(["strength", "weakness", "improve"] as const).map((k) => (
          <Panel key={k} title={k === "strength" ? "Strengths" : k === "weakness" ? "Weaknesses" : "Areas to improve"}>
            <div className="stack" style={{ gap: 10 }}>
              {ins.filter((i) => i.kind === k).length === 0 ? (
                <p className="muted">Not enough data yet.</p>
              ) : (
                ins
                  .filter((i) => i.kind === k)
                  .map((i, n) => (
                    <div key={n} className={`insight ${k}`}>
                      <h3>{i.title}</h3>
                      <p>{i.detail}</p>
                    </div>
                  ))
              )}
            </div>
          </Panel>
        ))}
      </div>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <Panel title="Climbing vs flat" note="time-weighted across rides">
          <div className="kpis" style={{ marginBottom: 0 }}>
            <Kpi label="Power on climbs (≥3%)" value={fmt(pClimb)} unit="W" foot={pClimb ? `${(pClimb / mass).toFixed(2)} W/kg` : undefined} />
            <Kpi label="Power on flats" value={fmt(pFlat)} unit="W" foot={pFlat ? `${(pFlat / mass).toFixed(2)} W/kg` : undefined} />
            <Kpi label="Climb ÷ flat" value={climbVsFlat ? climbVsFlat.toFixed(2) : "—"} foot="most riders 1.2–1.5" />
            <Kpi label="Best VAM" value={fmt(bestVam)} unit="m/h" />
            <Kpi label="Typical flat speed" value={fmt(flatSpeed, 1)} unit="km/h" foot="median of rides" />
          </div>
        </Panel>
        <Panel title="Racing & durability">
          <div className="kpis" style={{ marginBottom: 0 }}>
            <Kpi label="Surges per race hour" value={fmt(surgesPerRaceHour, 0)} foot="10 s efforts > 150% FTP" />
            <Kpi label="Finishing strength" value={finishRatio ? `${Math.round(finishRatio * 100)}%` : "—"} foot="last 10% vs race average" />
            <Kpi label="Aerobic drift" value={fmt(decouplingMedian, 1, "%")} foot="median, endurance rides ≥ 1 h" />
          </div>
          <p className="panel-note" style={{ marginTop: 10 }}>
            Details on the <Link href="/dashboard/racing">Racing</Link> and <Link href="/dashboard/endurance">Endurance</Link> pages.
          </p>
        </Panel>
      </div>
    </>
  );
}
