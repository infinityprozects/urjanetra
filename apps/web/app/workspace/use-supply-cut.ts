"use client";

import { useEffect, useState } from "react";

export type Allocation = {
  activity: string;
  people: number;
  required_equipment: string;
  room_id: string;
  room_name: string;
  room_capacity: number;
  start_min: number;
  end_min: number;
  deadline_min: number;
  load_kw: number;
};

export type SupplyPlan = {
  capacity_kw: number;
  protected_kw: number;
  protected_loads: { room_name: string; kw: number }[];
  essential_shortfall_kw: number;
  baseline_peak_kw: number;
  baseline: Allocation[];
  baseline_slots_kw: number[];
  restoration_min: number;
} & ({
  feasible: false;
  reason: string;
  minimum_service_peak_kw?: number | null;
} | {
  feasible: true;
  proposed: Allocation[];
  proposed_peak_kw: number;
  completed_during_cut: number;
  proposed_slots_kw: number[];
});

export type SupplyCut = { id: string; starts_at: string; ends_at: string; status: "scheduled" | "active" | "ended"; plan: SupplyPlan };

export const supplyNumber = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
export const supplyTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export function useSupplyCut(cutId?: string, refreshKey = 0) {
  const [result, setResult] = useState<{ cutId?: string; data: SupplyCut | null }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ view: "rationing" });
    if (cutId) query.set("cut", cutId);
    async function load() {
      try {
        const response = await fetch(`/api/demo/run?${query}`, { signal: controller.signal, cache: "no-store" });
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (response.status === 404) setResult({ cutId, data: null });
        else if (response.ok) setResult({ cutId, data: body.cut });
        else throw new Error(body.message ?? "Could not load the supply cut.");
        setError("");
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load the supply cut.");
      }
    }
    void load();
    return () => controller.abort();
  }, [cutId, refreshKey, attempt]);
  return {
    cut: result && result.cutId === cutId ? result.data : undefined,
    error,
    retry: () => { setError(""); setAttempt((value) => value + 1); },
  };
}
