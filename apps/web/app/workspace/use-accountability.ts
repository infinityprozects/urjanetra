"use client";

import { useEffect, useState } from "react";
import type { Comparison } from "./use-comparisons";

export type CorrectiveTask = {
  id: string;
  alert_id: string;
  assignee: string;
  status: "assigned" | "in_progress" | "completed";
  evidence: (Comparison & { rate_inr_per_kwh: number }) | null;
};

export function useAccountability() {
  const [tasks, setTasks] = useState<CorrectiveTask[]>();
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/demo/run?view=accountability", { signal: controller.signal, cache: "no-store" });
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (response.status === 404) setTasks([]);
        else if (response.ok) setTasks(body.tasks);
        else throw new Error(body.message);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load corrective tasks.");
      }
    }
    void load();
    return () => controller.abort();
  }, [version]);
  return { tasks, error, reload: () => { setError(""); setVersion((value) => value + 1); } };
}
