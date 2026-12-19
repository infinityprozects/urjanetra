"use client";

import ModeNav from "./mode-nav";
import HourPlayer from "./hour-player";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../../auth/account";
import type { Forecast } from "./forecast-twin";

const RoomMap = dynamic(() => import("./room-map"), { ssr: false });
const format = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" });
const stamp = (value: string) => dateTime.format(new Date(value));
type Metrics = { peak_kw: number; energy_kwh: number; cost_inr: number };
type Result = {
  proposal_id?: string; rooms_considered?: number; target_peak_kw?: number; meets_target?: boolean; forecast: Forecast; room_id: string; hourly_delta_kw: number[]; baseline: Metrics; proposed: Metrics;
  change: null | { from_start: string; from_end: string; to_start: string; to_end: string; delay_minutes: number };
};

function useTwinResult<T>(endpoint: string, token?: string) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setValue(undefined);
    setError("");
    fetch(endpoint, { headers: token ? { Authorization: `Bearer ${token}` } : undefined, cache: "no-store", signal: abort.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "Could not load the site.");
        if (!abort.signal.aborted) setValue(body);
      }).catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [endpoint, token, attempt]);
  return { value, error, retry: () => setAttempt(a => a + 1) };
}

export default function OptimizedTwin({ source = "site" }: { source?: string }) {
  const { session, error } = useAccount();
  return <main id="main-content">
    <h1>Optimized future</h1>
    <ModeNav mode="optimized" source={source}/>
    {source !== "site" || session ? <Planner key={source === "site" ? session?.user.id : source} source={source} token={source === "site" ? session?.access_token : undefined} /> : error ? <p role="alert">{error}</p>
      : session === undefined ? <p>Checking sign-in…</p> : <p><Link href="/auth">Sign in to compare schedules for your site</Link></p>}
  </main>;
}

function Planner({ token, source }: { token?: string; source: string }) {
  const endpoint = source === "site" ? "/api/site/run" : source === "session" ? "/api/demo/run" : `/api/demo/${source}`;
  const { value, error, retry } = useTwinResult<{ rooms?: { id: string; name: string }[]; snapshot?: { rooms: { id: string; name: string }[] } }>(endpoint, token);
  const [id, select] = useState("");
  const [delay, setDelay] = useState(2);
  const [objective, setObjective] = useState("peak");
  const [target, setTarget] = useState("");
  const [submitted, setSubmitted] = useState<{ query: string; request: number }>();
  function findPlan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams({ view: "optimized-future", max_delay: String(delay), objective });
    if (id) params.set("room_id", id);
    if (objective === "peak" && target !== "") params.set("target_peak_kw", target);
    setSubmitted(previous => ({ query: "?" + params, request: (previous?.request ?? 0) + 1 }));
  }
  if (error) return <p role="alert">{error} <button onClick={retry}>Retry</button></p>;
  if (!value) return <p role="status">Loading site rooms…</p>;
  return <>
    <form className="find-plan" onSubmit={findPlan}>
      <h2>Find a plan</h2>
      <p>Search for one complete operating window to delay in the next 24 hours. The preview keeps standby demand and work duration.</p>
      <div className="find-plan-fields">
        <label>Search rooms <select value={id} onChange={e => { select(e.target.value); setSubmitted(undefined); }}>
          <option value="">All rooms</option>
          {(value.snapshot?.rooms ?? value.rooms ?? []).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select></label>
        <label>Maximum delay <select value={delay} onChange={e => { setDelay(Number(e.target.value)); setSubmitted(undefined); }}>
          {[0,1,2,3,4,5,6].map(h => <option key={h} value={h}>{h} hours</option>)}
        </select></label>
        <label>Optimize for <select value={objective} onChange={e => { setObjective(e.target.value); setSubmitted(undefined); }}>
          <option value="peak">Hourly peak demand</option>
          <option value="cost">Lowest energy cost</option>
        </select></label>
        {objective === "peak" && <label>Hourly peak limit (kW, optional)
          <input type="number" value={target} min={0} max={1000000} step="any"
            onChange={e => { setTarget(e.target.value); setSubmitted(undefined); }} />
        </label>}
      </div>
      <button className="action primary" type="submit">Find plan</button>
    </form>
    {submitted && <Comparison key={submitted.request} endpoint={endpoint + submitted.query}
      query={submitted.query} token={token} source={source} />}

  </>;
}

function Comparison({ endpoint, query, token, source }: {
  endpoint: string; query: string; token?: string; source: string;
}) {
  const { value, error, retry } = useTwinResult<Result>(endpoint, token);
  const [index, setIndex] = useState(0);
  const [building, setBuilding] = useState(true);
  const [inspected, setInspected] = useState("");
  const [saving, setSaving] = useState(false);
  const [approved, setApproved] = useState(false);
  const [failure, setFailure] = useState("");
  async function approve() {
    if (!token || !value?.proposal_id || value.meets_target === false || saving) return;
    setSaving(true);
    setFailure("");
    const options = new URLSearchParams(query);
    try {
      const response = await fetch("/api/site/run?view=optimized-future", {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ proposal_id: value.proposal_id, room_id: value.room_id,
          objective: options.get("objective"), max_delay: Number(options.get("max_delay")), target_peak_kw: value.target_peak_kw }),
      });
      const body = await response.json();
      if (!response.ok || !body.approved) throw new Error(body.message ?? "Approval failed.");
      setApproved(true);
    } catch (e) { setFailure(e instanceof Error ? e.message : "Approval failed."); }
    finally { setSaving(false); }
  }
  if (error) return <p role="alert">{error} <button onClick={retry}>Retry</button></p>;
  if (!value) return <p role="status">Comparing feasible schedules…</p>;
  const {forecast, change, hourly_delta_kw: delta, baseline, proposed, room_id: roomId} = value;
  const hour = forecast.hours[index];
  const movedRoom = forecast.rooms.find(r => r.id === roomId);
  const scale = Math.max(...forecast.hours.flatMap((h,i) => forecast.rooms.map(r =>
    h.rooms_kw[r.id] + (r.id === roomId ? Math.max(0, delta[i]) : 0))));
  return <section>
    <h2>{forecast.site_name} · 24-hour comparison</h2>
    <p>Starting {stamp(forecast.hours[0].starts_at)} IST. Both scenarios use the same normal-operation forecast and the same tariff.</p>
    {value.rooms_considered !== undefined && <p>Searched {value.rooms_considered} {value.rooms_considered === 1 ? "room" : "rooms"}.</p>}
    {value.target_peak_kw !== undefined && <p className="find-plan-result" role="status">
      {value.meets_target
        ? `${change ? "Proposed schedule meets" : "Current schedule already meets"} the ${format.format(value.target_peak_kw)} kW limit.`
        : `The best schedule reaches ${format.format(proposed.peak_kw)} kW, ${format.format(proposed.peak_kw - value.target_peak_kw)} kW above your limit. The search allows one delayed operating window within your maximum delay.`}
    </p>}
    {change ? <p><strong>{movedRoom?.name}</strong>: shift {stamp(change.from_start)}–{stamp(change.from_end)} to {stamp(change.to_start)}–{stamp(change.to_end)} IST ({change.delay_minutes} minutes later).</p>
      : value.meets_target === true ? null : <p>No feasible delay improves the result within these limits.</p>}
    {token && value.meets_target !== false && change && !approved && <button disabled={saving} onClick={approve}>{saving ? "Applying…" : "Approve and apply to simulation"}</button>}
    {failure && <p role="alert">{failure} <button onClick={() => { setFailure(""); retry(); }}>Refresh proposal</button></p>}
    {approved && <p role="status">Schedule applied. <Link href="/workspace/twin?view=live&source=site">View approved shift in live Twin</Link></p>}
    <table><caption>Projected site totals</caption>
      <thead><tr><th>Metric</th><th>Current schedule</th><th>Proposed schedule</th><th>Reduction</th></tr></thead>
      <tbody>{([["Hourly peak (kW)", "peak_kw"], ["Energy (kWh)", "energy_kwh"], ["Energy cost (₹)", "cost_inr"]] as const)
        .map(([name,key]) => <tr key={key}><th>{name}</th><td>{format.format(baseline[key])}</td><td>{format.format(proposed[key])}</td>
          <td>{format.format(Math.abs(baseline[key]-proposed[key]) < .0005 ? 0 : baseline[key]-proposed[key])}</td></tr>)}</tbody>
    </table>
    <HourPlayer label="Comparison hour" index={index} select={setIndex} time={stamp(hour.starts_at)} />
    <p>Hour {index + 1} of 24 · {stamp(hour.starts_at)} IST</p>
    <div className="twin-grid">{["Current schedule", "Proposed schedule"].map((title, side) =>
      <section key={title}><h3>{title}</h3><p>Site average {format.format(hour.total_kw + side * delta[index])} kW</p>
        <RoomMap mode="optimized" source={source} markers={side && Math.abs(delta[index]) > 0.0001 ? { [roomId]: "#dc9b16" } : undefined} building={building} onBuilding={setBuilding} scaleKw={scale} inspected={inspected || roomId} onInspect={setInspected}
          rooms={forecast.rooms.map(r => ({ ...r, power_kw: hour.rooms_kw[r.id] + (r.id === roomId ? side * delta[index] : 0) }))} />
      </section>)}</div>
    <details><summary>Compare all 24 hours</summary><table>
      <thead><tr><th>Hour starting (IST)</th><th>Current (kW)</th><th>Proposed (kW)</th></tr></thead>
      <tbody>{forecast.hours.map((h,i) => <tr key={h.starts_at}><th>{stamp(h.starts_at)}</th><td>{format.format(h.total_kw)}</td>
        <td>{format.format(h.total_kw + delta[i])}</td></tr>)}</tbody></table></details>
  </section>;
}
