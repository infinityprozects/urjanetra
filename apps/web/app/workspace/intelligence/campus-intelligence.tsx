"use client";

import Link from "next/link";
import { useState } from "react";
import { useDemandForecast } from "../use-demand-forecast";
import ForecastAlerts from "./forecast-alerts";
import SubmeteringView from "./submetering";

const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" });

export default function Intelligence() {
  const { forecast, noRun, error, limit, setLimit, retry } = useDemandForecast(true, "", 8000);
  const [draft, setDraft] = useState<string>();
  const chartMax = forecast ? Math.max(forecast.peak.predicted_kw, forecast.limit_kw) * 1.12 : 1;

  return (
    <main id="main-content">
      <div className="page-heading">
        <div>
          <h1>Energy Intelligence</h1>
          <p>24-hour demand forecast and accuracy on simulated meter history.</p>
        </div>
        <Link className="button" href="/workspace/lab?scope=demo">Open Simulation Lab</Link>
      </div>
      <nav className="intelligence-sections" aria-label="Energy Intelligence sections">
        <a href="#forecast">Demand forecast</a>
        <a href="#submetering">Virtual submetering</a>
        <a href="#fingerprints">Energy fingerprints</a>
      </nav>
      {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
      {noRun && <p><Link href="/workspace/lab?scope=demo">Start a demo run</Link> to forecast site demand.</p>}
      {!forecast && !noRun && !error && <p role="status">Loading demand forecast…</p>}
      {forecast && (
        <>
          <section id="forecast" aria-labelledby="forecast-title">
            <h2 id="forecast-title">{forecast.site_name} demand forecast</h2>
            <p>Next 24 full hours · {dateTime.format(new Date(forecast.hours[0].starts_at))} to {dateTime.format(new Date(forecast.hours[23].ends_at))} IST</p>
            <dl className="metrics">
              <div><dt>Expected peak hourly demand</dt><dd>{number.format(forecast.peak.predicted_kw)} kW</dd></div>
              <div><dt>Peak interval starts</dt><dd>{dateTime.format(new Date(forecast.peak.starts_at))} IST</dd></div>
              <div><dt>Predicted breach windows</dt><dd>{forecast.alerts.length}</dd></div>
            </dl>
            <p className="forecast-legend">Hourly average demand (kW) · Amber bars exceed the dashed limit line.</p>
            <div className="forecast-chart" aria-hidden="true">
              <div className="forecast-limit-line" style={{ bottom: `${forecast.limit_kw / chartMax * 100}%` }} />
              {forecast.hours.map((hour) => (
                <div key={hour.starts_at} className={hour.predicted_kw > forecast.limit_kw ? "forecast-bar over-limit" : "forecast-bar"}
                  style={{ height: `${hour.predicted_kw / chartMax * 100}%` }}
                  title={`${dateTime.format(new Date(hour.starts_at))} IST · ${number.format(hour.predicted_kw)} kW`} />
              ))}
            </div>
            <div className="forecast-axis" aria-hidden="true">
              {[0, 6, 12, 18, 23].map((index) =>
                <span key={index}>{time.format(new Date(forecast.hours[index].starts_at))}</span>
              )}
            </div>
            <details>
              <summary>View hourly forecast and baseline</summary>
              <table>
                <caption>Hourly average site demand</caption>
                <thead><tr><th scope="col">Hour starts (IST)</th><th scope="col">Forecast (kW)</th><th scope="col">Baseline (kW)</th><th scope="col">Demand limit</th></tr></thead>
                <tbody>{forecast.hours.map((hour) => (
                  <tr key={hour.starts_at}><th scope="row">{dateTime.format(new Date(hour.starts_at))}</th><td>{number.format(hour.predicted_kw)}</td><td>{number.format(hour.baseline_kw)}</td><td>{hour.predicted_kw > forecast.limit_kw ? "Predicted breach" : "Within limit"}</td></tr>
                ))}</tbody>
              </table>
            </details>
          </section>
          <section id="predicted-alerts" aria-labelledby="predicted-title">
            <h2 id="predicted-title">Predicted limit breaches</h2>
            <form className="forecast-limit-form" onSubmit={(event) => {
              event.preventDefault();
              if (draft === undefined) return;
              const next = Number(draft);
              if (next > 0 && next <= 10000) { setLimit(next); setDraft(undefined); }
            }}>
              <label>Hourly demand limit (kW){" "}
                <input type="number" required min="0.01" max="10000" step="0.01" value={draft ?? limit} onChange={(event) => setDraft(event.target.value)} />
              </label>
              <button type="submit">Update limit</button>
            </form>
            <p>This browser’s limit also applies to predicted alerts in Simulation Lab.</p>
            <ForecastAlerts forecast={forecast} />
          </section>
          <section aria-labelledby="accuracy-title">
            <h2 id="accuracy-title">Forecast accuracy</h2>
            <p>Tested on {forecast.evaluation.test_hours} held-out hours from {dateTime.format(new Date(forecast.evaluation.test_starts_at))} to {dateTime.format(new Date(forecast.evaluation.test_ends_at))} IST. Both methods used earlier observations for this test.</p>
            <table>
              <caption>Held-out errors · lower is better</caption>
              <thead><tr><th scope="col">Method</th><th scope="col">MAE (kW)</th><th scope="col">RMSE (kW)</th><th scope="col">WAPE</th></tr></thead>
              <tbody>{[
                ["Weekday/weekend hourly median", forecast.evaluation.model],
                ["Same hour last week", forecast.evaluation.baseline],
              ].map(([name, score]) => typeof score !== "string" && (
                <tr key={String(name)}><th scope="row">{String(name)}</th><td>{number.format(score.mae_kw)}</td><td>{number.format(score.rmse_kw)}</td><td>{score.wape_pct === null ? "—" : `${number.format(score.wape_pct)}%`}</td></tr>
              ))}</tbody>
            </table>
            <p>The evaluation trains on {forecast.evaluation.train_hours} earlier hours. The live forecast refits on all completed history through {dateTime.format(new Date(forecast.history_cutoff_ts))} IST. Results come from synthetic history. Future fault events and instantaneous spikes are outside this hourly model.</p>
          </section>
        </>
      )}
      <SubmeteringView />
    </main>
  );
}
