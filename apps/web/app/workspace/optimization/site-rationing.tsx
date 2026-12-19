"use client";

import AllocationMap from "./allocation-map";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Site } from "../../setup/site-config";
import { useBillingSite } from "../use-billing-site";
import RationingView from "./rationing-view";


const time = (stamp: number) => new Date(stamp * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" });
const n = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
type RecordOfAllocation = {
  has_comparison?: boolean; id: string; start: number; end: number; capacity_kw: number; peak_kw: number; original_peak_kw?: number;
  moves: { source_name: string; destination_name: string; start: number; end: number; delay: number; people: number }[];
};
type Rule = { priority: number; people: number; max_delay_min: number; destinations: string[] };
type Metrics = { peak_kw: number; energy_kwh: number; cost_inr: number };
type Move = { source: string; destination: string; start: number; end: number; delay: number; people: number };
type Curves = Record<string, number[]>;
export type Plan = {
  feasible: boolean | null; reason?: string; minimum_service_kw?: number; shortfall_kw?: number; proposal_id?: string; start: number;
  protected_peak_kw: number; protected_rooms: string[]; capacity_kw: number; duration_min: number;
  baseline: Metrics; proposed?: Metrics; schedule?: Move[]; work_minutes?: number; standby_rooms: Curves; baseline_rooms: Curves; proposed_rooms?: Curves;
};

export default function SiteRationing({ scope, cut }: { scope?: string; cut?: string }) {
  const { site, token, userId, pending, error } = useBillingSite();
  if (cut || scope === "demo" || (!pending && !userId && scope !== "site")) return <RationingView cutId={cut} />;
  if (pending) return <main><p role="status">Loading site…</p></main>;
  if (!site || !token) return <main><h1>Power rationing</h1><p>{error || "Open a configured site to plan its supply cut."}</p><Link href={userId ? "/setup" : "/auth"}>{userId ? "Set up site" : "Sign in"}</Link></main>;
  return <Planner key={userId} site={site} token={token} />;
}

function Planner({ site, token }: { site: Site; token: string }) {
  const [history, setHistory] = useState<RecordOfAllocation[]>([]);
  const [start, setStart] = useState(0);
  const [first, setFirst] = useState(0);
  const [clockRefresh, refresh] = useState(0);
  const [capacity, setCapacity] = useState("");
  const [duration, setDuration] = useState(60);
  const [flexible, setFlexible] = useState<Record<string, Rule>>({});
  const [seats, setSeats] = useState<Record<string, number>>({});
  const [plan, setPlan] = useState<Plan>();
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/site/run?view=supply-plan", { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal, cache: "no-store" })
      .then(async res => { const body = await res.json(); if (!res.ok) throw Error(body.message); return body; })
      .then(body => {
        if (controller.signal.aborted) return;
        setHistory(body.allocations);
        const next = (Math.floor(Date.parse(body.virtual_ts) / 300000) + 1) * 300;
        setFirst(next); setStart(next);
      }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [token, clockRefresh]);
  function updateRoom(id: string, rule?: Rule) {
    const next = { ...flexible };
    if (rule) next[id] = rule; else delete next[id];
    setFlexible(next);
  }
  async function submit(apply: boolean) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/site/run?view=supply-plan", { method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ start, duration_min: duration, capacity_kw: Number(capacity), flexible, seats,
          proposal_id: apply ? plan?.proposal_id : null }) });
      const body = await response.json();
      if (!response.ok) throw Error(body.message);
      if (apply) {
        setApproved(true);
        if (body.allocation) setHistory(previous => [...previous.filter(a => a.id !== body.id), body.allocation]);
      } else setPlan(body);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not calculate allocation."); setPlan(undefined); }
    finally { setBusy(false); }
  }

  return <main id="main-content"><div className="plan-source"><div><strong>{site.name}</strong>
    <p>Plan a temporary supply limit against the simulation clock. Normal supply resumes when the cut ends.</p></div>
    <Link href="/workspace/optimization?view=rationing&scope=demo">Campus exercise</Link></div>
    {history.length > 0 && <section aria-label="Allocation history"><h2>Approved allocations</h2>
      {history.slice().reverse().map(a => <details key={a.id}><summary>{time(a.start)} IST · {n.format(a.capacity_kw)} kW limit</summary>
        <p>Cut ends {time(a.end)} IST · Approved peak {n.format(a.peak_kw)} kW{a.original_peak_kw != null && <> · Original peak {n.format(a.original_peak_kw)} kW</>}</p>
        <ul>{a.moves.filter(m => m.source_name !== m.destination_name || m.delay).map(m => <li key={m.source_name + m.start}>{m.source_name} → {m.destination_name} · {time(m.start + m.delay)}–{time(m.end + m.delay)} IST · {m.people} people</li>)}</ul>
        {a.has_comparison && <Link href={allocationUrl(a.id)}>Inspect approved window in Twin</Link>}
      </details>)}</section>}
    <div className="allocation-work"><form className="site-supply-form" onChange={() => { setPlan(undefined); setError(""); }} onSubmit={e => { e.preventDefault(); void submit(false); }}>
      <h2>Constraints</h2><fieldset disabled={busy || approved}><legend>Time window</legend>
        <label>Start (IST) <select required value={start} onChange={e => setStart(Number(e.target.value))}>
          {first > 0 && Array.from({ length: 288 }, (_, i) => first + i * 300).map(t => <option key={t} value={t}>{time(t)}</option>)}</select></label>
        <button type="button" onClick={() => { setPlan(undefined); setFirst(0); setStart(0); setError(""); refresh(v => v + 1); }}>Refresh clock</button>
        <label>Duration (minutes) <input type="number" required min="5" max="360" step="5" value={duration} onChange={e => setDuration(Number(e.target.value))} /></label>
        <label>Available power (kW) <input type="number" min="0" max="1000000" step="any" required value={capacity} onChange={e => setCapacity(e.target.value)} /></label>
      </fieldset>
      <fieldset disabled={busy || approved}><legend>Room constraints</legend>
        <p>Standby, existing commitments and unselected work stay protected. For relocation, enter the destination’s available seats and authorize it for the activity. It must have every active equipment group configured in the source room.</p>
        {site.rooms.map(r => { const rule = flexible[r.id]; return <details key={r.id}><summary>{r.name} · {rule ? "Flexible · Priority " + rule.priority : "Protected"}</summary>
          <p>Operating equipment: {r.equipment.filter(e => e.additional_kw > 0).map(e => e.name).join(", ") || "standby only"}</p>
          <label>Available seats in {r.name} <input type="number" required min="0" max="10000" value={seats[r.id] ?? 0}
            onChange={e => setSeats({ ...seats, [r.id]: Number(e.target.value) })} /></label>
          <label><input type="checkbox" checked={!!rule} onChange={e => updateRoom(r.id, e.target.checked ? { priority: 3, people: 1, max_delay_min: 0, destinations: [] } : undefined)} /> Allow rescheduling {r.name}</label>
          {rule && <div><label>Scheduling priority for {r.name} <select value={rule.priority} onChange={e => updateRoom(r.id, { ...rule, priority: Number(e.target.value) })}>
            {[1,2,3,4,5].map(p => <option key={p} value={p}>{p}{p === 1 ? " (highest)" : p === 5 ? " (lowest)" : ""}</option>)}</select></label>
            <label>People in {r.name} activity <input type="number" min="1" max="10000" required value={rule.people} onChange={e => updateRoom(r.id, { ...rule, people: Number(e.target.value) })} /></label>
            <label>Maximum finish delay for {r.name} (minutes) <input type="number" min="0" max="360" step="5" required value={rule.max_delay_min} onChange={e => updateRoom(r.id, { ...rule, max_delay_min: Number(e.target.value) })} /></label>
            {site.rooms.filter(d => d.id !== r.id).map(d => <label key={d.id}><input type="checkbox" checked={rule.destinations.includes(d.id)}
              onChange={e => updateRoom(r.id, { ...rule, destinations: e.target.checked ? [...rule.destinations, d.id] : rule.destinations.filter(id => id !== d.id) })} /> Allow {r.name} to move to {d.name}</label>)}</div>}
        </details>; })}
      </fieldset>
      <button className="primary" disabled={busy || approved || !first}>Preview allocation</button>
    </form>
    <div className="allocation-result">{!plan && <><h2>Proposed allocation</h2><p>Preview the allocation to compare room demand and check the available power limit.</p></>}
    {busy && <p role="status">Checking allocation…</p>}{error && <p role="alert">{error}</p>}
    {plan && <Comparison rooms={site.rooms} plan={plan} approved={approved} />}
    {plan?.feasible && (approved ? <p role="status">Allocation approved. <Link href={allocationUrl(plan.proposal_id!)}>Open approved window in Twin</Link></p>
      : <><button className="primary" disabled={busy} onClick={() => void submit(true)}>Approve allocation</button>{" "}<button disabled={busy} onClick={() => setPlan(undefined)}>Discard preview</button></>)}
    {approved && <button onClick={() => { setPlan(undefined); setApproved(false); setFirst(0); refresh(v => v + 1); }}>Plan another cut</button>}
  </div></div></main>;
}

function allocationUrl(id: string) {
  return "/workspace/twin?view=allocation&allocation=" + encodeURIComponent(id);
}

export type ComparisonRoom = Pick<Site["rooms"][number], "id" | "name" | "footprint">;
export function Comparison({ rooms, plan, approved = false }: { rooms: ComparisonRoom[]; plan: Plan; approved?: boolean }) {
  const moves = (plan.schedule ?? []).filter(m => m.source !== m.destination || m.delay > 0);
  const firstMove = moves.reduce((first, m) => Math.min(first, m.start), Infinity);
  const [index, setIndex] = useState(Number.isFinite(firstMove) ? (firstMove - plan.start) / 300 : 0);
  const [focusedMove, focusMove] = useState<Move>();
  const [selected, setSelected] = useState("");
  const name = (id: string) => rooms.find(r => r.id === id)?.name ?? id;
  const points = Object.values(plan.baseline_rooms)[0].length;
  const slot = Math.min(index, points - 1);

  const at = plan.start + slot * 300;
  function relocationEdges(proposed:boolean) {
    const edges:Record<string,string>={};
    for (const m of plan.schedule ?? []) {
      const original = at - (proposed ? m.delay : 0);
      if(m.source !== m.destination && original >= m.start && original < m.end)
        edges[proposed ? m.destination : m.source] = proposed ? "#63c9ff" : "#ffb760";
    }
    return edges;
  }
  return <section aria-label="Allocation comparison"><h2>{approved ? "Approved allocation" : "Proposed allocation"}</h2><span className="case-badge">{plan.feasible ? "Feasible" : plan.feasible === false ? "Allocation infeasible" : "Search incomplete"}</span><dl className="metrics"><div><dt>Original peak</dt><dd>{n.format(plan.baseline.peak_kw)} kW</dd></div><div><dt>{approved ? "Approved" : "Proposed"} peak</dt><dd>{plan.proposed?n.format(plan.proposed.peak_kw)+" kW":"—"}</dd></div><div><dt>Available limit</dt><dd>{n.format(plan.capacity_kw)} kW</dd></div>{plan.proposed && <div><dt>Minimum spare power during cut</dt><dd>{n.format(Math.max(0,plan.capacity_kw-plan.proposed.peak_kw))} kW</dd></div>}</dl>
    <p>Protected peak {n.format(plan.protected_peak_kw)} kW · Available {n.format(plan.capacity_kw)} kW. Standby in every room and existing commitments are reserved. Rooms with protected work: {plan.protected_rooms.join(", ") || "standby only"}.</p>
    {plan.reason && <p>{plan.reason} {plan.minimum_service_kw !== undefined && <>Minimum supply to serve all work: {n.format(plan.minimum_service_kw)} kW. </>}{plan.shortfall_kw !== undefined && <>Shortfall {n.format(plan.shortfall_kw)} kW.</>}</p>}
    {plan.proposed && <>
      <p>{moves.length ? moves.length + " scheduled change" + (moves.length === 1 ? "" : "s") : "No changes needed. The original schedule already fits the limit."}</p>
      <label>Compare interval　<input type="range" min="0" max={points - 1} value={slot} onChange={e=>setIndex(Number(e.target.value))}/>　{time(at)} IST</label>
      <div className="allocation-pair">{[plan.baseline_rooms,plan.proposed_rooms!].map((series,i)=>{
        const marked=relocationEdges(Boolean(i));
        return <AllocationMap key={i} title={i ? (approved ? "Approved" : "Proposed") : "Original schedule"} selected={focusedMove ? (i ? focusedMove.destination : focusedMove.source) : selected} choose={id => { focusMove(undefined); setSelected(id); }}
          rooms={rooms.map(r=>({...r,kw:series[r.id][slot],active:series[r.id][slot] > plan.standby_rooms[r.id][slot]+1e-8,changed:Boolean(marked[r.id]) || Math.abs(plan.proposed_rooms![r.id][slot]-plan.baseline_rooms[r.id][slot])>1e-8}))}/>;
      })}</div><small>Olive · active　 Amber · relocated or changed　 Sand · standby only</small>
      <details><summary>Allocation totals</summary><table><caption>Simulated allocation impact</caption><thead><tr><th>Metric</th><th>Original</th><th>Proposed</th></tr></thead><tbody>
      <tr><th>Peak during cut (kW)</th><td>{n.format(plan.baseline.peak_kw)}</td><td>{n.format(plan.proposed.peak_kw)}</td></tr>
      <tr><th>Energy through finish deadline (kWh)</th><td>{n.format(plan.baseline.energy_kwh)}</td><td>{n.format(plan.proposed.energy_kwh)}</td></tr>
      <tr><th>Cost through finish deadline (₹)</th><td>{plan.baseline.cost_inr.toFixed(2)}</td><td>{plan.proposed.cost_inr.toFixed(2)}</td></tr></tbody></table></details>
      <p>All {plan.work_minutes} flexible activity-minutes served by their deadlines.</p>
      {at < plan.start + plan.duration_min*60 ? <p>Spare power at this interval: {n.format(plan.capacity_kw - Object.values(plan.proposed_rooms!).reduce((sum, series) => sum + series[slot], 0))} kW</p> : <p>Supply restored · outside the cut.</p>}
      {!!moves.length && <table><caption>Scheduled changes</caption><thead><tr><th>Origin</th><th>Destination</th><th>Original (IST)</th><th>Proposed (IST)</th><th>People</th></tr></thead><tbody>
        {moves.map(m => <tr key={m.source + m.start}><td>{name(m.source)}<br/><small>{m.source === m.destination ? "Defer" : m.delay ? "Relocate and defer" : "Relocate"}</small></td><td>{name(m.destination)}</td><td><button onClick={() => { focusMove(m); setIndex((m.start-plan.start)/300); }}>{time(m.start)} – {time(m.end)}</button></td><td><button onClick={() => { focusMove(m); setIndex((m.start+m.delay-plan.start)/300); }}>{time(m.start+m.delay)} – {time(m.end+m.delay)}</button></td><td>{m.people}</td></tr>)}</tbody></table>}
      </>}
  </section>;
}
