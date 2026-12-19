"use client";

import ProfileChart from "./profile-chart";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../../auth/account";
import { useDemandForecast } from "../use-demand-forecast";
import CampusIntelligence from "./campus-intelligence";

type Pattern = { starts: number; active_min: number; duration_min: number | null; startup_kw: (number | null)[]; intensity_kw: number | null };
type Group = { profile?: Analysis["daily"]; latest_normal_kw?: number; name: string; kw: number; mae: number; p90: number; energy_kwh: number; normal_kwh: number; threshold_kw: number; observed: Pattern; normal: Pattern; previous: Pattern; previous_kwh: number };
type Score = { mae_kw: number; rmse_kw: number; wape_pct: number | null };
type Analysis = {
  support: { samples: number; neighbors: number; min_kw: number; max_kw: number; in_range: boolean };
  site: string; as_of: string; interval_start: string; rooms: { id: string; name: string }[]; aggregate_kw: number; groups: Group[];
  energy_kwh: number; previous_kwh: number; peak_kw: number; daily: { start: string; kw: number; previous_kw: number; normal_kw: number }[];
  fingerprint: { streak_min: number; longest_min: number; normal_kwh: number; known_shifts: number; episodes: { start: string; minutes: number }[] };
  forecast: { start: string; kw: number }[]; outlook: { start: string; energy_kwh: number; peak_kw: number }[];
  performance: { test_samples: number; test_start: string; test_end: string; training_days: number;
    detection: { tp: number; fp: number; fn: number; precision: number | null; recall: number | null };
    household: { dataset: string; train: string; test: string; test_samples: number; circuits: { name: string; mae_kw: number; calendar_mae_kw: number }[] };
    forecasts: { name: string; test_hours: number; model: Score; baseline: Score }[] };
};
const format = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const n = (value: number | null) => value === null ? "—" : format.format(value);
const time = (value: string) => new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const tabs = ["Consumption", "Virtual submetering", "Fingerprints", "Forecasting", "Model performance"];

export default function Intelligence({ scope }: { scope?: string }) {
  const { session, error } = useAccount();
  if (scope === "campus-report") return <CampusIntelligence />;
  if (scope === "demo") return <Dashboard />;
  if (session === undefined && !error) return <main><h1>Energy Intelligence</h1><p role="status">Checking site access…</p></main>;
  if (!session) return scope === "site" ? <main><h1>Energy Intelligence</h1><Link href="/auth">Sign in to inspect your site</Link></main> : <Dashboard />;
  return <Dashboard key={session.user.id} token={session.access_token} />;
}

function Dashboard({ token }: { token?: string }) {
  const [room, select] = useState("");
  const [tab, show] = useState(tabs[2]);
  const [data, setData] = useState<Analysis>();
  const [areas, setAreas] = useState<Analysis["rooms"]>([]);
  const [error, fail] = useState("");
  const [missing, setMissing] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    setData(undefined); fail(""); setMissing(false);
    async function load() {
      try {
        const query = new URLSearchParams({ view: "intelligence" });
        if (room) query.set("room_id", room);
        const response = await fetch((token ? "/api/site/run?" : "/api/demo/run?") + query, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store", signal: abort.signal });
        const body = await response.json();
        if (abort.signal.aborted) return;
        if (!response.ok) { setMissing(response.status === 404 && !room); throw Error(body.message); }
        setData(body); setAreas(body.rooms); fail("");
      } catch (e) { if (!abort.signal.aborted) fail(e instanceof Error ? e.message : "Could not load meter analysis."); }
      if (!abort.signal.aborted) timer = setTimeout(load, 30000);
    }
    void load();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [room, revision, token]);
  return <main id="main-content" className="site-intelligence"><header className="work-context"><strong>{data?.site ?? (token ? "My site" : "Campus demo")}</strong> · Simulated site {data && <time>{time(data.as_of)} IST</time>}</header><div className="page-heading"><div><h1>Energy Intelligence</h1>
    </div><label>Meter scope <select value={room} onChange={e => select(e.target.value)}><option value="">Whole site</option>
      {areas.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label></div>
    <nav className="work-tabs" aria-label="Site intelligence sections">{tabs.map(t => <button aria-pressed={t === tab} key={t} onClick={() => show(t)}>{t}</button>)}</nav>
    {error && <p role="alert">{error} {missing && <Link href={token ? "/setup" : "/workspace/lab?scope=demo"}>{token ? "Set up a site" : "Start a demo run"}</Link>}</p>}
    {!data && !error && <p role="status">Analysing meter readings…</p>}
    {data && <section key={room + tab} aria-label={tab}>{tab!==tabs[2] && <h2>{tab}</h2>}
      {tab === tabs[0] && <><dl className="consumption-kpis"><div><dt>Last 24 hours</dt><dd>{n(data.energy_kwh)} kWh</dd></div><div><dt>Previous 24 hours</dt><dd>{n(data.previous_kwh)} kWh</dd></div>
        <div><dt>Peak five-minute demand</dt><dd>{n(data.peak_kw)} kW</dd></div></dl>
        <Bars values={data.daily.map(h => h.kw)} label="Hourly average demand over the last 24 hours" />
        <details><summary>Compare hourly readings</summary><table><caption>Hourly averages (kW)</caption><thead><tr><th>Start (IST)</th><th>Observed</th><th>Previous day</th><th>Matched normal</th></tr></thead>
        <tbody>{data.daily.map(h => <tr key={h.start}><th>{time(h.start)}</th><td>{n(h.kw)}</td><td>{n(h.previous_kw)}</td><td>{n(h.normal_kw)}</td></tr>)}</tbody></table></details></>}
      {tab === tabs[1] && <><p>Aggregate meter: <strong>{n(data.aggregate_kw)} kW</strong> in the five minutes starting {time(data.interval_start)} IST.</p>
        <table><caption>Estimated equipment-group load</caption><thead><tr><th>Equipment group</th><th>Latest (kW)</th><th>Last day (kWh)</th><th>Held-out MAE (kW)</th><th>90th percentile absolute error (kW)</th></tr></thead>
        <tbody>{data.groups.map((g,i) => <tr key={i}><th>{g.name}</th><td>{n(g.kw)}</td><td>{n(g.energy_kwh)}</td><td>{n(g.mae)}</td><td>{n(g.p90)}</td></tr>)}</tbody></table>
        <p>{data.support.neighbors} nearest calibration readings used from {data.support.samples} matching slots ({n(data.support.min_kw)}–{n(data.support.max_kw)} kW). {data.support.in_range ? "The current aggregate is within that observed range." : "The current aggregate is outside that range; the equipment split is less certain."}</p>
        <p>Estimates use this meter’s current and previous aggregate readings and comparable weekday or weekend time slots. Calibration uses synthetic device-rating shares. Groups that run together can be indistinguishable. Unknown residual is the demand left over after allocation; historical error describes performance on normal simulation intervals.</p></>}
      {tab === tabs[2] && <Fingerprints data={data} demo={!token} />}
      {tab === tabs[3] && <Forecast data={data} demo={!token} />}
      {tab === tabs[4] && <Performance data={data} />}
    </section>}<footer className="intel-foot"><button onClick={()=>refresh(v=>v+1)}>Refresh readings</button><Link href={token?"/workspace/intelligence?scope=demo":"/workspace/intelligence?scope=campus-report"}>{token?"Campus demonstration":"Campus forecast and alert report"}</Link></footer></main>;
}

function Bars({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, .001);
  return <figure><figcaption>{label} (kW)</figcaption><div className="forecast-chart" aria-hidden="true">{values.map((v,i) =>
    <div key={i} className="forecast-bar" style={{ height: `${100*v/max}%` }} title={n(v) + " kW"} />)}</div></figure>;
}

function Fingerprints({ data, demo }: { data: Analysis; demo: boolean }) {
  const [index, select] = useState(0);
  const g = data.groups[index], f = data.fingerprint;
  if(!g)return <p>No appliance estimates available.</p>;
  return <><div className="finger-banner"><strong>{f.streak_min>=15?"Sustained increase in meter demand":"Meter demand fingerprint"}</strong><span>{f.streak_min>=15?"Warning":"Simulated estimate"}</span>Compared with matched normal</div>
    <div className="finger-main"><article><h2>Energy fingerprint — {g.profile?g.name:"Aggregate demand"}</h2><ProfileChart rows={g.profile??data.daily}/></article>
    <aside><label>Appliance group <select value={index} onChange={e=>select(Number(e.target.value))}>{data.groups.map((v,i)=><option key={i} value={i}>{v.name}</option>)}</select></label>
    <dl className="finger-values">{[["Current",g.kw],["Matched normal",g.latest_normal_kw],["Change",g.latest_normal_kw==null?undefined:g.kw-g.latest_normal_kw]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{typeof v==="number"?n(v)+" kW":"—"}</dd></div>)}</dl>
    <p>Time above meter reference · {f.streak_min} min</p><p>Source · Estimated from simulated meter readings</p>
    <Link className="action primary" href={`/workspace/investigations?scope=${demo?"demo":"site"}`}>View investigation →</Link></aside></div>
    <div className="finger-lower"><article><h3>24-hour profile</h3><ProfileChart rows={g.profile??data.daily} compact/></article><article><h3>Estimated appliance groups</h3>{data.groups.map((item,i)=><button key={i} onClick={()=>select(i)} aria-pressed={i===index}>{item.name}</button>)}</article><article>
    <table><caption>Daily operating fingerprint · {g.name}</caption><thead><tr><th>Signature</th><th>Last 24 hours</th><th>Previous 24 hours</th><th>Matched normal</th></tr></thead><tbody>
    {([["Starts", "starts"], ["Minutes above operating threshold", "active_min"], ["Median completed cycle (min)", "duration_min"], ["Energy per active hour (kWh/h)", "intensity_kw"]] as const).map(([label,key]) =>
      <tr key={key}><th>{label}</th><td>{n(g.observed[key])}</td><td>{n(g.previous[key])}</td><td>{n(g.normal[key])}</td></tr>)}
    <tr><th>Startup rise at 0 / 5 / 10 min (kW)</th><td>{g.observed.startup_kw.map(n).join(" / ")}</td><td>{g.previous.startup_kw.map(n).join(" / ")}</td><td>{g.normal.startup_kw.map(n).join(" / ")}</td></tr>
    <tr><th>Energy (kWh)</th><td>{n(g.energy_kwh)}</td><td>{n(g.previous_kwh)}</td><td>{n(g.normal_kwh)}</td></tr></tbody></table>
    </article></div><details><summary>Fingerprint evidence</summary><p>Meter energy {n(data.energy_kwh)} kWh · matched normal {n(f.normal_kwh)} kWh · {f.known_shifts} approved moves · longest excess {f.longest_min} min.</p>{f.episodes.map(e=><p key={e.start}>{time(e.start)} IST · {e.minutes} min</p>)}<p>Starts cross {n(g.threshold_kw)} kW. Partial cycles at window boundaries are excluded from duration. A dash means no corresponding observation. Energy per active hour is a load-intensity proxy; physical efficiency requires a measurement of useful output.</p>
    </details></>;
}

function Forecast({ data, demo }: { data: Analysis; demo: boolean }) {
  const [horizon, setHorizon] = useState(1);
  const shared = useDemandForecast(false);
  const [limit, setLimit] = useState(demo ? String(shared.limit) : "14");
  const peak = data.forecast.reduce((a,b) => a.kw >= b.kw ? a : b);
  const valid = limit.trim() !== "" && Number(limit) > 0;
  const days = data.outlook.slice(0, horizon);
  return <><label>Forecast horizon <select value={horizon} onChange={e => setHorizon(Number(e.target.value))}>
    <option value={1}>24 hours</option><option value={7}>7 days</option><option value={30}>30 days</option></select></label>
    {horizon > 1 ? <><p>Projected energy: {n(days.reduce((sum,d) => sum + d.energy_kwh, 0))} kWh. These rolling 24-hour periods repeat learned weekday/weekend patterns and include dated approvals. Weather and equipment changes can affect longer projections.</p>
      <table><caption>Daily demand outlook</caption><thead><tr><th>24-hour period starts (IST)</th><th>Projected energy (kWh)</th><th>Peak hourly demand (kW)</th></tr></thead><tbody>{days.map(d => <tr key={d.start}><th>{time(d.start)}</th><td>{n(d.energy_kwh)}</td><td>{n(d.peak_kw)}</td></tr>)}</tbody></table>
    </> : <><p>Peak hourly forecast: <strong>{n(peak.kw)} kW</strong> at {time(peak.start)} IST. Approved operating windows are included.</p>
    <label>Demand limit (kW) <input type="number" min=".01" step="any" value={limit} onChange={e => { setLimit(e.target.value); const v = Number(e.target.value); if (demo && v > 0 && v <= 10000) shared.setLimit(v); }} /></label>
    <p>{valid ? data.forecast.filter(h => h.kw > Number(limit)).length + " forecast hours above the limit." : "Enter a positive demand limit."}</p>
    <Bars values={data.forecast.map(h => h.kw)} label="Next 24 full hourly averages" />
    <details><summary>View hourly predictions</summary><table><thead><tr><th>Hour starts (IST)</th><th>Demand (kW)</th><th>Limit status</th></tr></thead>
    <tbody>{data.forecast.map(h => <tr key={h.start}><th>{time(h.start)}</th><td>{n(h.kw)}</td><td>{valid ? h.kw > Number(limit) ? "Above limit" : "Within limit" : "—"}</td></tr>)}</tbody></table></details></>}
    <Link href={`/workspace/twin?view=forecast&source=${demo ? "session" : "site"}`}>Open forecast in the Twin</Link></>;
}

function Performance({ data }: { data: Analysis }) {
  const p = data.performance, d = p.detection, h = p.household;
  return <><h3>Site validation</h3><p>Submetering trained on {p.training_days} synthetic days and was evaluated on the next {p.test_samples} five-minute readings, from {time(p.test_start)} to {time(p.test_end)} IST. Per-group errors are in Virtual submetering.</p>
    <p>15-minute excess detector · Precision {n(d.precision)} · Recall {n(d.recall)} · {d.tp} true positives, {d.fp} false positives, {d.fn} missed. Evaluation uses paired clean and simulated excess-load blocks.</p>
    <table><caption>Hourly demand forecast · chronological seven-day holdout</caption><thead><tr><th>Room</th><th>Method</th><th>MAE (kW)</th><th>RMSE (kW)</th><th>WAPE (%)</th></tr></thead>
    <tbody>{p.forecasts.flatMap((f,i) => [f.model,f.baseline].map((score,j) => <tr key={i+"-"+j}><th>{f.name}</th><td>{j ? "Same hour last week" : "Calendar median"}</td><td>{n(score.mae_kw)}</td><td>{n(score.rmse_kw)}</td><td>{n(score.wape_pct)}</td></tr>))}</tbody></table>
    <h3>Measured household validation</h3><p>The same estimator was calibrated separately on one household’s three metered circuits ({h.train}) and tested on {h.test_samples} later five-minute readings ({h.test}). These errors describe that household.</p>
    <table><caption>Measured circuit MAE (kW)</caption><thead><tr><th>Circuit</th><th>Aggregate estimator</th><th>Calendar-only median</th></tr></thead>
    <tbody>{h.circuits.map(c => <tr key={c.name}><th>{c.name}</th><td>{n(c.mae_kw)}</td><td>{n(c.calendar_mae_kw)}</td></tr>)}</tbody></table>
    <p>Georges Hebrail and Alice Berard, UCI Machine Learning Repository, CC BY 4.0. <a href="https://doi.org/10.24432/C58K54">Household measurements and dataset details</a></p></>;
}
