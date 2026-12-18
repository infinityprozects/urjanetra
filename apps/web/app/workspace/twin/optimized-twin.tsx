"use client";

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
  proposal_id?: string; forecast: Forecast; room_id: string; hourly_delta_kw: number[]; baseline: Metrics; proposed: Metrics;
  change: null | { from_start: string; from_end: string; to_start: string; to_end: string; delay_minutes: number };
};

function useSiteResult<T>(query: string, token: string) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setValue(undefined);
    setError("");
    fetch("/api/site/run" + query, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: abort.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "Could not load the site.");
        if (!abort.signal.aborted) setValue(body);
      }).catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [query, token, attempt]);
  return { value, error, retry: () => setAttempt(a => a + 1) };
}

export default function OptimizedTwin() {
  const { session, error } = useAccount();
  return <main id="main-content">
    <h1>Optimized future</h1>
    <Link href="/workspace/twin?view=forecast&source=site">Back to site forecast</Link>
    {session ? <Planner key={session.user.id} token={session.access_token} /> : error ? <p role="alert">{error}</p>
      : session === undefined ? <p>Checking sign-in…</p> : <p><Link href="/auth">Sign in to compare schedules for your site</Link></p>}
  </main>;
}

function Planner({ token }: { token: string }) {
  const { value, error, retry } = useSiteResult<{ snapshot: { rooms: { id: string; name: string }[] } }>("", token);
  const [id, select] = useState("");
  const [delay, setDelay] = useState(2);
  const [objective, setObjective] = useState("peak");
  if (error) return <p role="alert">{error} <button onClick={retry}>Retry</button></p>;
  if (!value) return <p role="status">Loading site rooms…</p>;
  const query = "?" + new URLSearchParams({ view: "optimized-future", room_id: id, max_delay: String(delay), objective });
  return <>
    <p>Choose a room whose scheduled work can start later. This preview moves at most one complete operating window within the forecast day, keeping its duration and standby demand. Approval applies the shift once to this simulation.</p>
    <label>Flexible room <select value={id} onChange={e => select(e.target.value)}>
      <option value="">Choose a room</option>
      {value.snapshot.rooms.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
    </select></label>{" "}
    <label>Maximum delay <select value={delay} onChange={e => setDelay(Number(e.target.value))}>
      {[0,1,2,3,4,5,6].map(h => <option key={h} value={h}>{h} hours</option>)}
    </select></label>{" "}
    <label>Optimize for <select value={objective} onChange={e => setObjective(e.target.value)}>
      <option value="peak">Lowest hourly peak</option><option value="cost">Lowest energy cost</option>
    </select></label>
    {id && <Comparison key={query} query={query} token={token} roomId={id} />}
  </>;
}

function Comparison({ query, token, roomId }: { query: string; token: string; roomId: string }) {
  const { value, error, retry } = useSiteResult<Result>(query, token);
  const [index, setIndex] = useState(0);
  const [building, setBuilding] = useState(false);
  const [inspected, setInspected] = useState(roomId);
  const [saving, setSaving] = useState(false);
  const [approved, setApproved] = useState(false);
  const [failure, setFailure] = useState("");
  async function approve() {
    if (!value?.proposal_id || saving) return;
    setSaving(true);
    setFailure("");
    const options = new URLSearchParams(query);
    try {
      const response = await fetch("/api/site/run?view=optimized-future", {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ proposal_id: value.proposal_id, room_id: roomId,
          objective: options.get("objective"), max_delay: Number(options.get("max_delay")) }),
      });
      const body = await response.json();
      if (!response.ok || !body.approved) throw new Error(body.message ?? "Approval failed.");
      setApproved(true);
    } catch (e) { setFailure(e instanceof Error ? e.message : "Approval failed."); }
    finally { setSaving(false); }
  }
  if (error) return <p role="alert">{error} <button onClick={retry}>Retry</button></p>;
  if (!value) return <p role="status">Comparing feasible schedules…</p>;
  const {forecast, change, hourly_delta_kw: delta, baseline, proposed} = value;
  const hour = forecast.hours[index];
  const movedRoom = forecast.rooms.find(r => r.id === roomId);
  const scale = Math.max(...forecast.hours.flatMap((h,i) => forecast.rooms.map(r =>
    h.rooms_kw[r.id] + (r.id === roomId ? Math.max(0, delta[i]) : 0))));
  return <section>
    <h2>{forecast.site_name} · 24-hour comparison</h2>
    <p>Starting {stamp(forecast.hours[0].starts_at)} IST. Both scenarios use the same normal-operation forecast and saved tariff.</p>
    {change ? <p><strong>{movedRoom?.name}</strong>: shift {stamp(change.from_start)}–{stamp(change.from_end)} to {stamp(change.to_start)}–{stamp(change.to_end)} IST ({change.delay_minutes} minutes later).</p>
      : <p>Keep the current schedule. No feasible delay improves the result within these limits.</p>}
    {change && !approved && <button disabled={saving} onClick={approve}>{saving ? "Applying…" : "Approve and apply to simulation"}</button>}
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
        <RoomMap forecast building={building} onBuilding={setBuilding} scaleKw={scale} inspected={inspected} onInspect={setInspected}
          rooms={forecast.rooms.map(r => ({ ...r, power_kw: hour.rooms_kw[r.id] + (r.id === roomId ? side * delta[index] : 0) }))} />
      </section>)}</div>
    <details><summary>Compare all 24 hours</summary><table>
      <thead><tr><th>Hour starting (IST)</th><th>Current (kW)</th><th>Proposed (kW)</th></tr></thead>
      <tbody>{forecast.hours.map((h,i) => <tr key={h.starts_at}><th>{stamp(h.starts_at)}</th><td>{format.format(h.total_kw)}</td>
        <td>{format.format(h.total_kw + delta[i])}</td></tr>)}</tbody></table></details>
  </section>;
}
