"use client";

import HourPlayer from "./hour-player";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useAccount } from "../../auth/account";
import type { SiteRoom } from "../../setup/site-config";
import { tariffQuery, useDemoTariff } from "../use-demo-tariff";

const RoomMap = dynamic(() => import("./room-map"), { ssr: false });
const number = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });
const inputTime = (stamp: number) => new Date((stamp + 19800) * 1000).toISOString().slice(0, 16);
const display = (stamp: number) => inputTime(stamp).replace("T", " ") + " IST";
const parse = (s: string) => Date.parse(s + ":00+05:30") / 1000;
type Metrics = { kwh: number; cost_inr: number; peak_kw: number; scheduled_room_minutes: number };
export type History = { start: number; end: number; earliest: number; latest: number; tracked_from: number | null;
  mode: string; baseline: Metrics; actual: Metrics; moves: { source: string; destination: string; start: number; end: number; delay: number }[];
  frames: { start: number; base: number[]; actual: number[]; rate: number; version: number }[];
  versions: { name: string; rooms: Pick<SiteRoom,"id"|"name"|"equipment"|"footprint">[] }[] };

export default function HistoryTwin({ source }: { source: string }) {
  const { session, error } = useAccount();
  return <main id="main-content"><h1>Energy Time Machine</h1>
    <nav><Link href={`/workspace/twin?view=live&source=${source}`}>Live Twin</Link>{" · "}
      <Link href={`/workspace/twin?view=forecast&source=${source}`}>24-hour forecast</Link>
      {source === "site" && <>{" · "}<Link href="/workspace/twin?view=optimized">Optimized future</Link></>}</nav>
    {source !== "site" || session ? <HistoryWindow key={source + (session?.user.id ?? "")} source={source} token={source === "site" ? session?.access_token : undefined} />
      : error ? <p role="alert">{error}</p> : session === undefined ? <p>Checking sign-in…</p> : <Link href="/auth">Sign in to explore your site history</Link>}
  </main>;
}

function HistoryWindow({ source, token }: { source: string; token?: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const { tariff } = useDemoTariff();
  const query = source === "site" ? new URLSearchParams() : tariffQuery(tariff);
  const mode = source === "site" && params.get("mode") !== "events" ? "schedule" : "events";
  query.set("view","history"); query.set("mode",mode);
  for (const key of ["start","end"]) if (params.has(key)) query.set(key,params.get(key)!);
  const endpoint = (source === "site" ? "/api/site/run" : source === "session" ? "/api/demo/run" : "/api/demo/" + source) + "?" + query;
  const [data,setData] = useState<History>();
  const [error,setError] = useState("");
  const [attempt,retry] = useState(0);
  const [from,setFrom] = useState("");
  const [to,setTo] = useState("");
  function navigate(start?: number, end?: number, method = mode) {
    const next = new URLSearchParams({view:"history",source,mode:method});
    if (start !== undefined && end !== undefined) { next.set("start",String(start)); next.set("end",String(end)); }
    router.replace("/workspace/twin?" + next, {scroll:false});
    if (!params.has("start") && start === undefined) retry(v => v + 1);
  }
  useEffect(() => {
    const abort = new AbortController();
    setData(undefined); setError("");
    fetch(endpoint, { headers: token ? { Authorization: "Bearer " + token } : {}, cache:"no-store",signal:abort.signal })
      .then(async res => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.message || "History unavailable.");
        if (!abort.signal.aborted) { setData(body); setFrom(inputTime(body.start)); setTo(inputTime(body.end)); }
      }).catch(e => { if (!abort.signal.aborted) setError(e.message); });
    return () => abort.abort();
  }, [endpoint,token,attempt]);
  return <><p>Compare completed five-minute simulation intervals in the current simulation month. Choose up to 24 hours.</p>
    {error && <p role="alert">{error} <button onClick={() => retry(v=>v+1)}>Retry</button></p>}
    <button onClick={() => navigate()}>Latest hour</button>
    {data ? <><form onSubmit={e => { e.preventDefault(); navigate(parse(from),parse(to)); }}>
      <label>Start (IST) <input required type="datetime-local" step="300" min={inputTime(data.earliest)} max={to} value={from} onChange={e=>setFrom(e.target.value)} /></label>{" "}
      <label>End (IST) <input required type="datetime-local" step="300" min={from} max={inputTime(data.latest)} value={to} onChange={e=>setTo(e.target.value)} /></label>{" "}
      <button>Compare window</button></form>
      <button disabled={data.start <= data.earliest} onClick={() => navigate(Math.max(data.earliest,2*data.start-data.end),data.start)}>Previous window</button>{" "}
      <button disabled={data.end >= data.latest} onClick={() => navigate(data.end,Math.min(data.latest,2*data.end-data.start))}>Next window</button>
      {source === "site" && <p><label>Compare with <select value={mode} onChange={e=>navigate(data.start,data.end,e.target.value)}>
        <option value="schedule">Original schedule</option><option value="events">Run without injected demand</option></select></label></p>}
      {source === "site" && (data.tracked_from === null || data.start < data.tracked_from) && <p>Intervals before configuration tracking began are reconstructed using the earliest available site settings.</p>}
      <Playback data={data} />
    </> : !error && <p role="status">Loading historical readings…</p>}</>;
}

function Playback({data}:{data: History}) {
  const [index,setIndex] = useState(0);
  const [roomId,select] = useState("");
  const [building,setBuilding] = useState(false);
  const frame = data.frames[index];
  if (!frame) return <p>The simulation month has no completed intervals yet.</p>;
  const version = data.versions[frame.version];
  const selected = version.rooms.find(r=>r.id === roomId) ?? version.rooms[0];
  const baseline = data.mode === "schedule" ? "Original schedule" : "Without injected demand";
  const peak = Math.max(...data.frames.map(f=>Math.max(...f.actual,...f.base)));
  const metrics: [keyof Metrics,string][] = [["kwh","Energy (kWh)"],["cost_inr","Energy cost (₹)"],["peak_kw","Peak demand (kW)"],["scheduled_room_minutes","Scheduled room-minutes"]];
  return <section><h2>{version.name}</h2>
    <table><caption>Whole window · {display(data.start)} to {display(data.end)}</caption>
    <thead><tr><th>Measure</th><th>{baseline}</th><th>Simulated run</th><th>Change</th></tr></thead>
    <tbody>{metrics.map(([key,label])=><tr key={key}><th scope="row">{label}</th><td>{number.format(data.baseline[key])}</td><td>{number.format(data.actual[key])}</td><td>{number.format(data.actual[key]-data.baseline[key])}</td></tr>)}</tbody></table>
    {data.moves.map((m,i)=><p key={i}>{m.source} → {m.destination} · {display(m.start)} to {display(m.end)} moved to {display(m.start+m.delay)}.</p>)}
    <HourPlayer index={index} select={setIndex} count={data.frames.length} label="Historical interval" time={display(frame.start)} />
    <p>{display(frame.start)} · Interval {index+1} of {data.frames.length} · ₹{number.format(frame.rate)}/kWh</p>
    <div className="twin-grid">{([["base",baseline],["actual","Simulated run"]] as const).map(([side,title])=><section key={side}><h3>{title}</h3>
      <RoomMap interval inspected={selected.id} onInspect={select} building={building} onBuilding={setBuilding} scaleKw={peak}
        rooms={version.rooms.map((r,i)=>({...r,power_kw:frame[side][i]}))} /></section>)}</div>
    <h3>{selected.name} equipment</h3>
    {selected.equipment.length ? <ul>{selected.equipment.map((e,i)=><li key={i}>{e.name} · {e.standby_kw} kW standby + {e.additional_kw} kW operating load</li>)}</ul> : <p>No equipment configured.</p>}
    <table><caption>Room demand at {display(frame.start)} (kW)</caption><thead><tr><th>Room</th><th>{baseline}</th><th>Simulated run</th><th>Change</th></tr></thead>
      <tbody>{version.rooms.map((r,i)=><tr key={r.id}><th scope="row"><button onClick={()=>select(r.id)}>{r.name}</button></th><td>{number.format(frame.base[i])}</td><td>{number.format(frame.actual[i])}</td><td>{number.format(frame.actual[i]-frame.base[i])}</td></tr>)}</tbody></table>
  </section>;
}
