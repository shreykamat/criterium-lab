/** Rider/equipment model used for virtual power and W/kg. All SI units. */
export interface RiderModel {
  /** Rider body mass, kg */
  riderMass: number;
  /** Bike + kit + bottles, kg */
  equipmentMass: number;
  /** Drag area, m² (hoods ≈ 0.32, drops ≈ 0.28, TT ≈ 0.23) */
  cda: number;
  /** Rolling resistance coefficient (good road tyres ≈ 0.004–0.005) */
  crr: number;
  /** Air density, kg/m³ (sea level 30 °C ≈ 1.16) */
  rho: number;
  /** Drivetrain efficiency */
  eta: number;
  /** Functional threshold power, W */
  ftp: number;
  /** Lactate-threshold HR, bpm (optional; for HR-based TSS + decoupling context) */
  lthr: number | null;
}

export const DEFAULT_MODEL: RiderModel = {
  riderMass: 70,
  equipmentMass: 11.5,
  cda: 0.32,
  crr: 0.005,
  rho: 1.16,
  eta: 0.976,
  ftp: 200,
  lthr: null,
};

/** 1 Hz resampled ride. Arrays share an index; `t` is seconds from start of the moving block. */
export interface Resampled {
  t: number[];
  dist: number[]; // m
  alt: number[]; // m
  v: number[]; // m/s
  grade: number[]; // %
  hr: (number | null)[];
  cad: (number | null)[];
  watts: number[]; // measured or modelled
  /** index where a stop (>gapSec) occurred before this sample */
  breaks: Set<number>;
}

export type PowerSource = "measured" | "modelled";
