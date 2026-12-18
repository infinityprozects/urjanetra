"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Site } from "../setup/site-config";
import { readAccountSite, useAccount } from "../auth/account";
import type { DemoAlert } from "./demo-alert";

type Snapshot = {
  name: string;
  location?: string;
  virtual_ts: string;
  timezone: string;
  rate_inr_per_kwh: number;
  totals: {
    power_kw: number;
    energy_today_kwh: number;
    cost_today_inr: number;
    peak_today_kw: number;
  };
  rooms: { id: string; name: string; power_kw: number; energy_today_kwh: number }[];
  history_today: { start_ts: string; duration_s: number; avg_kw: number; energy_kwh: number }[];
};

const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export default function Workspace() {
  const { client, session, error } = useAccount();
  return <Dashboard key={session?.user.id ?? (session === undefined && !error ? "loading" : "guest")} client={client} userId={session?.user.id} accessToken={session?.access_token} checking={session === undefined && !error} />;
}

function Dashboard({ client, userId, accessToken, checking }: { client: ReturnType<typeof useAccount>["client"]; userId?: string; accessToken?: string; checking: boolean }) {
  const [sector, setSector] = useState("session");
  const [reading, setReading] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [run, setRun] = useState<{ id: string; running: boolean; speed: number; alerts?: DemoAlert[] }>();
  const [site, setSite] = useState<Site | null>();
  const [siteError, setSiteError] = useState("");

  useEffect(() => {
    if (checking) return;
    if (!client || !userId) { setSite(null); return; }
    const controller = new AbortController();
    readAccountSite(client, userId, controller.signal).then((saved) => {
      if (controller.signal.aborted) return;
      if (saved) setSector("site");
      setSite(saved);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      setSiteError(failure.message);
      setSite(null);
    });
    return () => controller.abort();
  }, [checking, client, userId]);

  useEffect(() => {
    if (site === undefined) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      try {
        if (sector === "site" && site && accessToken) {
          const response = await fetch("/api/site/run", {
            headers: { Authorization: `Bearer ${accessToken}` }, signal: controller.signal, cache: "no-store",
          });
          const result = await response.json();
          if (controller.signal.aborted) return;
          if (!response.ok) throw new Error(result.message);
          const { id, running, speed, snapshot, alerts } = result;
          setRun({ id, running, speed, alerts });
          setReading(snapshot);
          setError("");
          return;
        }
        if (sector === "session") {
          const session = await fetch("/api/demo/run", { signal: controller.signal });
          if (session.ok) {
            const { id, running, speed, snapshot } = await session.json();
            if (controller.signal.aborted) return;
            setRun({ id, running, speed });
            setReading(snapshot);
            setError("");
            return;
          }
          if (session.status !== 404) {
            const body = await session.json();
            throw new Error(body.message ?? "Could not load the Lab run.");
          }
        }
        const preset = sector === "session" ? "education" : sector;
        const response = await fetch(`/api/demo/${preset}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message);
        if (controller.signal.aborted) return;
        setRun(undefined);
        setReading(body);
        setError("");
      } catch (failure) {
        if (controller.signal.aborted) return;
        setError(failure instanceof Error ? failure.message : "Could not load readings.");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
      }
    }

    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [accessToken, sector, site]);

  return (
    <main id="main-content">
      <div className="page-heading">
        <div>
          <h1>Energy Overview</h1>
          <p>Track room demand, energy use, and estimated electricity costs.</p>
          <Link href={site ? "/workspace/settings" : "/setup"}>{site ? "Edit site settings" : "Set up your site"}</Link>
        </div>
        <label>
          Data source{" "}
          <select value={sector} onChange={(event) => {
            setReading(undefined);
            setRun(undefined);
            setError("");
            setSector(event.target.value);
          }}>
            {site && <option value="site">My configured site</option>}
            <option value="session">Campus demo run</option>
            <option value="education">Education preset</option>
            <option value="residential">Residential preset</option>
            <option value="industrial">Industrial preset</option>
            <option value="commercial">Commercial preset</option>
          </select>
        </label>
      </div>
      {siteError && <p role="alert">Could not load your account site. {siteError}</p>}
      {error && <p role="alert">{error} Retrying automatically.{reading && " Showing the last reading."} {sector === "session" && "You can also select a sector preset."}</p>}
      {!reading && !error && <p role="status">Loading simulated readings…</p>}
      {reading && (
        <section aria-labelledby="site">
          <h2 id="site">{reading.name}</h2>
          {reading.location && <p>{reading.location} · Configured site</p>}
          <p>
            Simulated readings · {new Date(reading.virtual_ts).toLocaleTimeString("en-IN", { timeZone: reading.timezone })} IST
            {run && <> · <Link href={sector === "site" ? "/workspace/lab" : "/workspace/lab?scope=demo"}>{run.running ? "Lab running" : "Lab paused"} at {run.speed}×</Link></>}
          </p>
          {sector === "site" && run && <p>Run <code>{run.id}</code></p>}
          {sector === "session" && !run && <p>Showing the campus preset. <Link href="/workspace/lab?scope=demo">Start your own run in the Lab.</Link></p>}
          <dl className="metrics">
            <div><dt>Current load</dt><dd>{number.format(reading.totals.power_kw)} kW</dd></div>
            <div><dt>Energy today</dt><dd>{number.format(reading.totals.energy_today_kwh)} kWh</dd></div>
            <div><dt>Estimated cost today</dt><dd>₹{number.format(reading.totals.cost_today_inr)}</dd></div>
            <div><dt>Peak today</dt><dd>{number.format(reading.totals.peak_today_kw)} kW</dd></div>
          </dl>
          <p>Demo tariff ₹{reading.rate_inr_per_kwh}/kWh</p>
          {sector === "site" && run?.alerts && (
            <section aria-labelledby="site-meter-alerts">
              <h3 id="site-meter-alerts">Site meter alerts</h3>
              {run.alerts.length === 0 ? <p>No after-hours alerts for this run.</p> : (
                <ul>{run.alerts.slice(0, 5).map((alert) => (
                  <li key={alert.id}>
                    <Link href={{ pathname: "/workspace/investigations", query: { scope: "site", alert: alert.id } }}>
                      After-hours demand in {alert.room_name}
                    </Link>{" · "}{number.format(alert.observed_avg_kw)} kW over {alert.duration_min} min
                  </li>
                ))}</ul>
              )}
              <Link href="/workspace/investigations?scope=site">View site investigations</Link>
            </section>
          )}
          <table>
            <caption>Room readings</caption>
            <thead><tr><th scope="col">Room</th><th scope="col">Load (kW)</th><th scope="col">Today (kWh)</th></tr></thead>
            <tbody>{reading.rooms.map((room) => (
              <tr key={room.id}><th scope="row">{room.name}</th><td>{number.format(room.power_kw)}</td><td>{number.format(room.energy_today_kwh)}</td></tr>
            ))}</tbody>
          </table>
          <table>
            <caption>Hourly demand today (IST)</caption>
            <thead><tr><th scope="col">Hour starting</th><th scope="col">Average load (kW)</th><th scope="col">Energy (kWh)</th></tr></thead>
            <tbody>{reading.history_today.length === 0 && (
              <tr><td colSpan={3}>No elapsed readings today.</td></tr>
            )}{reading.history_today.map((hour) => (
              <tr key={hour.start_ts}>
                <th scope="row">
                  {new Date(hour.start_ts).toLocaleTimeString("en-IN", { timeZone: reading.timezone, hour: "2-digit", minute: "2-digit", hour12: false })}
                  {hour.duration_s < 3600 && " (in progress)"}
                </th>
                <td>{number.format(hour.avg_kw)}</td>
                <td>{number.format(hour.energy_kwh)}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}
    </main>
  );
}
