import { after } from "next/server";
import type { Session } from "./session";
import { loadHistory, type HistoryContext } from "./history";
import { cacheConfigured, getDerived, syncRunning } from "./cache";
import { modelHash, type RideDerived } from "./analytics/derived";
import type { RiderModel } from "./analytics/types";
import { syncRides } from "./sync";
import { getKindOverrides } from "./kinds";
import { classify, type KindSource, type RideKind } from "./analytics/performance";
import type { RideRecord } from "./analytics/rides";

export function physics(m: RiderModel & { sources?: unknown }): RiderModel {
  return { riderMass: m.riderMass, equipmentMass: m.equipmentMass, cda: m.cda, crr: m.crr, rho: m.rho, eta: m.eta, ftp: m.ftp, lthr: m.lthr };
}

export interface SyncStatus {
  configured: boolean;
  ready: number;
  total: number;
  running: boolean;
}

export interface PerformanceContext extends HistoryContext {
  physics: RiderModel;
  derived: Map<number, RideDerived>;
  status: SyncStatus;
  kinds: Map<number, { kind: RideKind; source: KindSource }>;
  overrides: Record<number, RideKind>;
}

/**
 * History + cached per-ride analysis. If some rides aren't analysed yet, a background sync
 * is scheduled to run after the response is sent (Next.js `after`).
 */
export async function loadPerformance(session: Session, opts: { weather?: boolean } = {}): Promise<PerformanceContext> {
  const ctx = await loadHistory(session, opts);
  const phys = physics(ctx.model);
  const configured = cacheConfigured();
  const eligible = ctx.activities.filter((a) => a.moving_time > 0);
  let derived = new Map<number, RideDerived>();
  let running = false;
  if (configured) {
    [derived, running] = await Promise.all([
      getDerived(session.athleteId, modelHash(phys), eligible.map((a) => a.id)),
      syncRunning(session.athleteId),
    ]);
    if (derived.size < eligible.length && !running) {
      after(() => syncRides(session, phys, ctx.activities).then(() => undefined));
      running = true;
    }
  }
  const overrides = await getKindOverrides();
  const kinds = new Map(ctx.records.map((r: RideRecord) => [r.id, classify(r, derived.get(r.id), phys.ftp, overrides[r.id])]));
  return {
    ...ctx,
    physics: phys,
    derived,
    status: { configured, ready: derived.size, total: eligible.length, running },
    kinds,
    overrides,
  };
}
