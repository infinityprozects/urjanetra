"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const items = [
  ["period_start", "Billing period starts", "date"],
  ["period_end", "Billing period ends", "date"],
  ["units_kwh", "Billed energy (kWh)", "number"],
  ["rate_inr_per_kwh", "Flat energy rate (₹/kWh)", "number"],
  ["previous_reading", "Previous meter reading", "number"],
  ["current_reading", "Current meter reading", "number"],
  ["multiplier", "Meter multiplier", "number"],
  ["energy_charge_inr", "Energy charge (₹)", "number"],
  ["fixed_charge_inr", "Fixed charge (₹)", "number"],
  ["demand_charge_inr", "Demand charge (₹)", "number"],
  ["other_charge_inr", "Other charges (₹)", "number"],
  ["tax_inr", "Taxes (₹)", "number"],
  ["adjustment_inr", "Net credits and adjustments (₹)", "number"],
  ["total_inr", "Total amount due (₹)", "number"],
] as const;
const confirmations = [
  ["flat_rate_confirmed", "The energy charge uses one flat rate."],
  ["breakdown_confirmed", "I included all charges and credits. Blank charge fields are zero."],
  ["meter_confirmed", "The meter readings use the same register and units for this bill period."],
] as const;
const signed = new Set(["other_charge_inr", "tax_inr", "adjustment_inr", "total_inr"]);
const maxSize = 5 * 1024 * 1024;
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });

type Draft = {
  fields: Record<string, string>;
  ambiguous_fields: string[];
  masked_meter: string | null;
  notices: string[];
};
type Check = {
  name: string;
  status: "match" | "discrepancy" | "not_checked";
  message: string;
  expected: string | null;
  reported: string | null;
  difference: string | null;
  unit: string | null;
};

function showAmount(value: string | null, unit: string | null) {
  if (value === null) return "—";
  const formatted = number.format(Number(value));
  return unit === "INR" ? `₹${formatted}` : `${formatted} ${unit ?? ""}`;
}

export default function BillReview() {
  const [file, setFile] = useState<File>();
  const [original, setOriginal] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [checks, setChecks] = useState<Check[]>();
  const [busy, setBusy] = useState<"extract" | "check">();
  const [error, setError] = useState("");
  const [noRun, setNoRun] = useState(false);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setOriginal(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function post(view: string, body: BodyInit, contentType: string) {
    const response = await fetch(`/api/demo/run?view=${view}`, {
      method: "POST",
      headers: { "X-Urja-Demo": "1", "Content-Type": contentType },
      body,
    });
    const value = await response.json();
    if (response.status === 404) setNoRun(true);
    if (!response.ok) throw new Error(value.message);
    return value;
  }

  async function extract() {
    if (!file || busy) return;
    setError("");
    setNoRun(false);
    if (!file.size || file.size > maxSize) {
      setError("Choose a nonempty bill up to 5 MB.");
      return;
    }
    setBusy("extract");
    setDraft(undefined);
    setChecks(undefined);
    setChecked({});
    try {
      setDraft(await post("bill-extract", file, "application/octet-stream"));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not extract the bill.");
    } finally { setBusy(undefined); }
  }

  async function reconcile() {
    if (!draft || busy) return;
    setBusy("check");
    setError("");
    setNoRun(false);
    try {
      const fields = Object.fromEntries(items.map(([key]) => [key, draft.fields[key]?.trim() || null]));
      const reply = await post("bill-reconcile", JSON.stringify({ ...fields, ...checked }), "application/json");
      setChecks(reply.checks);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not check the reviewed fields.");
    } finally { setBusy(undefined); }
  }

  const discrepancies = checks?.filter((item) => item.status === "discrepancy").length;
  const unrun = checks?.filter((item) => item.status === "not_checked").length;
  return (
    <section id="bill-review" aria-labelledby="bill-review-title">
      <h2 id="bill-review-title">Bill upload and reconciliation</h2>
      <p>Upload an INR electricity bill and verify the extracted values against the original. The API processes the document without storing it or sending it to an external service.</p>
      <form className="forecast-limit-form" onSubmit={(event) => { event.preventDefault(); void extract(); }}>
        <label>Bill file (PDF, PNG or JPEG, up to 5 MB){" "}
          <input type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" disabled={Boolean(busy)} onChange={(event) => {
            setFile(event.target.files?.[0]); setOriginal(""); setDraft(undefined); setChecks(undefined); setError(""); setNoRun(false);
          }} />
        </label>
        <button type="submit" disabled={!file || Boolean(busy)}>{busy === "extract" ? "Extracting…" : "Extract bill fields"}</button>
      </form>
      <p>
        <a href="/samples/campus-electricity-bill.pdf" download>Download a synthetic sample bill</a>
        {original && <> · <a href={original} target="_blank" rel="noreferrer">Open original bill</a></>}
        {!draft && !busy && <> · <button type="button" onClick={() => {
          setError(""); setNoRun(false); setChecked({}); setDraft({ fields: {}, ambiguous_fields: [], masked_meter: null, notices: [] });
        }}>Enter fields manually</button></>}
      </p>
      {busy && <p role="status">{busy === "extract" ? "Reading the document…" : "Checking the reviewed fields…"}</p>}
      {error && <p role="alert">{error}{noRun && <> <Link href="/workspace/lab?scope=demo">Start a demo run</Link> and return to Billing.</>}</p>}
      {draft && (
        <form onSubmit={(event) => { event.preventDefault(); void reconcile(); }}>
          <h3>Review extracted fields</h3>
          {draft.masked_meter && <p>Meter ending {draft.masked_meter}</p>}
          {draft.notices.map((notice) => <p key={notice}>{notice}</p>)}
          <p>Missing values stay blank. Enter credits as negative amounts.</p>
          <div className="bill-review-fields">
            {items.map(([key, title, kind]) => (
              <label key={key}>
                {title}
                <input type={kind} value={draft.fields[key] ?? ""} placeholder={kind === "number" ? "Blank" : undefined}
                  min={kind === "number" && !signed.has(key) ? "0" : undefined}
                  step={kind === "number" ? "any" : undefined} disabled={Boolean(busy)}
                  onChange={(event) => {
                    setDraft({ ...draft, fields: { ...draft.fields, [key]: event.target.value },
                      ambiguous_fields: draft.ambiguous_fields.filter((field) => field !== key) });
                    setChecks(undefined);
                  }} />
                {draft.ambiguous_fields.includes(key) && <small className="load-high">Multiple values found. Review the original.</small>}
              </label>
            ))}
          </div>
          <fieldset className="bill-review-confirmations">
            <legend>Confirm what the bill includes</legend>
            {confirmations.map(([key, title]) => (
              <label key={key}><input type="checkbox" checked={Boolean(checked[key])} disabled={Boolean(busy)} onChange={(event) => {
                setChecked({ ...checked, [key]: event.target.checked }); setChecks(undefined);
              }} /> {title}</label>
            ))}
          </fieldset>
          <button className="button-primary" type="submit" disabled={Boolean(busy)}>Check discrepancies</button>
        </form>
      )}
      {checks && (
        <section aria-labelledby="checks-title" aria-live="polite">
          <h3 id="checks-title">Reconciliation results</h3>
          <p>{discrepancies} {discrepancies === 1 ? "discrepancy" : "discrepancies"} · {unrun} {unrun === 1 ? "check" : "checks"} skipped</p>
          <table>
            <caption>Checks against reviewed bill fields</caption>
            <thead><tr><th scope="col">Check</th><th scope="col">Status</th><th scope="col">Calculated</th><th scope="col">Billed</th><th scope="col">Billed less calculated</th></tr></thead>
            <tbody>{checks.map((item) => (
              <tr key={item.name}>
                <th scope="row">{item.name}<br /><small>{item.message}</small></th>
                <td className={item.status === "discrepancy" ? "load-high" : item.status === "match" ? "load-normal" : undefined}>
                  {item.status === "discrepancy" ? "Review difference" : item.status === "match" ? "Matches" : "Skipped"}
                </td>
                <td>{showAmount(item.expected, item.unit)}</td><td>{showAmount(item.reported, item.unit)}</td><td>{showAmount(item.difference, item.unit)}</td>
              </tr>
            ))}</tbody>
          </table>
          <p>These checks use your reviewed bill details. Differences may include rounding, arrears, slabs, or charges the form does not capture. They do not establish a utility billing error.</p>
        </section>
      )}
    </section>
  );
}
