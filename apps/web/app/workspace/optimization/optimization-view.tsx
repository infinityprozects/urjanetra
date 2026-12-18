"use client";

import Link from "next/link";
import { useAccount } from "../../auth/account";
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

export default function OptimizationView({ comparisonId, scope }: { comparisonId?: string; scope?: "site" | "demo" }) {
  const { session, error } = useAccount();
  if (scope !== "demo" && !error && session === undefined) {
    return <main id="main-content"><h1>Optimization</h1><p role="status">Checking sign-in…</p></main>;
  }
  if (scope === "site" && !session) {
    return <main id="main-content"><h1>Optimization</h1><p><Link href="/auth">Sign in</Link> to open site replays.</p></main>;
  }
  const siteSession = scope === "demo" ? null : session;
  return <ReplayList key={`${siteSession?.user.id ?? "demo"}:${comparisonId ?? ""}`} comparisonId={comparisonId} accessToken={siteSession?.access_token} />;
}

function ReplayList({ comparisonId, accessToken }: { comparisonId?: string; accessToken?: string }) {
  const { comparisons, error, retry } = useComparisons(accessToken, comparisonId);
  const scope = accessToken ? "site" : "demo";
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
          <Link className="button" href={`/workspace/investigations?scope=${scope}`}>View investigations</Link>
          {accessToken && <Link href="/workspace/optimization?scope=demo">Campus demo replays</Link>}
        </div>
      </div>
      {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
      {!comparisons && !error && <p role="status">Loading saved comparisons…</p>}
      {comparisons && !selected && (
        <section>
          <h2>{comparisonId ? "Comparison unavailable" : "No applied corrections yet"}</h2>
          <p>{comparisonId ? "This comparison is unavailable in the current run." : "Open an investigation, review its corrective preview, and select Apply in simulation."}</p>
        </section>
      )}
      {selected && (
        <section>
          <div className="page-heading">
            <h2>{selected.room_name} after-hours load</h2>
            {!accessToken && <Link className="button button-primary" href={{ pathname: "/workspace/twin", query: { comparison: selected.id } }}>View in 3D Digital Twin</Link>}
          </div>
          <p>{dateTime.format(new Date(selected.starts_at))} to {time.format(new Date(selected.ends_at))} IST</p>
          {comparisons && comparisons.length > 1 && (
            <ul aria-label="Saved comparisons">
              {comparisons.map((item) => (
                <li key={item.id}><Link aria-current={item.id === selected.id ? "true" : undefined} href={{ pathname: "/workspace/optimization", query: { scope, comparison: item.id } }}>{item.room_name} · {dateTime.format(new Date(item.starts_at))} IST</Link></li>
              ))}
            </ul>
          )}
          <div className="comparison-grid">
            <RunSummary title="Original run" metrics={selected.original} />
            <RunSummary title="Corrected replay" metrics={selected.corrected} corrected />
          </div>
          <p className="comparison-result">Simulated reduction of <strong>{decimal.format(selected.avoided_kwh)} kWh</strong> and <strong>₹{decimal.format(selected.avoided_inr)}</strong>{selected.rate_inr_per_kwh !== undefined && <> at ₹{decimal.format(selected.rate_inr_per_kwh)}/kWh</>}.</p>
          {selected.tariff && <p>Priced using the site tariff saved with this replay. The table shows the rate applied to each interval.</p>}
          <p>Both use the same room, timestamps, and simulated conditions. The corrected replay switches off the injected load and preserves the {decimal.format(selected.standby_kw)} kW standby model. The alert threshold is {decimal.format(selected.threshold_kw)} kW. The original run is preserved.</p>
          <table>
            <caption>Matched meter intervals</caption>
            <thead><tr><th scope="col">Interval start (IST)</th><th scope="col">Original (kW)</th><th scope="col">Corrected (kW)</th>{selected.tariff && <th scope="col">Applied rate (₹/kWh)</th>}</tr></thead>
            <tbody>{selected.readings.map((point) => (
              <tr key={point.starts_at}><th scope="row">{time.format(new Date(point.starts_at))}</th><td>{decimal.format(point.original_kw)}</td><td>{decimal.format(point.corrected_kw)}</td>{selected.tariff && <td>{point.rate_inr_per_kwh === undefined ? "—" : decimal.format(point.rate_inr_per_kwh)}</td>}</tr>
            ))}</tbody>
          </table>
          <p><Link href={{ pathname: "/workspace/investigations", query: { scope, alert: selected.alert_id } }}>Open source investigation</Link>{accessToken && comparisonId && <> · <Link href="/workspace/optimization?scope=site">View saved site replays</Link></>}</p>
        </section>
      )}
    </main>
  );
}
