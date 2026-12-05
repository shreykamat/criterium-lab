"use client";

import { useTransition } from "react";
import { setRideKind } from "@/app/dashboard/actions";

/** Per-ride Racing / Endurance override (stored in a cookie on this device). */
export function KindSelect({ id, value }: { id: number; value: "race" | "endurance" | "auto" }) {
  const [pending, start] = useTransition();
  return (
    <select
      className="kind-select"
      aria-label="Ride type"
      value={value}
      disabled={pending}
      onChange={(e) => start(() => setRideKind(id, e.target.value as "race" | "endurance" | "auto"))}
    >
      <option value="auto">Auto</option>
      <option value="race">Race</option>
      <option value="endurance">Endurance</option>
    </select>
  );
}
