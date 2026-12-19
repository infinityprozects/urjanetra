"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { tariffQuery, useDemoTariff, type DemoTariff } from "../use-demo-tariff";
import BillReview from "./bill-review";
import VerifiedSavings from "./verified-savings";
import { writeAccountSite } from "../../auth/account";
import { defaultSiteTariff, type Site } from "../../setup/site-config";
import { fetchSiteBill, useBillingSite } from "../use-billing-site";

type Charge = { kwh: number; cost_inr: number };
type Bill = {
  month: string;
  as_of: number;
  as_of_ts: string;
  workdays: number;
  month_to_date: Charge;
  forecast_meter: Charge;
  planned_activities: Charge;
  month_end: Charge;
  before_approvals?: Charge;
  schedule_savings_inr?: number;
};

const money = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const energy = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const monthName = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function timeInput(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function fromInput(value: FormDataEntryValue | null) {
  const [hour, minute] = String(value).split(":").map(Number);
  return hour * 60 + minute;
}

function TariffForm({ tariff, onSave, saving }: { tariff: DemoTariff; onSave: (tariff: DemoTariff) => void; saving: boolean }) {
  const [enabled, setEnabled] = useState(tariff.reduced_enabled);
  const [formError, setFormError] = useState("");
  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const regular = Math.round(Number(form.get("regular")) * 100);
      const reduced = enabled ? Math.round(Number(form.get("reduced")) * 100) : tariff.reduced_paise;
      const start = enabled ? fromInput(form.get("start")) : tariff.reduced_start_min;
      const end = enabled ? fromInput(form.get("end")) : tariff.reduced_end_min;
      if (enabled && (reduced > regular || start === end || start % 15 || end % 15)) {
        setFormError("Choose distinct quarter-hour boundaries and a reduced rate no higher than the regular rate.");
        return;
      }
      setFormError("");
      onSave({ regular_paise: regular, reduced_paise: reduced, reduced_start_min: start, reduced_end_min: end, reduced_enabled: enabled });
    }}>
      <div className="billing-tariff-fields">
        <label>Regular rate (₹/kWh)
          <input name="regular" type="number" min="0" max="1000" step="0.01" required defaultValue={tariff.regular_paise / 100} />
        </label>
        <label className="billing-check"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Enable reduced-rate window</label>
      </div>
      {enabled && (
        <div className="billing-tariff-fields">
          <label>Reduced rate (₹/kWh)
            <input name="reduced" type="number" min="0" max="1000" step="0.01" required defaultValue={tariff.reduced_paise / 100} />
          </label>
          <label>Window starts (IST)<input name="start" type="time" step="900" required defaultValue={timeInput(tariff.reduced_start_min)} /></label>
          <label>Window ends (IST)<input name="end" type="time" step="900" required defaultValue={timeInput(tariff.reduced_end_min)} /></label>
        </div>
      )}
      <button type="submit" disabled={saving}>{saving ? "Saving…" : "Save tariff"}</button>
      {formError && <p role="alert">{formError}</p>}
    </form>
  );
}

export default function BillingView({ asOf, demo }: { asOf?: string; demo?: boolean }) {
  const { client, userId, token, site, error, pending } = useBillingSite();
  if (demo || (!userId && !pending)) return <BillEstimate asOf={asOf} />;
  if (site && client && userId && token) {
    return <BillEstimate key={userId} token={token} asOf={asOf} savedSite={site}
      onSaveSite={(next, current) => writeAccountSite(client, userId, next, current)} />;
  }
  return (
    <main id="main-content">
      <h1>Billing &amp; Reports</h1>
      {error ? <p role="alert">Could not load your saved site. {error}</p>
        : pending ? <p role="status">Loading your site…</p>
        : <p><Link href="/setup">Set up a site</Link> to see its monthly bill.</p>}
      <Link href="/workspace/billing?scope=demo">Open campus demo billing</Link>
    </main>
  );
}

function BillEstimate({ asOf, savedSite, onSaveSite, token }: {
  token?: string;
  asOf?: string; savedSite?: Site; onSaveSite?: (next: Site, current: Site) => Promise<void>;
}) {
  const { tariff: demoTariff, update } = useDemoTariff();
  const [site, setSite] = useState(savedSite);
  const [tab,setTab]=useState("Billing");
  useEffect(()=>{function sync(){if(location.hash==="#verified-savings")setTab("Savings");else if(location.hash==="#bill-review")setTab("Bill Forensics");}sync();window.addEventListener("hashchange",sync);return ()=>window.removeEventListener("hashchange",sync);},[]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const tariff = site ? site.tariff ?? defaultSiteTariff : demoTariff;
  const tariffKey = JSON.stringify(tariff);
  const tariffParams = tariffQuery(tariff).toString();
  const [snapshot, setSnapshot] = useState(asOf);
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{ query: string; bill: Bill | null; error?: string }>();
  const query = `view=billing&${tariffParams}${snapshot ? `&as_of=${snapshot}` : ""}`;
  const bill = response?.query === query ? response.bill : undefined;
  const error = response?.query === query ? response.error : undefined;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        if (site && token) {
          const body = await fetchSiteBill(token, snapshot, undefined, controller.signal);
          if (!controller.signal.aborted) setResponse({ query, bill: body });
          return;
        }
        const result = await fetch(`/api/demo/run?${query}`, { cache: "no-store", signal: controller.signal });
        const body = await result.json();
        if (controller.signal.aborted) return;
        if (result.status === 404) setResponse({ query, bill: null });
        else if (result.ok) setResponse({ query, bill: body });
        else throw new Error(body.message ?? "Could not calculate the bill.");
      } catch (failure) {
        if (!controller.signal.aborted) setResponse({ query, bill: null, error: failure instanceof Error ? failure.message : "Could not calculate the bill." });
      }
    }
    void load();
    return () => controller.abort();
  }, [query, attempt, site, snapshot, token]);

  async function saveTariff(next: DemoTariff) {
    if (!site || !onSaveSite) { update(next); return; }
    if (saving) return;
    setSaving(true);
    setSaveError("");
    const updated = { ...site, tariff: next };
    try {
      await onSaveSite(updated, site);
      setSite(updated);
    } catch (failure) {
      setSaveError(failure instanceof Error ? failure.message : "Could not save the tariff.");
    } finally { setSaving(false); }
  }

  const rows: [string, Charge][] = bill ? [
    ["Simulated month-to-date", bill.month_to_date],
    ["Remaining meter forecast", bill.forecast_meter],
    ...(!site ? [["Planned weekday activities", bill.planned_activities] as [string, Charge]] : []),
    ["Projected month-end total", bill.month_end],
  ] : [];
  const csv = bill ? [
    `Simulated month,${bill.month}`,
    `Readings through UTC,${bill.as_of_ts}`,
    "Component,Energy (kWh),Cost (INR)",
    ...(bill.before_approvals ? [`Before approved shifts (INR),${bill.before_approvals.cost_inr.toFixed(2)}`, `Approved shift savings (INR),${bill.schedule_savings_inr?.toFixed(2)}`] : []),
    ...rows.map(([label, charge]) => `${label},${charge.kwh.toFixed(3)},${charge.cost_inr.toFixed(2)}`),
  ].join("\n") : "";

  return (
    <main id="main-content">
      <header className="work-context"><strong>{site?.name ?? "Campus demo"}</strong> · Simulated site{bill&&<time>{dateTime.format(new Date(bill.as_of_ts))} IST</time>}</header>
      <div className="page-heading">
        <div><h1>Billing &amp; Reports</h1></div>
        <Link className="button" href={{ pathname: "/workspace/optimization", query: { view: "budget", scope: site ? "site" : "demo", ...(bill ? { as_of: bill.as_of } : {}) } }}>Reverse budgeting →</Link>
        {bill && <a className="action primary" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`} download={`urja-netra-bill-${bill.month.slice(0,7)}.csv`}>Export CSV</a>}
      </div>
      {site && <p><Link href="/workspace/billing?scope=demo">Open campus demo billing</Link></p>}
      <nav className="work-tabs" aria-label="Report sections">{["Billing","Bill Forensics","Savings"].map(name=><button key={name} aria-pressed={tab===name} onClick={()=>setTab(name)}>{name}</button>)}</nav>
      <div hidden={tab!=="Billing"}><div className="bill-columns"><section aria-labelledby="monthly-bill">
        <h2 id="monthly-bill">Monthly estimate</h2>
        {bill === undefined && <p role="status">Calculating the simulated bill…</p>}
        {error && <p role="alert">{error}</p>}
        {bill === null && !error && <p><Link href="/workspace/lab?scope=demo">Start a campus demo run</Link> to see the bill estimate.</p>}
        {(bill || error) && <button type="button" onClick={() => { setSnapshot(undefined); setAttempt((value) => value + 1); }}>Use latest readings</button>}
        {bill && (
          <>
            <p>Completed simulated readings through {dateTime.format(new Date(bill.as_of_ts))} IST.</p>
            <dl className="metrics">
              <div><dt>Month-to-date cost</dt><dd>₹{money.format(bill.month_to_date.cost_inr)}</dd></div>
              <div><dt>Projected month-end cost</dt><dd>₹{money.format(bill.month_end.cost_inr)}</dd></div>
            </dl>
            {bill.before_approvals && <p>Before approved shifts: ₹{money.format(bill.before_approvals.cost_inr)} · Projected savings from approved shifts: ₹{money.format(bill.schedule_savings_inr ?? 0)}</p>}
            <div className="bill-bars"><h2>Consumption &amp; cost</h2><small>{monthName.format(new Date(bill.month))} · Simulated energy (kWh)</small>{rows.slice(0,-1).map(([label,c])=><div key={label}><span>{label}</span><b>{energy.format(c.kwh)} kWh</b><meter aria-label={label+" energy"} min={0} max={bill.month_end.kwh||1} value={c.kwh}/></div>)}</div>
            <table>
              <caption>Charge breakdown</caption>
              <thead><tr><th scope="col">Component</th><th scope="col">Energy (kWh)</th><th scope="col">Estimated cost</th></tr></thead>
              <tbody>{rows.map(([label, charge]) => (
                <tr key={label}><th scope="row">{label}</th><td>{energy.format(charge.kwh)}</td><td>₹{money.format(charge.cost_inr)}</td></tr>
              ))}</tbody>
            </table>
            <p>{site ? "Completed intervals follow the site simulation clock, including room events and approved shifts. Future intervals use the room forecast model and the approved operating windows." : `The projection adds three planned activities on ${bill.workdays} remaining weekdays.`} The tariff applies to the entire simulated month. Estimates exclude taxes and other utility charges.</p>
          </>
        )}
      </section>
      <section aria-labelledby="demo-tariff">
        <h2 id="demo-tariff">{site ? "Site tariff" : "Demo tariff"}</h2>
        <p>{site ? "Saved to your account and used by Reverse Budgeting." : "Saved in this browser and shared by demo Billing and Reverse Budgeting."} A window that ends earlier than it starts crosses midnight.</p>
        {saveError && <p role="alert">{saveError}</p>}
        <TariffForm key={tariffKey} tariff={tariff} saving={saving} onSave={(next) => void saveTariff(next)} />
      </section>
      </div></div>
      <div hidden={tab!=="Bill Forensics"}><BillReview /></div>
      <div hidden={tab!=="Savings"}>
      {site ? <p><Link href="/workspace/billing?scope=demo#verified-savings">View campus demo savings</Link></p> : <VerifiedSavings />}</div>
    </main>
  );
}
