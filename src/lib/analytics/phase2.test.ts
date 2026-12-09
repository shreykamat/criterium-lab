import { describe, expect, it } from "vitest";
import { deriveRide, modelHash, powerOk } from "./derived";
import { bestCurve, classify, estimateFtp, thresholdCurve, cogganScore, COGGAN, fitCp, fitnessSeries, insights, powerProfile, surgeCount, tssOf, vo2Points, vo2Sitko } from "./performance";
import { DEFAULT_MODEL, type RiderModel } from "./types";
import type { RideRecord } from "./rides";

const model: RiderModel = { ...DEFAULT_MODEL, riderMass: 62, equipmentMass: 11.5, ftp: 192 };

/** 10 km flat then 6 km at 6%, 1 Hz, with HR. Optional power stream and noise injection. */
function streams(opts: { watts?: boolean; spikes?: boolean; hrLock?: boolean } = {}) {
  const s: Record<string, number[]> = { time: [], distance: [], altitude: [], velocity_smooth: [], grade_smooth: [], heartrate: [] };
  if (opts.watts) s.watts = [];
  let t = 0, d = 0, a = 10;
  while (d < 16000) {
    const climbing = d >= 10000;
    let v = climbing ? 4.2 : 9;
    if (opts.spikes && t % 60 === 0) v = 30;
    s.time.push(t);
    s.distance.push(d);
    s.altitude.push(a);
    s.velocity_smooth.push(v);
    s.grade_smooth.push(climbing ? 6 : 0);
    s.heartrate.push(opts.hrLock && t < 300 ? (t % 10 < 5 ? 90 : 180) : climbing ? 172 : 145);
    if (opts.watts) s.watts.push(climbing ? 260 : 180 + (t % 120 < 12 ? 250 : 0));
    t++;
    d += Math.min(v, 12);
    a += climbing ? Math.min(v, 12) * 0.06 : 0;
  }
  return s;
}

const meta = { id: 1, date: "2026-11-01T06:00:00Z", local: "2026-11-01T11:30:00Z", trainer: false };

describe("deriveRide", () => {
  it("models power and finds the climbing 5-minute effort", () => {
    const d = deriveRide(streams(), model, meta);
    expect(d.source).toBe("modelled");
    expect(d.climb300).toBeGreaterThan(200);
    expect(d.curve[300]).toBeGreaterThanOrEqual(d.climb300!);
    expect(d.climbs).toBe(1);
    expect(d.quality).toEqual([]);
    expect(powerOk(d)).toBe(true);
    expect(d.hist.reduce((a, b) => a + b, 0)).toBe(d.movingSec);
  });
  it("uses measured power and counts surges as non-overlapping 10 s efforts", () => {
    const d = deriveRide(streams({ watts: true }), model, meta);
    expect(d.source).toBe("measured");
    expect(d.efforts10[0]).toBeGreaterThanOrEqual(400);
    // surges at 430 W are > 150% of 192 W FTP = 288 W
    expect(surgeCount(d, 192)).toBeGreaterThan(5);
    // non-overlapping: top efforts can't all be the same window
    expect(new Set(d.efforts10).size).toBeGreaterThan(1);
  });
  it("flags GPS spikes and HR cadence lock", () => {
    const d = deriveRide(streams({ spikes: true, hrLock: true }), model, meta);
    expect(d.quality).toContain("gps_spikes");
    expect(d.quality).toContain("hr_spikes");
    expect(powerOk(d)).toBe(false);
  });
  it("refuses to model indoor rides without power", () => {
    const d = deriveRide(streams(), model, { ...meta, trainer: true });
    expect(d.source).toBe("none");
    expect(d.quality).toContain("indoor_no_power");
  });
  it("model hash changes only with physics inputs", () => {
    expect(modelHash(model)).toBe(modelHash({ ...model, ftp: 250 }));
    expect(modelHash(model)).not.toBe(modelHash({ ...model, cda: 0.3 }));
  });
});

describe("threshold estimates ignore flat modelled efforts", () => {
  it("uses only climbing windows for modelled rides", () => {
    const climb = deriveRide(streams(), model, meta);
    expect(climb.climbCurve[300]).toBe(climb.climb300);
    expect(climb.climbCurve[1200]).toBeGreaterThan(0); // 6 km at 6% lasts > 20 min
    // a fast flat "bunch" ride: 11 m/s on 0% — modelled power is high but must not count
    const flat: Record<string, number[]> = { time: [], distance: [], altitude: [], velocity_smooth: [], grade_smooth: [], heartrate: [] };
    for (let t = 0, d = 0; t < 3600; t++, d += 11) {
      flat.time.push(t); flat.distance.push(d); flat.altitude.push(10); flat.velocity_smooth.push(11); flat.grade_smooth.push(0); flat.heartrate.push(165);
    }
    const bunch = deriveRide(flat, model, { ...meta, id: 2 });
    expect(bunch.curve[1200]!).toBeGreaterThan(280);
    expect(Object.keys(bunch.climbCurve)).toHaveLength(0);
    const tc = thresholdCurve([climb, bunch]);
    expect(tc[1200]).toBe(climb.climbCurve[1200]);
    expect(estimateFtp([bunch])).toBeNull();
    expect(estimateFtp([climb, bunch])!.watts).toBeLessThan(bunch.curve[1200]!);
  });
});

describe("performance", () => {
  const d = deriveRide(streams({ watts: true }), model, meta);
  it("TSS of the derived ride is consistent", () => {
    const t = tssOf(d, 192)!;
    const IF = d.np! / 192;
    expect(t).toBeCloseTo(((d.movingSec * d.np! * IF) / (192 * 3600)) * 100, 6);
  });
  it("fitness model: steady 100 TSS/day converges CTL toward 100 and TSB toward 0", () => {
    const daily = new Map<string, number>();
    const start = Date.UTC(2026, 0, 1);
    for (let i = 0; i < 300; i++) daily.set(new Date(start + i * 86400e3).toISOString().slice(0, 10), 100);
    const s = fitnessSeries(daily, "2026-01-01", "2026-10-27");
    const last = s[s.length - 1];
    expect(last.ctl).toBeGreaterThan(98);
    expect(Math.abs(last.tsb)).toBeLessThan(2);
  });
  it("CP fit recovers a known CP and W′", () => {
    const curve: Record<number, number> = {};
    for (const s of [180, 300, 480, 600, 720, 1200]) curve[s] = 200 + 18000 / s;
    const f = fitCp(curve)!;
    expect(f.cp).toBeCloseTo(200, 3);
    expect(f.wPrime).toBeCloseTo(18000, 0);
  });
  it("classifies by override, Strava tag, then data", () => {
    const rec = { race: false } as RideRecord;
    expect(classify(rec, d, 192, "race")).toEqual({ kind: "race", source: "you" });
    expect(classify({ race: true } as RideRecord, d, 192)).toEqual({ kind: "race", source: "strava" });
    expect(classify(rec, undefined, 192).kind).toBe("endurance");
  });
  it("Coggan scoring and VO2max equations", () => {
    expect(cogganScore(COGGAN.ft, 3.1).label).toMatch(/Cat 4|Cat 3/);
    expect(cogganScore(COGGAN[300], 10).score).toBe(100);
    expect(vo2Sitko(4.2)).toBeCloseTo(53.85, 2);
    const pts = vo2Points([d], 62, 192);
    expect(pts).toHaveLength(1);
    expect(pts[0].basis).toBe("measured");
  });
  it("profile + insights produce a strength, weakness and plan", () => {
    const dims = powerProfile({ 5: 800, 60: 450, 300: 260 }, 190, 62, 0);
    const ins = insights({ dims, climbVsFlat: 1.3, decouplingMedian: 7, surgesPerRaceHour: null, finishRatio: null, vo2: null });
    expect(ins.some((i) => i.kind === "strength")).toBe(true);
    expect(ins.some((i) => i.kind === "weakness")).toBe(true);
    expect(ins.some((i) => i.kind === "improve")).toBe(true);
    expect(bestCurve([d])[60]).toBe(d.curve[60]);
  });
});
