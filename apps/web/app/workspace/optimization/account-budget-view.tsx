"use client";

import Link from "next/link";
import { useState } from "react";
import type { Site } from "../../setup/site-config";
import { fetchSiteBill, useBillingSite } from "../use-billing-site";
import BudgetView from "./budget-view";

type BudgetResult = {
  as_of: number;
  as_of_ts: string;
  month_end: { kwh: number; cost_inr: number };
  budget: { target_inr: number; balance_inr: number; feasible: boolean; reason: string };
};

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const time = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

export default function AccountBudgetView({ asOf, scope }: { asOf?: string; scope?: string }) {
  const { site, userId, error, pending } = useBillingSite();
  if (scope === "demo" || (scope !== "site" && !userId && !pending)) return <BudgetView asOf={asOf} />;
  if (site) return <SiteBudget key={userId} site={site} asOf={asOf} />;
  return (
    <main id="main-content">
      <h1>Reverse budgeting</h1>
      {error ? <p role="alert">{error}</p> : pending ? <p role="status">Loading your site…</p>
        : <p><Link href={userId ? "/setup" : "/auth"}>{userId ? "Set up a site" : "Sign in"}</Link> to compare its bill with a budget.</p>}
      <Link href="/workspace/optimization?view=budget&scope=demo">Open campus demo budgeting</Link>
    </main>
  );
}

function SiteBudget({ site, asOf }: { site: Site; asOf?: string }) {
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
      setResult(await fetchSiteBill(site, snapshot, Math.round(Number(target) * 100)));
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
        <label>Budget (₹ per month) <input required type="number" min="0" max="10000000" step="0.01" value={target} disabled={pending} onChange={(event) => setTarget(event.target.value)} /></label>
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
            <div><dt>Original month-end projection</dt><dd>{money.format(result.month_end.cost_inr)}</dd></div>
            <div><dt>{result.budget.feasible ? "Budget remaining" : "Over budget by"}</dt><dd>{money.format(Math.abs(result.budget.balance_inr))}</dd></div>
          </dl>
          <p>{result.budget.reason}</p>
          <Link href="/workspace/settings">Review site operating schedules</Link>
        </section>
      )}
      <p><Link href="/workspace/optimization?view=budget&scope=demo">Open campus demo scheduling exercise</Link></p>
    </main>
  );
}
