"use client";

import Link from "next/link";
import { useState } from "react";
import type { Allocation } from "../use-supply-cut";
import { tariffQuery, useDemoTariff } from "../use-demo-tariff";

type BudgetPlan = {
  month: string;
  as_of: number;
  as_of_ts: string;
  workdays: number;
  exercise_start_min: number;
  discount_start_min: number;
  discount_end_min: number;
  regular_rate_inr_per_kwh: number;
  discount_rate_inr_per_kwh: number;
  discount_enabled: boolean;
  budget_inr: number;
  month_to_date_cost_inr: number;
  baseline_cost_inr: number;
  baseline_kwh: number;
  minimum_cost_inr: number;
  proposed_cost_inr: number;
  proposed_kwh: number;
  savings_inr: number;
  budget_balance_inr: number;
  feasible: boolean;
  reason: string | null;
  schedule: {
    baseline: Allocation;
    proposed: Allocation;
    change: "move" | "shift" | "none";
    type: "energy" | "tariff" | "none";
  }[];
};

const money = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const energy = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const monthName = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function localTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function activityTime(item: Allocation, origin: number) {
  return `${localTime(origin + item.start_min)}–${localTime(origin + item.end_min)}`;
}

export default function BudgetView({ asOf }: { asOf?: string }) {
  const { tariff, tariffKey } = useDemoTariff();
  const [snapshot, setSnapshot] = useState(asOf);
  const [budget, setBudget] = useState("");
  const [pending, setPending] = useState(false);
  const [completed, setCompleted] = useState<{ tariffKey: string; plan: BudgetPlan }>();
  const [error, setError] = useState("");
  const [noRun, setNoRun] = useState(false);
  const result = completed?.tariffKey === tariffKey ? completed.plan : undefined;

  async function evaluate() {
    if (pending) return;
    const paise = Math.round(Number(budget) * 100);
    setPending(true);
    setError("");
    setNoRun(false);
    setCompleted(undefined);
    try {
      const params = tariffQuery(tariff);
      params.set("view", "budget");
      params.set("budget_paise", String(paise));
      if (snapshot) params.set("as_of", snapshot);
      const response = await fetch(`/api/demo/run?${params}`, { cache: "no-store" });
      const body = await response.json();
      if (response.status === 404) setNoRun(true);
      else if (response.ok) setCompleted({ tariffKey, plan: body });
      else throw new Error(body.message ?? "Could not calculate a budget plan.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not calculate a budget plan.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main id="main-content">
      <div className="page-heading">
        <div><h1>Reverse budgeting</h1><p>Set a monthly electricity budget and see which campus schedule changes can meet it.</p></div>
        <div className="twin-orbit">
          <Link className="button" href="/workspace/optimization?view=rationing&scope=demo">Power rationing</Link>
          <Link className="button" href={{ pathname: "/workspace/billing", query: { scope: "demo", ...(result ? { as_of: result.as_of } : snapshot ? { as_of: snapshot } : {}) } }}>View Billing</Link>
          <Link className="button" href="/workspace/optimization">Corrective replays</Link>
        </div>
      </div>
      <section aria-labelledby="budget-target">
        <h2 id="budget-target">Monthly budget target</h2>
        <form className="forecast-limit-form" onSubmit={(event) => { event.preventDefault(); void evaluate(); }}>
          <label>Budget (₹ per month){" "}
            <input type="number" min="0" max="10000000" step="0.01" required value={budget} disabled={pending} onChange={(event) => setBudget(event.target.value)} />
          </label>
          <button type="submit" disabled={pending}>{pending ? "Calculating…" : "Find a schedule"}</button>
        </form>
        <p>Starts from the same monthly projection as Billing. Changes affect only the remaining planned weekday activities.</p>
        {snapshot && <button type="button" onClick={() => { setSnapshot(undefined); setError(""); setCompleted(undefined); }}>Use latest readings</button>}
        {pending && <p role="status">Checking compatible rooms and time slots…</p>}
        {noRun && <p><Link href="/workspace/lab?scope=demo">Start a campus demo run</Link> to plan its budget.</p>}
        {error && <p role="alert">{error}</p>}
      </section>
      {result && (
        <section aria-labelledby="budget-result">
          <h2 id="budget-result">{result.feasible ? "Budget target met" : "Budget target infeasible"}</h2>
          <p>{monthName.format(new Date(result.month))} · {result.workdays} remaining activity days · Simulated readings through {dateTime.format(new Date(result.as_of_ts))} IST</p>
          <dl className="metrics">
            <div><dt>Your budget</dt><dd>₹{money.format(result.budget_inr)}</dd></div>
            <div><dt>Original month-end projection</dt><dd>₹{money.format(result.baseline_cost_inr)}</dd></div>
            <div><dt>{result.feasible ? "Proposed schedule" : "Cheapest valid schedule"}</dt><dd>₹{money.format(result.proposed_cost_inr)}</dd></div>
            <div><dt>{result.feasible ? "Budget remaining" : "Over budget by"}</dt><dd>₹{money.format(Math.abs(result.budget_balance_inr))}</dd></div>
          </dl>
          {result.reason && <p role="alert">{result.reason} Simulated month-to-date cost: ₹{money.format(result.month_to_date_cost_inr)}. Minimum feasible budget: ₹{money.format(result.minimum_cost_inr)}.</p>}
          {result.feasible && result.schedule.every((item) => item.change === "none") && <p>The existing schedule already meets this target. No changes are needed.</p>}
          <p>Projected energy changes from {energy.format(result.baseline_kwh)} to {energy.format(result.proposed_kwh)} kWh. Estimated cost reduction is ₹{money.format(result.savings_inr)}.</p>
          <table>
            <caption>Weekday schedule changes (IST)</caption>
            <thead><tr><th scope="col">Activity</th><th scope="col">Original</th><th scope="col">{result.feasible ? "Proposed" : "Cheapest valid"}</th><th scope="col">Why</th></tr></thead>
            <tbody>{result.schedule.map(({ baseline, proposed, change, type }) => (
              <tr key={baseline.activity}>
                <th scope="row">{baseline.activity}<br /><small>Deadline {localTime(result.exercise_start_min + proposed.deadline_min)} IST</small></th>
                <td>{baseline.room_name}<br />{activityTime(baseline, result.exercise_start_min)}</td>
                <td>{proposed.room_name}<br />{activityTime(proposed, result.exercise_start_min)}</td>
                <td>{type === "energy" ? `Move: ${energy.format(baseline.load_kw)} to ${energy.format(proposed.load_kw)} kW` : type === "tariff" ? "Shift to use the lower tariff · same energy" : change === "none" ? "No change" : "Schedule change"}</td>
              </tr>
            ))}</tbody>
          </table>
          <p>Shared demo tariff: ₹{energy.format(result.regular_rate_inr_per_kwh)}/kWh{result.discount_enabled && <>, with ₹{energy.format(result.discount_rate_inr_per_kwh)}/kWh from {localTime(result.discount_start_min)} to {localTime(result.discount_end_min)} IST</>}. The planner favors changing fewer activities, then fewer room moves and shorter delays. All schedules retain standby, required equipment, room capacity, and deadlines.</p>
        </section>
      )}
    </main>
  );
}
