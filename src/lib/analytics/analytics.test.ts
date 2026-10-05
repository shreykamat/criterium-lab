import { describe, expect, it } from "vitest";
import { bestMean, normalizedPower, powerCurve, loadMetrics } from "./metrics";
import { virtualPower } from "./power";
import { resample1Hz } from "./resample";
import { analyzeActivity } from "./analyze";
import { DEFAULT_MODEL, type RiderModel } from "./types";
import { distanceSplits } from "./pacing";

const model: RiderModel = { ...DEFAULT_MODEL, riderMass: 70, equipmentMass: 11.5, ftp: 200 };

describe("metrics", () => {
  it("NP of constant power equals that power", () => {
    expect(normalizedPower(Array(600).fill(250))).toBeCloseTo(250, 6);
  });

  it("NP exceeds average for variable power", () => {
    const w = Array.from({ length: 1200 }, (_, i) => (Math.floor(i / 60) % 2 ? 350 : 150));
    const np = normalizedPower(w)!;
    expect(np).toBeGreaterThan(250);
    expect(np).toBeLessThan(350);
  });

  it("bestMean finds the best window", () => {
    const w = [...Array(100).fill(100), ...Array(10).fill(500), ...Array(100).fill(100)];
    expect(bestMean(w, 10)).toBe(500);
    expect(bestMean(w, 5000)).toBeNull();
  });

  it("TSS of 1 h at FTP is 100", () => {
    const m = loadMetrics(Array(3600).fill(200), Array(3600).fill(150), 200, null)!;
    expect(m.tss).toBeCloseTo(100, 1);
    expect(m.if).toBeCloseTo(1, 6);
  });

  it("power curve reports W/kg", () => {
    const c = powerCurve(Array(400).fill(280), 70);
    expect(c.find((p) => p.sec === 300)!.wkg).toBeCloseTo(4, 6);
  });
});

describe("virtual power", () => {
  it("matches hand-calculated flat-road power at 36 km/h", () => {
    const p = virtualPower(Array(30).fill(10), Array(30).fill(0), model).total[15];
    // aero 0.5·1.16·0.32·10³ = 185.6 W; roll 0.005·81.5·9.80665·10 = 39.96 W; ÷0.976
    expect(p).toBeCloseTo((185.6 + 39.96) / 0.976, 0);
  });

  it("matches hand-calculated 5% climb power at 4 m/s", () => {
    const p = virtualPower(Array(30).fill(4), Array(30).fill(5), model).total[15];
    const th = Math.atan(0.05);
    const mg = 81.5 * 9.80665;
    const expected = (mg * 4 * Math.sin(th) + 0.005 * mg * 4 * Math.cos(th) + 0.5 * 1.16 * 0.32 * 64) / 0.976;
    expect(p).toBeCloseTo(expected, 0);
  });

  it("is floored at zero on descents", () => {
    const p = virtualPower(Array(30).fill(15), Array(30).fill(-8), model).total;
    expect(Math.min(...p)).toBe(0);
  });
});

describe("resample", () => {
  it("interpolates small gaps and drops long stops", () => {
    const time = [0, 2, 4, 100, 101];
    const r = resample1Hz({
      time,
      distance: [0, 10, 20, 20, 25],
      velocity_smooth: [5, 5, 5, 5, 5],
    });
    // 0..4 interpolated → 4 samples, the 96 s stop is a single sample + break, then 1 s + final
    expect(r.t.length).toBe(7);
    expect(r.dist[1]).toBeCloseTo(5);
    expect(r.breaks.size).toBe(1);
  });
});

/** Synthetic ride: 5 km flat at 9 m/s then a 6 km climb at 6% and 4.5 m/s. */
function syntheticRide() {
  const time: number[] = [];
  const distance: number[] = [];
  const altitude: number[] = [];
  const velocity_smooth: number[] = [];
  const grade_smooth: number[] = [];
  const heartrate: number[] = [];
  let t = 0;
  let d = 0;
  let a = 10;
  while (d < 11000) {
    const climbing = d >= 5000;
    const v = climbing ? 4.5 : 9;
    const g = climbing ? 6 : 0;
    time.push(t);
    distance.push(d);
    altitude.push(a);
    velocity_smooth.push(v);
    grade_smooth.push(g);
    heartrate.push(climbing ? 172 : 145);
    t += 1;
    d += v;
    a += climbing ? v * 0.06 : 0;
  }
  return { time, distance, altitude, velocity_smooth, grade_smooth, heartrate };
}

describe("analyzeActivity", () => {
  const res = analyzeActivity(syntheticRide(), model, {
    heart_rate: {
      custom_zones: false,
      zones: [
        { min: 0, max: 120 },
        { min: 120, max: 150 },
        { min: 150, max: 165 },
        { min: 165, max: 180 },
        { min: 180, max: -1 },
      ],
    },
  })!;

  it("uses modelled power when no watts stream", () => {
    expect(res.powerSource).toBe("modelled");
    expect(res.breakdown!.gravity).toBeGreaterThan(0);
  });

  it("detects the single climb with correct gradient", () => {
    expect(res.climbs).toHaveLength(1);
    expect(res.climbs[0].avgGrade).toBeCloseTo(6, 0);
    expect(res.climbs[0].lengthKm).toBeGreaterThan(5.5);
    // VAM = 4.5 m/s × 0.06 × 3600 = 972 m/h
    expect(res.climbs[0].vam).toBeCloseTo(972, -1);
  });

  it("puts climbing time in the 6–8% band", () => {
    const band = res.bands.find((b) => b.label === "6–8%")!;
    expect(band.seconds).toBeGreaterThan(1200);
  });

  it("produces HR zones and splits", () => {
    expect(res.hrZones).toHaveLength(5);
    expect(res.hrZones[3].pct).toBeGreaterThan(0.5);
    expect(res.splits.length).toBeGreaterThanOrEqual(8);
    expect(res.chart.length).toBeLessThanOrEqual(700);
  });
});

describe("climb merging", () => {
  it("treats an undulating ghat as one climb", async () => {
    const { detectClimbs } = await import("./terrain");
    const n = 3000;
    const dist: number[] = [];
    const alt: number[] = [];
    const grade: number[] = [];
    let a = 0;
    for (let i = 0; i < n; i++) {
      const d = i * 3; // 9 km
      const g = 4.3 + Math.sin(d / 400) * 2.2; // 2.1–6.5% undulation
      dist.push(d);
      grade.push(g);
      alt.push(a);
      a += 3 * (g / 100);
    }
    const climbs = detectClimbs({ dist, alt, grade, watts: Array(n).fill(200), hr: Array(n).fill(160) }, 62);
    expect(climbs).toHaveLength(1);
    expect(climbs[0].lengthKm).toBeGreaterThan(8);
  });
});

describe("splits", () => {
  it("chooses 1 km splits for a short ride", () => {
    const n = 2000;
    const s = {
      dist: Array.from({ length: n }, (_, i) => i * 5),
      alt: Array(n).fill(0),
      watts: Array(n).fill(200),
      hr: Array(n).fill(150),
    };
    const sp = distanceSplits(s);
    expect(sp).toHaveLength(10);
    expect(sp[0].ef).toBeCloseTo(200 / 150);
  });
});
