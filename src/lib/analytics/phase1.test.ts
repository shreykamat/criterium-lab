import { describe, expect, it } from "vitest";
import { fitOLS, invert, predict } from "./regression";
import { periodKey, periodRange, slope, summarize } from "./stats";
import { buildSpeedModel, predictTime } from "./predict";
import { simulateRoute, speedForPower } from "./route";
import { tempBins, tempEffect } from "./conditions";
import type { RideRecord } from "./rides";
import { DEFAULT_MODEL, type RiderModel } from "./types";

const model: RiderModel = { ...DEFAULT_MODEL, riderMass: 62, equipmentMass: 11.5, ftp: 192 };

describe("stats", () => {
  it("summarizes with sample std and median", () => {
    const s = summarize([1, 2, 3, 4, 100, null]);
    expect(s.n).toBe(5);
    expect(s.median).toBe(3);
    expect(s.mean).toBe(22);
    expect(s.std).toBeCloseTo(Math.sqrt(((21 ** 2) * 1 + 20 ** 2 + 19 ** 2 + 18 ** 2 + 78 ** 2) / 4), 6);
  });
  it("groups weeks on Mondays and fills ranges", () => {
    expect(periodKey(new Date("2026-12-06T10:00:00Z"), "week")).toBe("2026-11-30"); // Sunday → Monday
    expect(periodRange(new Date("2025-11-15Z"), new Date("2026-02-01Z"), "month")).toEqual([
      "2025-11-01",
      "2025-12-01",
      "2026-01-01",
      "2026-02-01",
    ]);
  });
  it("slope recovers a linear trend", () => {
    const x = [1, 2, 3, 4, 5, 6];
    const s = slope(x, x.map((v) => 3 * v + 2))!;
    expect(s.slope).toBeCloseTo(3, 9);
    expect(s.se).toBeCloseTo(0, 9);
  });
});

describe("regression", () => {
  it("inverts a matrix", () => {
    const inv = invert([
      [4, 7],
      [2, 6],
    ])!;
    expect(inv[0][0]).toBeCloseTo(0.6);
    expect(inv[1][1]).toBeCloseTo(0.4);
  });
  it("recovers coefficients and widens prediction intervals away from data", () => {
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
    const rows: number[][] = [];
    const y: number[] = [];
    for (let i = 0; i < 200; i++) {
      const a = 140 + rnd() * 30;
      const b = rnd() * 20 + 10;
      rows.push([a, b]);
      y.push(5 + 0.15 * a - 0.3 * b + rnd());
    }
    const fit = fitOLS(rows, y, ["a", "b"])!;
    expect(fit.beta[1]).toBeCloseTo(0.15, 1);
    expect(fit.beta[2]).toBeCloseTo(-0.3, 1);
    expect(fit.r2).toBeGreaterThan(0.9);
    const near = predict(fit, [140, 10]).sd;
    const far = predict(fit, [220, 60]).sd;
    expect(far).toBeGreaterThan(near);
  });
});

function syntheticHistory(n = 60): RideRecord[] {
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  return Array.from({ length: n }, (_, i) => {
    const hr = 140 + rnd() * 30;
    const climb = 5 + Math.abs(rnd()) * 20;
    const temp = 22 + rnd() * 16;
    const speed = 30 + 0.12 * (hr - 150) - 0.35 * climb - 0.15 * (temp - 28) + rnd() * 1.5;
    const d = new Date(Date.UTC(2026, 0, 1) + i * 5 * 86400e3).toISOString();
    return {
      id: i,
      name: `r${i}`,
      date: d,
      local: d,
      distanceKm: 40,
      movingSec: (40 / speed) * 3600,
      gain: climb * 40,
      climbRate: climb,
      speedKph: speed,
      hr,
      watts: 150 + (hr - 150) * 2,
      deviceWatts: false,
      kj: null,
      trainer: false,
      race: false,
      temp,
      apparent: temp + 3,
      humidity: 70,
      tempSource: "open-meteo" as const,
    };
  });
}

describe("speed model", () => {
  const rides = syntheticHistory();
  const now = new Date("2026-12-05T00:00:00Z");
  it("fits an HR model with sensible effects", () => {
    const m = buildSpeedModel(rides, "hr", 62, now)!;
    expect(m.fit.beta[1]).toBeGreaterThan(0.05); // faster with higher HR
    expect(m.fit.beta[2]).toBeLessThan(-0.2); // slower with more climbing
    const p = predictTime(m, 40, 400, 150)!;
    expect(p.time1[0]).toBeLessThan(p.time);
    expect(p.time1[1]).toBeGreaterThan(p.time);
    expect(p.time2[1]).toBeGreaterThan(p.time1[1]);
  });
  it("returns null with too little data", () => {
    expect(buildSpeedModel(rides.slice(0, 5), "hr", 62, now)).toBeNull();
  });
});

describe("route physics", () => {
  it("solves flat-road speed consistent with the power equation", () => {
    const v = speedForPower(200, 0, model);
    const mass = 73.5;
    const back = (mass * 9.80665 * model.crr * v + 0.5 * model.rho * model.cda * v ** 3) / model.eta;
    expect(back).toBeCloseTo(200, 3);
    expect(v * 3.6).toBeGreaterThan(30);
    expect(v * 3.6).toBeLessThan(36);
  });
  it("reaches terminal speed when coasting downhill", () => {
    expect(speedForPower(0, -6, model) * 3.6).toBeGreaterThan(50);
  });
  it("simulates an Insuli-like climb close to measured reality", () => {
    // 1.32 km at 7.2% — rider did 4:53 at a hard effort; ~4.2 W/kg ≈ 260 W
    const distance = Array.from({ length: 133 }, (_, i) => i * 10);
    const altitude = distance.map((d) => d * 0.072);
    const sim = simulateRoute(distance, altitude, model, { power: 260, climbBoost: 0, maxDescentKph: 50, coastBelowPct: -4 })!;
    expect(sim.seconds).toBeGreaterThan(4 * 60 + 15);
    expect(sim.seconds).toBeLessThan(5 * 60 + 30);
    expect(sim.climbs).toHaveLength(1);
  });
});

describe("temperature", () => {
  const rides = syntheticHistory(120);
  it("bins temperatures and finds the negative speed effect", () => {
    const bins = tempBins(rides, "air");
    expect(bins.reduce((s, b) => s + b.n, 0)).toBe(120);
    const eff = tempEffect(rides, "air");
    expect(eff.speedPerDeg!.slope).toBeLessThan(0);
    expect(eff.speedPerDeg!.slope).toBeCloseTo(-0.15, 1);
  });
});
