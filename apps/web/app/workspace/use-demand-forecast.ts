"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const limitKey = "urja-demo-demand-limit-kw";
const defaultLimit = 14;
let savedLimit = defaultLimit;

function currentLimit() {
  try {
    const item = localStorage.getItem(limitKey);
    const value = Number(item);
    return value > 0 && value <= 10000 ? value : savedLimit;
  } catch {
    return savedLimit;
  }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(limitKey, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(limitKey, callback);
  };
}

function setLimit(kw: number) {
  savedLimit = kw;
  try { localStorage.setItem(limitKey, String(kw)); } catch {}
  window.dispatchEvent(new Event(limitKey));
}

type Hour = { starts_at: string; ends_at: string; predicted_kw: number; baseline_kw: number };
type Scores = { mae_kw: number; rmse_kw: number; wape_pct: number | null };

export type DemandForecast = {
  site_name: string;
  limit_kw: number;
  history_cutoff_ts: string;
  hours: Hour[];
  peak: Hour;
  alerts: { id: string; starts_at: string; ends_at: string; peak_kw: number }[];
  evaluation: {
    train_hours: number;
    test_hours: number;
    test_starts_at: string;
    test_ends_at: string;
    model: Scores;
    baseline: Scores;
  };
};

export function useDemandForecast(active = true, clockHour = "", pollMs = 0) {
  const limit = useSyncExternalStore(subscribe, currentLimit, () => defaultLimit);
  const [forecast, setForecast] = useState<DemandForecast>();
  const [noRun, setNoRun] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await fetch(`/api/demo/run?view=forecast&limit_kw=${limit}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (response.status === 404) {
          setForecast(undefined);
          setNoRun(true);
        } else if (response.ok) {
          setForecast(body);
          setNoRun(false);
        } else {
          throw new Error(body.message ?? "Could not load the demand forecast.");
        }
        setError("");
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Could not load the demand forecast.");
        }
      } finally {
        if (pollMs && !controller.signal.aborted) timer = setTimeout(load, pollMs);
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [active, clockHour, limit, pollMs, attempt]);

  return {
    forecast: active && forecast?.limit_kw === limit ? forecast : undefined,
    noRun: active && noRun,
    error: active ? error : "",
    limit,
    setLimit,
    retry: () => { setError(""); setAttempt((value) => value + 1); },
  };
}
