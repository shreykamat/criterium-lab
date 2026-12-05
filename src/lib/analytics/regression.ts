/** Small, dependency-free (weighted) least squares with prediction intervals. */

export interface FitResult {
  /** Coefficients, intercept first */
  beta: number[];
  /** Feature names, "intercept" first */
  names: string[];
  /** Residual standard deviation (weighted), same units as y */
  sigma: number;
  /** Standard errors of coefficients */
  se: number[];
  r2: number;
  rmse: number;
  n: number;
  /** (XᵀWX)⁻¹ — needed for prediction intervals */
  covUnscaled: number[][];
}

export function invert(m: number[][]): number[][] | null {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[piv][c])) piv = r;
    if (Math.abs(a[piv][c]) < 1e-12) return null;
    [a[c], a[piv]] = [a[piv], a[c]];
    const d = a[c][c];
    for (let k = 0; k < 2 * n; k++) a[c][k] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c];
      if (f === 0) continue;
      for (let k = 0; k < 2 * n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((row) => row.slice(n));
}

/**
 * Fit y = β₀ + Σ βᵢ·xᵢ by weighted least squares.
 * `rows` are feature vectors WITHOUT the intercept. Weights are normalised to mean 1.
 */
export function fitOLS(
  rows: number[][],
  y: number[],
  names: string[],
  weights?: number[],
): FitResult | null {
  const n = rows.length;
  const p = (rows[0]?.length ?? 0) + 1;
  if (n < p + 3) return null;
  const wRaw = weights ?? Array(n).fill(1);
  const wMean = wRaw.reduce((a, b) => a + b, 0) / n;
  const w = wRaw.map((x) => x / wMean);
  const X = rows.map((r) => [1, ...r]);

  const xtx = Array.from({ length: p }, () => Array(p).fill(0));
  const xty = Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < p; a++) {
      xty[a] += w[i] * X[i][a] * y[i];
      for (let b = 0; b < p; b++) xtx[a][b] += w[i] * X[i][a] * X[i][b];
    }
  }
  const inv = invert(xtx);
  if (!inv) return null;
  const beta = inv.map((row) => row.reduce((s, v, j) => s + v * xty[j], 0));

  let sse = 0;
  let sseUnweighted = 0;
  let yMean = 0;
  for (let i = 0; i < n; i++) yMean += (w[i] * y[i]) / n;
  let sst = 0;
  for (let i = 0; i < n; i++) {
    const yhat = X[i].reduce((s, v, j) => s + v * beta[j], 0);
    const r = y[i] - yhat;
    sse += w[i] * r * r;
    sseUnweighted += r * r;
    sst += w[i] * (y[i] - yMean) ** 2;
  }
  const sigma = Math.sqrt(sse / (n - p));
  return {
    beta,
    names: ["intercept", ...names],
    sigma,
    se: inv.map((row, j) => Math.sqrt(Math.max(0, row[j])) * sigma),
    r2: sst > 0 ? 1 - sse / sst : 0,
    rmse: Math.sqrt(sseUnweighted / n),
    n,
    covUnscaled: inv,
  };
}

export interface Prediction {
  mean: number;
  /** Standard deviation of a NEW observation at x (residual + parameter uncertainty) */
  sd: number;
}

export function predict(fit: FitResult, x: number[]): Prediction {
  const x0 = [1, ...x];
  const mean = x0.reduce((s, v, j) => s + v * fit.beta[j], 0);
  let q = 0;
  for (let a = 0; a < x0.length; a++)
    for (let b = 0; b < x0.length; b++) q += x0[a] * fit.covUnscaled[a][b] * x0[b];
  return { mean, sd: fit.sigma * Math.sqrt(1 + Math.max(0, q)) };
}
