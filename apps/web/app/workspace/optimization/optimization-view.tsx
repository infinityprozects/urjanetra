"use client";

import Link from "next/link";
import { useComparisons, type Metrics } from "../use-comparisons";

const decimal = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" });

function RunSummary({ title, metrics, corrected = false }: { title: string; metrics: Metrics; corrected?: boolean }) {
  return (
    <section className={`comparison-panel${corrected ? " comparison-corrected" : ""}`}>
      <h3>{title}</h3>
      <dl>
        <div><dt>Energy</dt><dd>{decimal.format(metrics.energy_kwh)} kWh</dd></div>
        <div><dt>Peak demand</dt><dd>{decimal.format(metrics.peak_kw)} kW</dd></div>
        <div><dt>Estimated cost</dt><dd>₹{decimal.format(metrics.cost_inr)}</dd></div>
        <div><dt>Time above alert threshold</dt><dd>{metrics.above_threshold_minutes} min</dd></div>
      </dl>
    </section>
  );
}

export default function OptimizationView({ comparisonId }: { comparisonId?: string }) {
  const { comparisons, error, retry } = useComparisons();
  const selected = comparisonId ? comparisons?.find((item) => item.id === comparisonId) : comparisons?.[0];
  return (
    <main id="main-content">
      <div className="page-heading">
        <div>
          <h1>Optimization</h1>
          <p>Compare the original run with an approved simulated correction.</p>
        </div>
        <div className="twin-orbit">
          <Link className="button button-primary" href="/workspace/optimization?view=rationing">Power rationing</Link>
          <Link className="button" href="/workspace/optimization?view=budget">Reverse budgeting</Link>
          <Link className="button" href="/workspace/investigations">View investigations</Link>
        </div>
      </div>
      {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
      {!comparisons && !error && <p role="status">Loading saved comparisons…</p>}
      {comparisons && !selected && (
        <section>
          <h2>{comparisonId ? "Comparison unavailable" : "No applied corrections yet"}</h2>
          <p>{comparisonId ? "This comparison is unavailable in the current demo run." : "Open an investigation, review its corrective preview, and select Apply in simulation."}</p>
          {comparisonId && comparisons.length > 0 && <Link href="/workspace/optimization">Show this run’s latest comparison</Link>}
        </section>
      )}
      {selected && (
        <section>
          <div className="page-heading">
            <h2>{selected.room_name} after-hours load</h2>
            <Link className="button button-primary" href={{ pathname: "/workspace/twin", query: { comparison: selected.id } }}>View in 3D Digital Twin</Link>
          </div>
          <p>{dateTime.format(new Date(selected.starts_at))} to {time.format(new Date(selected.ends_at))} IST</p>
          {comparisons && comparisons.length > 1 && (
            <ul aria-label="Saved comparisons">
              {comparisons.map((item) => (
                <li key={item.id}><Link aria-current={item.id === selected.id ? "true" : undefined} href={{ pathname: "/workspace/optimization", query: { comparison: item.id } }}>{item.room_name} · {dateTime.format(new Date(item.starts_at))} IST</Link></li>
              ))}
            </ul>
          )}
          <div className="comparison-grid">
            <RunSummary title="Original run" metrics={selected.original} />
            <RunSummary title="Corrected replay" metrics={selected.corrected} corrected />
          </div>
          <p className="comparison-result">Simulated reduction of <strong>{decimal.format(selected.avoided_kwh)} kWh</strong> and <strong>₹{decimal.format(selected.avoided_inr)}</strong> at ₹{decimal.format(selected.rate_inr_per_kwh)}/kWh.</p>
          <p>Both use the same room, timestamps, and simulated conditions. The corrected replay switches off the injected load and preserves the {decimal.format(selected.standby_kw)} kW standby model. The alert threshold is {decimal.format(selected.threshold_kw)} kW. The original run is preserved.</p>
          <table>
            <caption>Matched meter intervals</caption>
            <thead><tr><th scope="col">Interval start (IST)</th><th scope="col">Original (kW)</th><th scope="col">Corrected (kW)</th></tr></thead>
            <tbody>{selected.readings.map((point) => (
              <tr key={point.starts_at}><th scope="row">{time.format(new Date(point.starts_at))}</th><td>{decimal.format(point.original_kw)}</td><td>{decimal.format(point.corrected_kw)}</td></tr>
            ))}</tbody>
          </table>
          <p><Link href={{ pathname: "/workspace/investigations", query: { alert: selected.alert_id } }}>Open source investigation</Link></p>
        </section>
      )}
    </main>
  );
}
