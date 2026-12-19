"use client";

import Link from "next/link";
import { useState } from "react";
import { supplyNumber, supplyTime, useSupplyCut } from "../use-supply-cut";

export default function SupplyCutControl({ revision, virtualTime, onSaved }: {
  revision?: number; virtualTime?: string; onSaved: () => void;
}) {
  const [capacity, setCapacity] = useState("4");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const [refresh, setRefresh] = useState(0);
  const { cut, error, retry } = useSupplyCut(undefined, refresh);
  const status = cut && virtualTime && (Date.parse(virtualTime) < Date.parse(cut.starts_at) ? "Scheduled" : Date.parse(virtualTime) < Date.parse(cut.ends_at) ? "Active" : "Ended");

  async function schedule() {
    if (saving) return;
    setSaving(true);
    setFailure("");
    try {
      let version = revision;
      if (version === undefined) {
        let run = await fetch("/api/demo/run", {cache:"no-store"});
        if (run.status === 404) run = await fetch("/api/demo/run", {method:"POST", headers:{"X-Urja-Demo":"1"}});
        const body = await run.json();
        if (!run.ok) throw Error(body.message);
        version = body.revision;
      }
      const response = await fetch("/api/demo/run", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "X-Urja-Demo": "1" },
        body: JSON.stringify({ action: "supply_cut", revision: version, capacity_w: Math.round(Number(capacity) * 1000) }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      setRefresh((value) => value + 1);
      onSaved();
    } catch (problem) {
      setFailure(problem instanceof Error ? problem.message : "Could not schedule the supply cut.");
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="supply-cut-title">
      <h3 id="supply-cut-title">Campus supply cut</h3>
      <p>Set available power for a one-hour exercise starting at the next 15-minute boundary. The exercise keeps the current meter simulation intact and tests three campus activities against the cap.</p>
      {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
      <form className="forecast-limit-form" onSubmit={(event) => { event.preventDefault(); void schedule(); }}>
        <label>Available power (kW){" "}
          <input type="number" min="0" max="100" step="0.001" required value={capacity} disabled={saving || Boolean(error)} onChange={(event) => setCapacity(event.target.value)} />
        </label>
        <button disabled={saving || cut === undefined || Boolean(error)}>{saving ? "Scheduling…" : "Schedule supply cut"}</button>
      </form>
      {failure && <p role="alert">{failure}</p>}
      {cut && virtualTime && (
        <p role="status">
          {status} · {supplyNumber.format(cut.plan.capacity_kw)} kW available · {supplyTime.format(new Date(cut.starts_at))} IST.{" "}
          <Link href={{ pathname: "/workspace/optimization", query: { view: "rationing", cut: cut.id } }}>Review rationing plan</Link>
        </p>
      )}
    </section>
  );
}
