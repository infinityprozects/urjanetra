"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Site } from "../../setup/site-config";
import { useBillingSite } from "../use-billing-site";
import RationingView from "./rationing-view";

const RoomMap = dynamic(() => import("../twin/room-map"), { ssr: false });
const time = (stamp: number) => new Date(stamp * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" });
const n = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
type RecordOfAllocation = {
  id: string; start: number; end: number; capacity_kw: number; peak_kw: number; original_peak_kw?: number;
  moves: { source_name: string; destination_name: string; start: number; end: number; delay: number; people: number }[];
};
type Rule = { priority: number; people: number; max_delay_min: number; destinations: string[] };
type Metrics = { peak_kw: number; energy_kwh: number; cost_inr: number };
type Move = { source: string; destination: string; start: number; end: number; delay: number; people: number };
type Curves = Record<string, number[]>;
type Plan = {
  feasible: boolean | null; reason?: string; minimum_service_kw?: number; shortfall_kw?: number; proposal_id?: string; start: number;
  protected_peak_kw: number; protected_rooms: string[]; capacity_kw: number; duration_min: number;
  baseline: Metrics; proposed?: Metrics; schedule?: Move[]; work_minutes?: number; baseline_rooms: Curves; proposed_rooms?: Curves;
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

  return <main id="main-content"><div className="page-heading"><div><h1>Power rationing and relocation</h1>
    <p>{site.name} · Plan a temporary supply limit against the simulation clock. Normal supply resumes when the cut ends.</p></div>
    <Link href="/workspace/optimization?view=rationing&scope=demo">Campus exercise</Link></div>
    {history.length > 0 && <section aria-label="Allocation history"><h2>Approved allocations</h2>
      {history.slice().reverse().map(a => <details key={a.id}><summary>{time(a.start)} IST · {n.format(a.capacity_kw)} kW limit</summary>
        <p>Cut ends {time(a.end)} IST · Approved peak {n.format(a.peak_kw)} kW{a.original_peak_kw != null && <> · Original peak {n.format(a.original_peak_kw)} kW</>}</p>
        <ul>{a.moves.map(m => <li key={m.source_name + m.start}>{m.source_name} → {m.destination_name} · {time(m.start + m.delay)}–{time(m.end + m.delay)} IST · {m.people} people</li>)}</ul>
        <Link href="/workspace/twin?view=live&source=site">Inspect current site readings</Link>
      </details>)}</section>}
    <form className="site-supply-form" onChange={() => { setPlan(undefined); setError(""); }} onSubmit={e => { e.preventDefault(); void submit(false); }}>
      <fieldset disabled={busy || approved}><legend>Supply cut</legend>
        <label>Start (IST) <select required value={start} onChange={e => setStart(Number(e.target.value))}>
          {first > 0 && Array.from({ length: 288 }, (_, i) => first + i * 300).map(t => <option key={t} value={t}>{time(t)}</option>)}</select></label>
        <button type="button" onClick={() => { setPlan(undefined); setFirst(0); setStart(0); setError(""); refresh(v => v + 1); }}>Refresh clock</button>
        <label>Duration (minutes) <input type="number" required min="5" max="360" step="5" value={duration} onChange={e => setDuration(Number(e.target.value))} /></label>
        <label>Available power (kW) <input type="number" min="0" max="1000000" step="any" required value={capacity} onChange={e => setCapacity(e.target.value)} /></label>
      </fieldset>
      <fieldset disabled={busy || approved}><legend>Room constraints</legend>
        <p>Standby, existing commitments and unselected work stay protected. For relocation, enter the destination’s available seats and authorize it for the activity. It must have every active equipment group configured in the source room.</p>
        {site.rooms.map(r => { const rule = flexible[r.id]; return <fieldset key={r.id}><legend>{r.name}</legend>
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
        </fieldset>; })}
      </fieldset>
      <button disabled={busy || approved || !first}>Preview allocation</button>
    </form>
    {busy && <p role="status">Checking allocation…</p>}{error && <p role="alert">{error}</p>}
    {plan && <Comparison site={site} plan={plan} />}
    {plan?.feasible && (approved ? <p role="status">Allocation approved. <Link href="/workspace/twin?view=live&source=site">Open live Twin</Link></p>
      : <><button disabled={busy} onClick={() => void submit(true)}>Approve allocation</button>{" "}<button disabled={busy} onClick={() => setPlan(undefined)}>Discard preview</button></>)}
    {approved && <button onClick={() => { setPlan(undefined); setApproved(false); setFirst(0); refresh(v => v + 1); }}>Plan another cut</button>}
  </main>;
}

function Comparison({ site, plan }: { site: Site; plan: Plan }) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState("");
  const name = (id: string) => site.rooms.find(r => r.id === id)?.name ?? id;
  const points = Object.values(plan.baseline_rooms)[0].length;
  const slot = Math.min(index, points - 1);
  const scale = Math.max(...Object.values(plan.baseline_rooms).flat(), ...Object.values(plan.proposed_rooms ?? {}).flat());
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
  return <section aria-label="Allocation comparison"><h2>{plan.feasible ? "Feasible allocation" : plan.feasible === false ? "Allocation infeasible" : "Search incomplete"}</h2>
    <p>Protected peak {n.format(plan.protected_peak_kw)} kW · Available {n.format(plan.capacity_kw)} kW. Protected rooms: {plan.protected_rooms.join(", ") || "standby only"}.</p>
    {plan.reason && <p>{plan.reason} {plan.minimum_service_kw !== undefined && <>Minimum supply to serve all work: {n.format(plan.minimum_service_kw)} kW. </>}{plan.shortfall_kw !== undefined && <>Shortfall {n.format(plan.shortfall_kw)} kW.</>}</p>}
    {plan.proposed && <><table><caption>Simulated allocation impact</caption><thead><tr><th>Metric</th><th>Original</th><th>Proposed</th></tr></thead><tbody>
      <tr><th>Peak during cut (kW)</th><td>{n.format(plan.baseline.peak_kw)}</td><td>{n.format(plan.proposed.peak_kw)}</td></tr>
      <tr><th>Energy through finish deadline (kWh)</th><td>{n.format(plan.baseline.energy_kwh)}</td><td>{n.format(plan.proposed.energy_kwh)}</td></tr>
      <tr><th>Cost through finish deadline (₹)</th><td>{plan.baseline.cost_inr.toFixed(2)}</td><td>{plan.proposed.cost_inr.toFixed(2)}</td></tr></tbody></table>
      <p>All {plan.work_minutes} flexible activity-minutes served by their deadlines.</p>
      {plan.schedule?.length === 0 && <p>The original schedule already fits the limit.</p>}
      {!!plan.schedule?.length && <table><caption>Operational schedule</caption><thead><tr><th>Origin</th><th>Destination</th><th>Original (IST)</th><th>Proposed (IST)</th><th>People</th></tr></thead><tbody>
        {plan.schedule.map(m => <tr key={m.source + m.start}><td>{name(m.source)}</td><td>{name(m.destination)}</td><td>{time(m.start)} – {time(m.end)}</td><td>{time(m.start + m.delay)} – {time(m.end + m.delay)}</td><td>{m.people}</td></tr>)}</tbody></table>}
      {plan.schedule?.some(m=>m.source!==m.destination) && <p>During a relocated activity, amber outlines its original room and blue outlines its destination.</p>}
      <label>Compare interval <input type="range" min="0" max={points - 1} value={slot} onChange={e => setIndex(Number(e.target.value))} /></label> {time(plan.start + slot * 300)} IST
      <div className="comparison-grid">{[plan.baseline_rooms, plan.proposed_rooms!].map((series, i) => <section key={i}><h3>{i ? "Proposed room demand" : "Original room demand"}</h3>
        <RoomMap interval markers={relocationEdges(Boolean(i))} scaleKw={scale} inspected={selected} onInspect={setSelected} rooms={site.rooms.map(r => ({ ...r, power_kw: series[r.id][slot] }))} />
      </section>)}</div></>}
  </section>;
}
