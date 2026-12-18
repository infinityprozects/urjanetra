"use client";

import { MemberSelect } from "./technician-work";
import Link from "next/link";
import { useState } from "react";
import type { DemoAlert } from "../demo-alert";

const labels: Record<string, string> = { detected: "Detected", investigating: "Investigating", assigned: "Assigned", applied: "Action applied", verified: "Verified and closed", inconclusive: "Inconclusive" };
const time = (stamp: string) => new Date(stamp).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export function caseName(kind?: string) { return kind === "rising_demand" ? "Rising operating demand" : "After-hours demand"; }
export type CaseSummary = { id: string; kind: string; room_name: string; detected_ts: string; severity: string; excess_kwh: number; excess_inr: number; status: string; assignee: string; previous_id?: string };
type Entry = { activity?: string; actor_id?: string; status: string; assignee: string; finding: string; hypothesis?: string; note: string; virtual_ts: string; recorded_at: string; simulated_kwh?: number; simulated_inr?: number };
export type Workflow = { status: string; version: number; assignee: string; next: string[]; history: Entry[] };
export type Detail = DemoAlert & CaseSummary & { workflow: Workflow };
const caseLink = (id: string) => `/workspace/investigations?scope=site&alert=${encodeURIComponent(id)}`;

export function CaseQueue({ cases }: { cases: CaseSummary[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const visible = cases.filter(c => {
    const closed = ["inconclusive", "verified"].includes(c.status);
    return (filter === "all" || (filter === "history") === closed) &&
      [c.room_name, caseName(c.kind), c.assignee, c.severity, labels[c.status]].join(" ").toLowerCase().includes(query.trim().toLowerCase());
  });
  return <section className="case-queue" aria-label="Case queue"><h2>Case queue</h2>
    <label>Show cases <select value={filter} onChange={e => setFilter(e.target.value)}>
      <option value="active">Active</option><option value="history">Closed and inconclusive</option><option value="all">All cases</option>
    </select></label>{" "}<label>Search cases <input type="search" value={query} placeholder="Room, technician or status" onChange={e => setQuery(e.target.value)} /></label>
    {visible.length ? <table><caption>Site incidents · IST</caption><thead><tr><th>Incident</th><th>Detected</th><th>Severity</th><th>Estimated excess</th><th>Status</th><th>Technician</th></tr></thead>
      <tbody>{visible.map(c => <tr key={c.id}><th><Link href={caseLink(c.id)}>{caseName(c.kind)} in {c.room_name}</Link>{c.previous_id && " · Recurrence"}</th>
        <td>{time(c.detected_ts)}</td><td>{c.severity}</td><td>₹{c.excess_inr.toFixed(2)}</td><td>{labels[c.status]}</td><td>{c.assignee || "Unassigned"}</td></tr>)}</tbody></table>
      : <p>{cases.length ? "No cases match these filters." : "No incidents detected yet."}</p>}
    <Link href="/workspace/lab">Open Simulation Lab</Link></section>;
}

export function CaseWorkflow({ item, token, reload, updated, replaySaved }: { item: Detail; token: string; reload: () => void; updated: (workflow: Workflow) => void; replaySaved: boolean }) {
  const w = item.workflow;
  const [status, setStatus] = useState(w.next[0]);
  const [note, setNote] = useState("");
  const [accountId,setAccountId] = useState("");
  const [person, setPerson] = useState(w.assignee);
  const [hypothesis, setHypothesis] = useState("other");
  const hypothesisName = (key?: string) => key === "primary" ? item.investigation.causes[0].title : key === "alternative" ? item.investigation.causes[1].title : "Other or undetermined";
  const [finding, setFinding] = useState("unknown");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/site/run?view=cases", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ case_id: item.id, version: w.version, status, note, assignee: person, account_id: accountId || null, finding, hypothesis }) });
      const body = await response.json();
      if (!response.ok) throw Error(body.message);
      updated(body);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update the case."); setBusy(false); }
  }
  const needsReplay = status === "applied" || status === "verified";
  return <section aria-label="Case management"><h2>Case management</h2>
    <p><strong>{labels[w.status]}</strong> · {w.assignee || "Unassigned"} · {item.severity} severity</p>
    <p>Estimated excess in the evidence window: {item.excess_kwh.toFixed(2)} kWh · ₹{item.excess_inr.toFixed(2)} at the recorded tariff. High severity means at least half the observed energy exceeded the reference.</p>
    {item.previous_id && <p><Link href={caseLink(item.previous_id)}>Open previous occurrence in this room</Link></p>}
    <h3>Case history</h3><ol><li>Detected · {time(item.detected_ts)} IST</li>{w.history.map((e, i) => <li key={i}>
      <strong>{e.activity ? (e.activity === "submitted" ? "Technician findings submitted" : "Technician working") : labels[e.status]}</strong> · {time(e.virtual_ts)} IST · {e.assignee || "Site operator"} · {hypothesisName(e.hypothesis)} · Finding: {e.finding.replace("_", " ")}
      <p>{e.note}</p>{e.simulated_kwh !== undefined && <p>Matched replay: {e.simulated_kwh.toFixed(2)} kWh · ₹{e.simulated_inr?.toFixed(2)} simulated saving.</p>}
    </li>)}</ol>
    <form className="case-update" onSubmit={e => { e.preventDefault(); void save(); }}><fieldset disabled={busy}><legend>Update investigation</legend><p>Record the assigned technician’s reported observations as the signed-in site operator.</p>
      <label>Next status <select value={status} onChange={e => setStatus(e.target.value)}>{w.next.map(s => <option key={s} value={s}>{labels[s]}</option>)}</select></label>{" "}
      {status === "assigned" && <><MemberSelect token={token} selected={accountId} onSelect={(id,name)=>{setAccountId(id);setPerson(name);}}/>{!accountId && <label>Technician name <input required maxLength={80} value={person} onChange={e => setPerson(e.target.value)} /></label>}</>}
      <label>Cause checked <select value={hypothesis} onChange={e => setHypothesis(e.target.value)}>{["other", "primary", "alternative"].map(k => <option key={k} value={k}>{hypothesisName(k)}</option>)}</select></label>
      <label>Technician finding <select value={finding} onChange={e => setFinding(e.target.value)}><option value="unknown">Undetermined</option><option value="confirmed">Confirmed by check</option><option value="ruled_out">Ruled out by check</option></select></label>
      <label>Evidence or technician note <textarea required maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>
      {needsReplay && !replaySaved && <p>Use Preview corrective action above to save a matched replay first.</p>}
      {status === "verified" && <p>Closing verifies the simulated replay. Record the technician’s confirmed finding and the evidence supporting it.</p>}
      <button disabled={!note.trim() || (needsReplay && !replaySaved) || (status === "verified" && finding !== "confirmed")}>Save case update</button>
    </fieldset></form>
    {error && <p role="alert">{error} <button onClick={reload}>Reload case</button></p>}
    <Link href="/workspace/investigations?scope=site">Back to case queue</Link></section>;
}
