"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../../auth/account";
import type { DemoAlert } from "../demo-alert";
import DemandAlerts from "../demand-alerts";
import ForecastAlerts from "../intelligence/forecast-alerts";
import { useDemandForecast } from "../use-demand-forecast";
import SupplyCutControl from "./supply-cut-control";
import ChaosLab from "./chaos-lab";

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
  events?: { id: string; room_name?: string; kind?: "after_hours" | "rising_demand"; starts_at: string; ends_at: string; status: "scheduled" | "active" | "ended" }[];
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

export default function LabView({ demo, chaos }: { demo: boolean; chaos?: boolean }) {
  const { session, error } = useAccount();
  if (!demo && session === undefined && !error) {
    return <main id="main-content"><h1>Simulation Lab</h1><p role="status">Checking sign-in…</p><Link href="/workspace/lab?scope=demo">Open campus demo</Link></main>;
  }
  const siteSession = demo ? null : session;
  const scope = demo ? "&scope=demo" : "";
  return <>
    <nav className="work-tabs" aria-label="Simulation Lab views">
      <Link aria-current={!chaos?"page":undefined} href={"/workspace/lab"+(demo?"?scope=demo":"")}>Live simulation</Link>
      <Link aria-current={chaos?"page":undefined} href={"/workspace/lab?mode=chaos"+scope}>Chaos Mode</Link>
    </nav>
    {chaos ? <ChaosLab key={siteSession?.user.id ?? "demo"} token={siteSession?.access_token} accountId={siteSession?.user.id}/>
      : <LabRun key={siteSession?.user.id ?? "demo"} accessToken={siteSession?.access_token} />}
  </>;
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
  const [scenario,setScenario]=useState<SiteLoadAction["action"]>("after_hours_load");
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
        setError("");
        setReady(true);
        timer = setTimeout(read, 3000);
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Could not read the simulation run.");
          timer=setTimeout(read,5000);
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
      <header className="work-context"><strong>{run?.snapshot.name ?? (accountRun?"My site":"Campus demo")}</strong> · {accountRun?"Simulated site":"Campus simulation"}
        {run && <time>{formatTime.format(new Date(run.snapshot.virtual_ts))} IST</time>}</header><h1>Simulation Lab</h1>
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
          <div className="clock-card"><div className="clock-face"><span id="demo-run">SIMULATION CLOCK</span>
            <strong>{new Date(run.snapshot.virtual_ts).toLocaleTimeString("en-GB",{timeZone:"Asia/Kolkata"})}</strong>
            <span>{new Date(run.snapshot.virtual_ts).toLocaleDateString("en-IN",{dateStyle:"medium",timeZone:"Asia/Kolkata"})} · IST</span></div>
            <div><div className="clock-controls"><b role="status">{run.running?"● Running":"Ⅱ Paused"}</b>
              <button disabled={pending} onClick={()=>void mutate({action:run.running?"pause":"resume"})}>{run.running?"Pause":"Resume"}</button>
              <span>Speed</span>{speeds.map(speed=><button key={speed} disabled={pending} aria-pressed={run.speed===speed} onClick={()=>void mutate({action:"speed",speed})}>{speed}×</button>)}</div>
              <progress aria-label="Elapsed portion of simulated day" max={86400} value={(Date.parse(run.snapshot.virtual_ts)/1000+19800)%86400}/>
              <dl className="metrics"><div><dt>Current load</dt><dd>{formatNumber.format(run.snapshot.totals.power_kw)} kW</dd></div>
              <div><dt>Energy today</dt><dd>{formatNumber.format(run.snapshot.totals.energy_today_kwh)} kWh</dd></div></dl></div></div>
          <div className="lab-columns"><div><h2>Schedule a scenario</h2><div className="scenario">
            {accountRun ? <label>Room<select value={roomId} disabled={pending} onChange={e=>setRoomId(e.target.value)}><option value="">Select room</option>{run.snapshot.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>:<strong>Classroom</strong>}
            {(["after_hours_load","efficiency_drift"] as const).filter(key=>accountRun||key==="after_hours_load").map(key=>
              <label key={key}><input type="radio" checked={scenario===key} onChange={()=>setScenario(key)}/>{key==="efficiency_drift"?"Simulate rising demand":"Schedule after-hours load"}</label>)}
            <small>{scenario==="after_hours_load"?"Starts at the next off-hours window and lasts 30 minutes.":"Develops across six scheduled five-minute readings."}</small>
            <button className="primary" disabled={pending||(accountRun?!roomId:events.some(e=>e.status!=="ended"))} onClick={()=>void mutate(accountRun?{action:scenario,room_id:roomId}:{action:"after_hours_load"})}>Schedule event</button></div></div>
            <div><h2>Event queue</h2>{events.length===0&&<p>No scheduled events.</p>}{events.map(e=><div className="event" key={e.id}><strong>{e.room_name??"Classroom"} · {e.kind==="rising_demand"?"Rising demand":"After-hours load"} · {e.status}</strong><small>Start · {formatTime.format(new Date(e.starts_at))} IST</small><small>End · {formatTime.format(new Date(e.ends_at))} IST</small></div>)}</div></div>
          <p><Link href={`/workspace/investigations?scope=${accountRun?"site":"demo"}`}>Open investigations</Link>　·　<Link href={`/workspace/twin?view=live&source=${accountRun?"site":"session"}`}>View live twin</Link></p>
          <details><summary>Run details</summary><code>{run.id}</code></details>
          {accountRun && accessToken && <><DemandAlerts token={accessToken}/>
            <h3>Observed room incidents</h3>{alerts.length?alerts.map(alert=><p key={alert.id}><strong>{alert.room_name} · {alert.kind==="rising_demand"?"Rising demand":"After-hours demand"}</strong> · {formatNumber.format(alert.observed_avg_kw)} kW <Link href={"/workspace/investigations?scope=site&alert="+encodeURIComponent(alert.id)}>Review evidence</Link></p>):<p>No open room incidents.</p>}</>}
          {!accountRun && <>
            <SupplyCutControl revision={run.revision} virtualTime={run.snapshot.virtual_ts} onSaved={() => setRefresh((value) => value + 1)} />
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
