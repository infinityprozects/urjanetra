"use client";

import Link from "next/link";
import { useState } from "react";
import type { Site } from "../../setup/site-config";

type Change = { room_id: string; name: string; from_start: string; from_end: string; to_start: string; to_end: string };
type Plan = { total_delay_minutes: number; as_of: number; proposal_id: string | null; changes: Change[]; total_approved_savings_inr: number; before_inr: number; projected_inr: number; savings_inr: number; shortfall_inr: number };
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const time = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default function SiteBudgetPlanner({ site, token, asOf, budget, onApproved }: {
  site: Site; token: string; asOf: number; budget: number; onApproved: (plan: Plan) => void;
}) {
  const [deadlines, setDeadlines] = useState<Record<string, number>>({});
  const [plan, setPlan] = useState<Plan>();
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hour = Math.floor((asOf + 19800) / 3600) * 3600 - 19800;
  const finishes = Array.from({ length: 24 }, (_, i) => hour + (i + 2) * 3600);

  function choose(id: string, deadline?: number) {
    const next = { ...deadlines };
    if (deadline === undefined) delete next[id];
    else next[id] = deadline;
    setDeadlines(next);
    setPlan(undefined);
    setError("");
  }

  async function submit(apply: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/site/run?view=budget-plan", {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ budget_paise: Math.round(budget * 100), deadlines, proposal_id: apply ? plan?.proposal_id : null }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message ?? "Could not plan this schedule.");
      if (apply && plan) {
        setApproved(true);
        onApproved(plan);
      } else setPlan(body);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not plan this schedule.");
      setPlan(undefined);
    } finally { setBusy(false); }
  }

  return <section aria-label="Budget schedule planner">
    <h2>Find a schedule</h2>
    <p>Select flexible rooms. Leave critical rooms unchecked. The planner minimizes total minutes of delay across the selected rooms’ operating windows. It considers five-minute delays up to six hours per window within the next forecast day and billing month. Work keeps its duration and order. Equal delays favor the lower bill.</p>
    <fieldset disabled={busy || approved}>
      <legend>Flexible rooms and latest finish (IST)</legend>
      {site.rooms.map(room => <div key={room.id}>
        <label><input type="checkbox" checked={room.id in deadlines} onChange={e => choose(room.id, e.target.checked ? finishes[23] : undefined)} /> {room.name}</label>
        {room.id in deadlines && <label> Latest finish for {room.name} <select value={deadlines[room.id]} onChange={e => choose(room.id, Number(e.target.value))}>
          {finishes.map(end => <option key={end} value={end}>{time.format(end * 1000)}</option>)}
        </select></label>}
      </div>)}
      <button disabled={!Object.keys(deadlines).length} onClick={() => void submit(false)}>Find a schedule</button>
    </fieldset>
    {busy && <p role="status">Checking schedule…</p>}
    {error && <p role="alert">{error}</p>}
    {plan && <div aria-live="polite">
      <p>Month-end estimate: {money.format(plan.before_inr)} → {money.format(plan.projected_inr)}. Projected savings: {money.format(plan.savings_inr)}.</p>
      <p>{plan.changes.length} operating windows moved · {plan.total_delay_minutes} total minutes of delay.</p>
      <p>{plan.shortfall_inr > 0 ? `Lowest attainable bill within these limits. Remaining shortfall: ${money.format(plan.shortfall_inr)}` : "This schedule meets your target."}</p>
      {plan.changes.length ? <ul>{plan.changes.map(c => <li key={c.room_id + c.from_start}>{c.name}: {time.format(new Date(c.from_start))} – {time.format(new Date(c.from_end))} → {time.format(new Date(c.to_start))} – {time.format(new Date(c.to_end))} IST</li>)}</ul> : <p>{plan.shortfall_inr ? "No eligible shift reduces the bill within these limits." : "Your current schedule already meets this target."}</p>}
      {approved ? <p>Schedule approved. <Link href="/workspace/twin?view=live&source=site">View live Twin</Link> · <Link href={`/workspace/billing?as_of=${plan.as_of}`}>View approved bill</Link></p>
        : plan.proposal_id && <button disabled={busy} onClick={() => void submit(true)}>Approve schedule</button>}
    </div>}
  </section>;
}
