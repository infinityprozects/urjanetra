"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Submetering = {
  starts_at: string;
  ends_at: string;
  aggregate_kw: number;
  groups: { name: string; estimated_kw: number; held_out_mae_kw: number }[];
  holdout_samples: number;
  training_days: number;
  fingerprint: {
    recent_avg_kw: number;
    normal_avg_kw: number;
    above_normal_minutes: number;
    groups: { name: string; recent_avg_kw: number; normal_avg_kw: number }[];
    intervals: { starts_at: string; observed_kw: number; normal_kw: number; upper_reference_kw: number }[];
  };
};

const size = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" });

export default function SubmeteringView() {
  const [data, setData] = useState<Submetering | null>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await fetch("/api/demo/run?view=submetering", { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (response.status === 404) setData(null);
        else if (response.ok) setData(body);
        else throw new Error(body.message ?? "Could not load submetering.");
        setError("");
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Could not load submetering.");
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 8000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [retry]);

  const fingerprint = data?.fingerprint;
  const unknown = data?.groups.find((group) => group.name === "Unknown");
  return (
    <>
      <section id="submetering" aria-labelledby="submetering-title">
        <h2 id="submetering-title">Virtual submetering</h2>
        {error && <p role="alert">{error} <button onClick={() => { setError(""); setRetry((value) => value + 1); }}>Retry</button>{data && " Showing the last estimates."}</p>}
        {data === undefined && !error && <p role="status">Estimating appliance groups…</p>}
        {data === null && <p><Link href="/workspace/lab?scope=demo">Start a campus demo run</Link> to estimate appliance-group demand.</p>}
        {data && (
          <>
            <p>Latest completed interval · {time.format(new Date(data.starts_at))}–{time.format(new Date(data.ends_at))} IST. Estimates use the aggregate campus meter and time context.</p>
            <dl className="metrics">
              <div><dt>Aggregate demand</dt><dd>{size.format(data.aggregate_kw)} kW</dd></div>
              {unknown && <div><dt>Unknown demand</dt><dd>{size.format(unknown.estimated_kw)} kW</dd></div>}
            </dl>
            <div className="submeter-stack" aria-hidden="true">
              {data.groups.map((group) => (
                <span key={group.name} style={{ flexGrow: group.estimated_kw }} title={`${group.name} · ${size.format(group.estimated_kw)} kW`} />
              ))}
            </div>
            <table>
              <caption>Estimated appliance groups and held-out error</caption>
              <thead><tr><th scope="col">Group</th><th scope="col">Estimated load (kW)</th><th scope="col">Held-out MAE (kW)</th></tr></thead>
              <tbody>{data.groups.map((group) => (
                <tr key={group.name}><th scope="row">{group.name}</th><td>{size.format(group.estimated_kw)}</td><td>{size.format(group.held_out_mae_kw)}</td></tr>
              ))}</tbody>
            </table>
            <p>Unknown is the portion of the meter reading the model could not allocate. The group estimates and Unknown add up to the meter reading before rounding.</p>
            <p>Trained on {data.training_days} clean simulated days and tested on {data.holdout_samples.toLocaleString("en-IN")} later five-minute intervals. The appliance-group labels are modeled, so these errors describe the campus simulation.</p>
          </>
        )}
      </section>
      <section id="fingerprints" aria-labelledby="fingerprints-title">
        <h2 id="fingerprints-title">Energy fingerprints</h2>
        {fingerprint ? (
          <>
            <p>Latest 60 simulated minutes compared with normal weekday or weekend readings at the same times.</p>
            <dl className="metrics">
              <div><dt>Recent aggregate average</dt><dd>{size.format(fingerprint.recent_avg_kw)} kW</dd></div>
              <div><dt>Normal aggregate average</dt><dd>{size.format(fingerprint.normal_avg_kw)} kW</dd></div>
              <div><dt>Consecutive minutes above reference</dt><dd>{fingerprint.above_normal_minutes} min</dd></div>
            </dl>
            <table>
              <caption>Recent group estimates against normal profiles</caption>
              <thead><tr><th scope="col">Group</th><th scope="col">Recent avg. (kW)</th><th scope="col">Normal avg. (kW)</th><th scope="col">Change (kW)</th></tr></thead>
              <tbody>{fingerprint.groups.map((group) => {
                const delta = group.recent_avg_kw - group.normal_avg_kw;
                return <tr key={group.name}><th scope="row">{group.name}</th><td>{size.format(group.recent_avg_kw)}</td><td>{size.format(group.normal_avg_kw)}</td><td>{delta >= .0005 ? "+" : ""}{size.format(Math.abs(delta) < .0005 ? 0 : delta)}</td></tr>;
              })}</tbody>
            </table>
            <details>
              <summary>View the aggregate fingerprint by interval</summary>
              <table>
                <caption>Campus load compared with its matched normal profile</caption>
                <thead><tr><th scope="col">Start (IST)</th><th scope="col">Observed (kW)</th><th scope="col">Typical (kW)</th><th scope="col">Upper reference (kW)</th></tr></thead>
                <tbody>{fingerprint.intervals.map((point) => (
                  <tr key={point.starts_at}><th scope="row">{time.format(new Date(point.starts_at))}</th><td>{size.format(point.observed_kw)}</td><td>{size.format(point.normal_kw)}</td><td>{size.format(point.upper_reference_kw)}</td></tr>
                ))}</tbody>
              </table>
            </details>
            <p>The upper reference uses the larger of the highest normal training reading and the typical reading plus 0.35 kW. Five-minute samples show sustained changes, with individual device startups outside this view.</p>
          </>
        ) : <p>Fingerprints appear with the campus submetering data.</p>}
      </section>
    </>
  );
}
