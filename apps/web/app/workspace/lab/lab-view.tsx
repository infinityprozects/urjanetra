"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../../auth/account";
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

type Run = {
  id: string;
  revision: number;
  speed: number;
  running: boolean;
  events?: { id: string; room_name?: string; starts_at: string; ends_at: string; status: "scheduled" | "active" | "ended" }[];
  alerts?: DemoAlert[];
  snapshot: {
    name: string;
    virtual_ts: string;
    rooms: { id: string; name: string }[];
    totals: { power_kw: number; energy_today_kwh: number };
  };
};
type RunAction = { action: "pause" | "resume" | "after_hours_load" } | { action: "speed"; speed: number };
type SiteLoadAction = { action: "after_hours_load" | "efficiency_drift"; room_id: string };

export default function LabView({ demo }: { demo: boolean }) {
  const { session, error } = useAccount();
  if (!demo && session === undefined && !error) {
    return <main id="main-content"><h1>Simulation Lab</h1><p role="status">Checking sign-in…</p><Link href="/workspace/lab?scope=demo">Open campus demo</Link></main>;
  }
  const siteSession = demo ? null : session;
  return <LabRun key={siteSession?.user.id ?? "demo"} accessToken={siteSession?.access_token} />;
}

function LabRun({ accessToken }: { accessToken?: string }) {
  const accountRun = Boolean(accessToken);
  const endpoint = accountRun ? "/api/site/run" : "/api/demo/run";
  const [run, setRun] = useState<Run | null>(null);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [roomId, setRoomId] = useState("");
  const clockHour = run ? String(Math.floor((Date.parse(run.snapshot.virtual_ts) + 19800000) / 3600000)) : "";
  const { forecast, error: forecastError, retry: retryForecast } = useDemandForecast(Boolean(run) && !accountRun, clockHour);
  const events = run?.events ?? [];
  const alerts = run?.alerts ?? [];

  function accept(next: Run) {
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
        const response = await fetch(endpoint, {
          signal: controller.signal, cache: "no-store",
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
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
          setError(failure instanceof Error ? failure.message : "Could not read the simulation run.");
        }
      }
    }

    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [accessToken, endpoint, pending, refresh]);

  async function mutate(action?: RunAction | SiteLoadAction) {
    if (pending || (action && !run)) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: action ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...(accessToken
          ? { Authorization: `Bearer ${accessToken}` } : { "X-Urja-Demo": "1" }) },
        body: action && run ? JSON.stringify({ ...action, revision: run.revision }) : undefined,
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      accept(body);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update the simulation run.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main id="main-content">
      <h1>Simulation Lab</h1>
      {accountRun && <p><Link href="/workspace">Open site Overview</Link> · <Link href="/workspace/lab?scope=demo">Open campus demo</Link></p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button onClick={() => { setError(""); setRefresh((value) => value + 1); }}>Retry reading</button>
        </p>
      )}
      {!ready && !error && <p role="status">{accountRun ? "Loading your site run…" : "Checking for your demo run…"}</p>}
      {ready && !run && accountRun && <p><Link href="/setup">Set up your site</Link> to open its simulation run.</p>}
      {ready && !run && !accountRun && (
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
          {accountRun ? (
            <section aria-labelledby="site-load-title">
              <h3 id="site-load-title">Room load scenarios</h3>
              <p>Add a simulated load for 30 minutes in the room’s next unscheduled window. The alert appears after three completed five-minute readings above standby.</p>
              <form className="forecast-limit-form" onSubmit={(event) => {
                event.preventDefault();
                if (roomId) void mutate({ action: "after_hours_load", room_id: roomId });
              }}>
                <label htmlFor="site-load-room">Room</label>
                <select id="site-load-room" value={roomId} required disabled={pending} onChange={(event) => setRoomId(event.target.value)}>
                  <option value="">Select a room</option>
                  {run.snapshot.rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
                </select>
                <button disabled={!roomId || pending}>Schedule after-hours load</button>
                <button type="button" disabled={!roomId || pending} onClick={() => void mutate({ action: "efficiency_drift", room_id: roomId })}>Simulate rising demand</button>
              </form>
              <p>Rising demand develops across six five-minute readings during scheduled use. Compare it against matching weekly readings in Investigations.</p>
              {events.length > 0 && <ul>{events.map((event) => (
                <li key={event.id}>{event.room_name} · {event.status} · {formatTime.format(new Date(event.starts_at))} IST</li>
              ))}</ul>}
              <p><Link href="/workspace/investigations?scope=site">Open site investigations</Link></p>
            </section>
          ) : <>
            <SupplyCutControl revision={run.revision} virtualTime={run.snapshot.virtual_ts} onSaved={() => setRefresh((value) => value + 1)} />
            <h3>After-hours load</h3>
            <p>Add a 30-minute load to the classroom at its next unscheduled window. Use 1440× to reach it sooner.</p>
            <button
              disabled={pending || events.some((event) => event.status !== "ended")}
              onClick={() => void mutate({ action: "after_hours_load" })}
            >Schedule after-hours load</button>
            {events.length > 0 && (
              <ul>
                {events.map((event) => (
                  <li key={event.id}>
                    {event.status === "scheduled" ? "Scheduled" : event.status === "active" ? "Active" : "Ended"}
                    {" · "}{formatTime.format(new Date(event.starts_at))} IST to {formatTime.format(new Date(event.ends_at))} IST
                  </li>
                ))}
              </ul>
            )}
            <h3>Meter alerts</h3>
            {alerts.length === 0 && <p>No sustained after-hours load in the last 24 simulated hours.</p>}
            <div aria-live="polite">
              {alerts.map((alert) => (
                <p key={alert.id}>
                  <strong>After-hours demand in {alert.room_name}.</strong>{" "}
                  Observed {formatNumber.format(alert.observed_avg_kw)} kW on average over {alert.duration_min} minutes,
                  above the {formatNumber.format(alert.threshold_kw)} kW alert threshold.
                  {" Detected "}{formatTime.format(new Date(alert.detected_ts))} IST.
                  {" "}<Link href={{ pathname: "/workspace/investigations", query: { scope: "demo", alert: alert.id } }}>Investigate alert</Link>
                </p>
              ))}
            </div>
            <h3>Predicted demand alerts</h3>
            {forecast && <ForecastAlerts forecast={forecast} fromLab />}
            {forecastError && <p role="alert">{forecastError} <button onClick={retryForecast}>Retry forecast</button></p>}
            {!forecast && !forecastError && <p role="status">Checking the next 24 hours…</p>}
            <p><Link href="/workspace/intelligence">Open Energy Intelligence</Link></p>
          </>}
        </section>
      )}
    </main>
  );
}
