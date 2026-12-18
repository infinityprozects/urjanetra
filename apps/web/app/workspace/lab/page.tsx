"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { DemoAlert } from "../demo-alert";
import ForecastAlerts from "../intelligence/forecast-alerts";
import { useDemandForecast } from "../use-demand-forecast";
import SupplyCutControl from "./supply-cut-control";

const speeds = [1, 10, 60, 1440];
const formatTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Kolkata",
});
const formatNumber = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

type DemoRun = {
  id: string;
  revision: number;
  speed: number;
  running: boolean;
  events: { id: string; starts_at: string; ends_at: string; status: "scheduled" | "active" | "ended" }[];
  alerts: DemoAlert[];
  snapshot: {
    name: string;
    virtual_ts: string;
    totals: { power_kw: number; energy_today_kwh: number };
  };
};
type RunAction = { action: "pause" | "resume" | "after_hours_load" } | { action: "speed"; speed: number };

export default function Lab() {
  const [run, setRun] = useState<DemoRun | null>(null);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const clockHour = run ? String(Math.floor((Date.parse(run.snapshot.virtual_ts) + 19800000) / 3600000)) : "";
  const { forecast, error: forecastError, retry: retryForecast } = useDemandForecast(Boolean(run), clockHour);

  function accept(next: DemoRun) {
    setRun((current) => {
      if (current?.id === next.id &&
          (current.revision > next.revision ||
            (current.revision === next.revision && Date.parse(current.snapshot.virtual_ts) > Date.parse(next.snapshot.virtual_ts)))) {
        return current;
      }
      return next;
    });
  }

  useEffect(() => {
    if (pending) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const response = await fetch("/api/demo/run", { signal: controller.signal, cache: "no-store" });
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (response.status === 404) {
          setRun(null);
          setReady(true);
          return;
        }
        if (!response.ok) throw new Error(body.message);
        accept(body);
        setReady(true);
        timer = setTimeout(read, 3000);
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Could not read the demo run.");
        }
      }
    }

    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [pending, refresh]);

  async function mutate(action?: RunAction) {
    if (pending || (action && !run)) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/demo/run", {
        method: action ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "X-Urja-Demo": "1" },
        body: action && run ? JSON.stringify({ ...action, revision: run.revision }) : undefined,
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      accept(body);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update the demo run.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main id="main-content">
      <h1>Simulation Lab</h1>
      {error && (
        <p role="alert">
          {error}{" "}
          <button onClick={() => { setError(""); setRefresh((value) => value + 1); }}>Retry reading</button>
        </p>
      )}
      {!ready && !error && <p role="status">Checking for your demo run…</p>}
      {ready && !run && (
        <>
          <p>Start a simulated campus run for this browser session.</p>
          <button disabled={pending} onClick={() => void mutate()}>{pending ? "Starting…" : "Start demo run"}</button>
        </>
      )}
      {run && (
        <section aria-labelledby="demo-run">
          <h2 id="demo-run">{run.snapshot.name}</h2>
          <p>Run <code>{run.id}</code></p>
          <p>Simulated time · {formatTime.format(new Date(run.snapshot.virtual_ts))} IST</p>
          <p role="status">{run.running ? "Running" : "Paused"} at {run.speed}×</p>
          <button disabled={pending} onClick={() => void mutate({ action: run.running ? "pause" : "resume" })}>
            {run.running ? "Pause" : "Resume"}
          </button>{" "}
          <label>Speed{" "}
            <select disabled={pending} value={run.speed} onChange={(event) => void mutate({ action: "speed", speed: Number(event.target.value) })}>
              {speeds.map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
            </select>
          </label>
          <dl className="metrics">
            <div><dt>Current load</dt><dd>{formatNumber.format(run.snapshot.totals.power_kw)} kW</dd></div>
            <div><dt>Energy today</dt><dd>{formatNumber.format(run.snapshot.totals.energy_today_kwh)} kWh</dd></div>
          </dl>
          <SupplyCutControl revision={run.revision} virtualTime={run.snapshot.virtual_ts} onSaved={() => setRefresh((value) => value + 1)} />
          <h3>After-hours load</h3>
          <p>Add a 30-minute load to the classroom at its next unscheduled window. Use 1440× to reach it sooner.</p>
          <button
            disabled={pending || run.events.some((event) => event.status !== "ended")}
            onClick={() => void mutate({ action: "after_hours_load" })}
          >Schedule after-hours load</button>
          {run.events.length > 0 && (
            <ul>
              {run.events.map((event) => (
                <li key={event.id}>
                  {event.status === "scheduled" ? "Scheduled" : event.status === "active" ? "Active" : "Ended"}
                  {" · "}{formatTime.format(new Date(event.starts_at))} IST to {formatTime.format(new Date(event.ends_at))} IST
                </li>
              ))}
            </ul>
          )}
          <h3>Meter alerts</h3>
          {run.alerts.length === 0 && <p>No sustained after-hours load in the last 24 simulated hours.</p>}
          <div aria-live="polite">
            {run.alerts.map((alert) => (
              <p key={alert.id}>
                <strong>After-hours demand in {alert.room_name}.</strong>{" "}
                Observed {formatNumber.format(alert.observed_avg_kw)} kW on average over {alert.duration_min} minutes,
                above the {formatNumber.format(alert.threshold_kw)} kW alert threshold.
                {" Detected "}{formatTime.format(new Date(alert.detected_ts))} IST.
                {" "}<Link href={{ pathname: "/workspace/investigations", query: { alert: alert.id } }}>Investigate alert</Link>
              </p>
            ))}
          </div>
          <h3>Predicted demand alerts</h3>
          {forecast && <ForecastAlerts forecast={forecast} fromLab />}
          {forecastError && <p role="alert">{forecastError} <button onClick={retryForecast}>Retry forecast</button></p>}
          {!forecast && !forecastError && <p role="status">Checking the next 24 hours…</p>}
          <p><Link href="/workspace/intelligence">Open Energy Intelligence</Link></p>
        </section>
      )}
    </main>
  );
}
