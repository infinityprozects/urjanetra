"use client";

import { useEffect, useState } from "react";

export type Metrics = {
  energy_kwh: number;
  peak_kw: number;
  cost_inr: number;
  above_threshold_minutes: number;
};

export type Comparison = {
  id: string;
  alert_id: string;
  original_run_id: string;
  room_name: string;
  starts_at: string;
  ends_at: string;
  threshold_kw: number;
  standby_kw: number;
  rate_inr_per_kwh: number;
  original: Metrics;
  corrected: Metrics;
  avoided_kwh: number;
  avoided_inr: number;
  readings: { starts_at: string; original_kw: number; corrected_kw: number }[];
};

export function useComparisons() {
  const [comparisons, setComparisons] = useState<Comparison[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/demo/run?comparisons=1", { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (response.status === 404) setComparisons([]);
        else if (response.ok && body.comparisons_ready) setComparisons(body.comparisons);
        else if (response.ok) throw new Error("Apply the demo corrections migration in Supabase to enable comparisons.");
        else throw new Error(body.message);
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Could not load comparisons.");
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  return {
    comparisons,
    error,
    retry: () => { setError(""); setAttempt((value) => value + 1); },
  };
}
