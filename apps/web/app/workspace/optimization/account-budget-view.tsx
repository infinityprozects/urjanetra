"use client";

import Link from "next/link";
import { useState } from "react";
import type { Site } from "../../setup/site-config";
import { fetchSiteBill, useBillingSite } from "../use-billing-site";
import SiteBudgetPlanner from "./site-budget-planner";
import BudgetView from "./budget-view";

type BudgetResult = {
  as_of: number;
  as_of_ts: string;
  schedule_savings_inr: number;
  month_end: { kwh: number; cost_inr: number };
  budget: { target_inr: number; balance_inr: number; feasible: boolean; reason: string };
};

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const time = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export default function AccountBudgetView({ asOf, scope }: { asOf?: string; scope?: string }) {
  const { site, userId, token, error, pending } = useBillingSite();
  if (scope === "demo" || (scope !== "site" && !userId && !pending)) return <BudgetView asOf={asOf} />;
  if (site && token) return <SiteBudget token={token} key={userId} site={site} asOf={asOf} />;
  return (
    <main id="main-content">
      <h1>Reverse budgeting</h1>
      {error ? <p role="alert">{error}</p> : pending ? <p role="status">Loading your site…</p>
        : <p><Link href={userId ? "/setup" : "/auth"}>{userId ? "Set up a site" : "Sign in"}</Link> to compare its bill with a budget.</p>}
      <Link href="/workspace/optimization?view=budget&scope=demo">Open campus demo budgeting</Link>
    </main>
  );
}

function SiteBudget({ site, asOf, token }: { token: string; site: Site; asOf?: string }) {
  const [snapshot, setSnapshot] = useState(asOf);
  const [target, setTarget] = useState("");
  const [result, setResult] = useState<BudgetResult>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function compare() {
    setPending(true);
    setResult(undefined);
    setError("");
    try {
      setResult(await fetchSiteBill(token, snapshot, Math.round(Number(target) * 100)));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not check the budget.");
    } finally { setPending(false); }
  }

  return (
    <main id="main-content">
      <div className="page-heading">
        <div><h1>Reverse budgeting</h1><p>{site.name} · Check a monthly target against your saved schedule and tariff.</p></div>
        <Link className="button" href={{ pathname: "/workspace/billing", query: result ? { as_of: result.as_of } : snapshot ? { as_of: snapshot } : {} }}>View Billing</Link>
      </div>
      <form className="forecast-limit-form" onSubmit={(event) => { event.preventDefault(); if (!pending) void compare(); }}>
        <label>Budget (₹ per month) <input required type="number" min="0" max="10000000" step="0.01" value={target} disabled={pending} onChange={(event) => { setTarget(event.target.value); setResult(undefined); }} /></label>
        <button disabled={pending}>{pending ? "Checking…" : "Check budget"}</button>
      </form>
      {snapshot && <button disabled={pending} type="button" onClick={() => { setSnapshot(undefined); setResult(undefined); setError(""); }}>Use latest readings</button>}
      {error && <p role="alert">{error}</p>}
      {result && (
        <section aria-labelledby="site-budget-result">
          <h2 id="site-budget-result">{result.budget.feasible ? "Budget target met" : "Budget target not met"}</h2>
          <p>Simulated readings through {time.format(new Date(result.as_of_ts))} IST.</p>
          <dl className="metrics">
            <div><dt>Your budget</dt><dd>{money.format(result.budget.target_inr)}</dd></div>
            <div><dt>Projected month-end cost</dt><dd>{money.format(result.month_end.cost_inr)}</dd></div>
            <div><dt>{result.budget.feasible ? "Budget remaining" : "Over budget by"}</dt><dd>{money.format(Math.abs(result.budget.balance_inr))}</dd></div>
          </dl>
          <p>Projected savings from approved shifts: {money.format(result.schedule_savings_inr)}</p>
          <p>{result.budget.reason}</p>
          <SiteBudgetPlanner site={site} token={token} asOf={result.as_of} budget={result.budget.target_inr} onApproved={plan => {
            const balance = Math.round((result.budget.target_inr - plan.projected_inr) * 100) / 100;
            setResult({ ...result, as_of: plan.as_of, as_of_ts: new Date(plan.as_of * 1000).toISOString(),
              month_end: { ...result.month_end, cost_inr: plan.projected_inr }, schedule_savings_inr: plan.total_approved_savings_inr,
              budget: { ...result.budget, balance_inr: balance, feasible: balance >= 0, reason: "The projection includes your approved schedule." } });
          }} />
          <Link href="/workspace/settings">Review site operating schedules</Link>
        </section>
      )}
      <p><Link href="/workspace/optimization?view=budget&scope=demo">Open campus demo scheduling exercise</Link></p>
    </main>
  );
}
