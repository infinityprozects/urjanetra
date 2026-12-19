"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, IndianRupee, Layers, TrendingUp, Zap } from "lucide-react";
import { tariffQuery, useDemoTariff } from "./use-demo-tariff";
import styles from "./overview.module.css";

const number = new Intl.NumberFormat("en-IN",{maximumFractionDigits:2});
const money = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
const date = (seconds:number) => new Date(seconds*1000).toLocaleDateString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",year:"numeric"});
const clock = (seconds:number) => new Date(seconds*1000).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const dateTime = (seconds:number) => date(seconds)+" "+clock(seconds)+" IST";

type Group = {
  id:string; name:string; kind:"site"|"building"|"floor"|"room"; current_kw:number;
  energy_kwh:number; cost_inr:number; peak_kw:number; avoidable_kwh:number;
  forecast_peak_kw:number; forecast_peak_at?:string;
  forecast:{start:number;kw:number}[];
  series:{start:number;duration_s:number;energy_kwh:number;avg_kw:number}[];
};
type Report = {site:string; virtual_ts:string; start:number; end:number; earliest:number; tracked_from?:number;
  run_id?:string; running?:boolean; speed?:number; bucket_seconds:number;
  projected_month:{kwh:number;cost_inr:number}; locations:Group[];
  tariff:{regular_rate_inr_per_kwh:number;discount_rate_inr_per_kwh:number;discount_enabled:boolean};
};
type Props = {source:string;token?:string;ownerId?:string};

export default function MeterReport({source,token,ownerId}:Props) {
  const [groupId, setGroupId] = useState("site");
  const [period, setPeriod] = useState("1");
  const [first,setFirst] = useState("");
  const [last,setLast] = useState("");
  const [custom,setCustom] = useState<{first:string;last:string}>();
  const [response,setResponse] = useState<{key:string;report:Report}>();
  const [error,setError] = useState("");
  const [retry,setRetry] = useState(0);
  const {tariff} = useDemoTariff();
  const query = source === "site" ? new URLSearchParams() : tariffQuery(tariff);
  query.set("view","monitor");
  if (ownerId) query.set("owner",ownerId);
  query.set("days",period === "custom" ? "1" : period);
  if (period === "custom" && custom) {query.set("first",custom.first);query.set("last",custom.last);}
  const key = query.toString();
  useEffect(()=>{
    const controller = new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    setError("");
    async function load(){
      try {
        const endpoint = source === "site" ? "/api/site/run" : source === "session" ? "/api/demo/run" : "/api/demo/"+source;
        const res = await fetch(endpoint+"?"+key,{signal:controller.signal,cache:"no-store",
          headers:source==="site"&&token ? {Authorization:"Bearer "+token} : undefined});
        const body=await res.json();
        if (ownerId && (res.status===401 || res.status===404) && !controller.signal.aborted) setResponse(undefined);
        if (!res.ok) throw Error(typeof body.message === "string" ? body.message : "Could not load meter report.");
        if (!controller.signal.aborted) {setResponse({key,report:body});setError("");}
      } catch (failure) {
        if(!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load meter report.");
      } finally {
        if(!controller.signal.aborted) timer=setTimeout(load,20000);
      }
    }
    void load();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[key,source,token,retry]);
  const report=response?.key===key ? response.report : undefined;
  const group = report?.locations.find(item=>item.id===groupId) ?? report?.locations.find(item=>item.id==="site");
  const rows = report?.locations.filter(item => item.kind === "building" || item.kind === "room").sort((a,b)=>b.energy_kwh-a.energy_kwh) ?? [];
  return <section className={styles.meterReport} aria-label="Location monitoring">
    <div className={styles.monitorControls}>
      <label>Location<select value={group?.id ?? groupId} onChange={e=>setGroupId(e.target.value)}>
        <option value="site">Entire site</option>
        {(["building","floor","room"] as const).map(kind=><optgroup key={kind} label={kind==="building"?"Buildings":kind==="floor"?"Floors":"Rooms"}>
          {report?.locations.filter(item=>item.kind===kind).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        </optgroup>)}
      </select></label>
      <label>Period<select value={period} onChange={e=>{setPeriod(e.target.value);setCustom(undefined);}}>
        <option value="1">Today</option><option value="7">Last 7 days</option><option value="31">Month to date</option><option value="custom">Custom dates</option>
      </select></label>
      {period==="custom" && <form onSubmit={e=>{e.preventDefault();setCustom({first,last});}}>
        <label>From (IST)<input type="date" required value={first} onChange={e=>setFirst(e.target.value)}/></label>
        <label>Through (IST)<input type="date" required min={first} value={last} onChange={e=>setLast(e.target.value)}/></label>
        <button>Apply dates</button>
      </form>}
    </div>
    {error && <p role="alert">{error}{report && " Showing the last report."} <button onClick={()=>setRetry(v=>v+1)}>Retry</button></p>}
    {!report && !error && <p role="status">Loading meter readings…</p>}
    {report && group && <>
      <p className={styles.monitorContext}><strong>{report.site} · {group.name}</strong> · {date(report.start)}–{dateTime(report.end)} · Simulated readings
        {ownerId && <> · {report.running ? "Running" : "Paused"} · {report.speed}× · Run {report.run_id}</>}</p>
      {report.tracked_from && report.start<report.tracked_from && <small>Readings before recorded configuration changes are reconstructed.</small>}
      <dl className={styles.metrics}>
        <div><dt><Zap/>Current load</dt><dd>{number.format(group.current_kw)} kW</dd></div>
        <div><dt><Layers/>Period energy</dt><dd>{number.format(group.energy_kwh)} kWh</dd></div>
        <div><dt><IndianRupee/>Estimated cost</dt><dd>{money.format(group.cost_inr)}</dd></div>
        <div><dt><TrendingUp/>Period peak</dt><dd>{number.format(group.peak_kw)} kW</dd></div>
      </dl>
      <div className={styles.monitorSummary}>
        <div><small>Site month-end projection</small><strong>{money.format(report.projected_month.cost_inr)}</strong>{!ownerId && (source==="site"||source==="session") && <Link href={"/workspace/billing"+(source!=="site"?"?scope=demo":"")}>Billing <ArrowRight size={14}/></Link>}</div>
        <div><small>Estimated event-related excess · period</small><strong>{number.format(group.avoidable_kwh)} kWh</strong><span>Simulated against the same schedule without injected excess.</span></div>
        <div><small>Next 24-hour predicted peak</small><strong>{group.forecast.length ? number.format(group.forecast_peak_kw)+" kW" : "No current meters"}</strong>{group.forecast_peak_at && <span>{dateTime(Date.parse(group.forecast_peak_at)/1000)}</span>}</div>
      </div>
      <h2>{report.bucket_seconds===3600?"Hourly":"Daily"} demand</h2>
      <DemandPlot group={group} report={report} />
      <details><summary>Readings by interval</summary><div className={styles.monitorTable}><table><thead><tr><th>Start (IST)</th><th>Average kW</th><th>Energy kWh</th></tr></thead><tbody>
        {group.series.map(point=><tr key={point.start}><th scope="row">{dateTime(point.start)}</th><td>{number.format(point.avg_kw)}</td><td>{number.format(point.energy_kwh)}</td></tr>)}
      </tbody></table></div></details>
      <details><summary>Next 24 hours · hourly forecast</summary><div className={styles.monitorTable}><table><thead><tr><th>Start (IST)</th><th>Predicted kW</th></tr></thead><tbody>
        {group.forecast.map(point=><tr key={point.start}><th scope="row">{dateTime(point.start)}</th><td>{number.format(point.kw)}</td></tr>)}
      </tbody></table></div></details>
      <details><summary>Compare buildings and rooms</summary><div className={styles.monitorTable}><table><thead><tr><th>Location</th><th>Live kW</th><th>Period kWh</th><th>Concurrent peak kW</th><th>Cost</th></tr></thead><tbody>
        {rows.map(item=><tr key={item.id}><th scope="row"><button type="button" onClick={()=>setGroupId(item.id)}>{item.name}</button></th><td>{number.format(item.current_kw)}</td><td>{number.format(item.energy_kwh)}</td><td>{number.format(item.peak_kw)}</td><td>{money.format(item.cost_inr)}</td></tr>)}
      </tbody></table></div></details>
      <small>Pricing uses the {source==="site"?"saved site":"demo browser"} tariff: {money.format(report.tariff.regular_rate_inr_per_kwh)}/kWh{report.tariff.discount_enabled && " · Reduced rate "+money.format(report.tariff.discount_rate_inr_per_kwh)+"/kWh in its configured window"}.</small>
    </>}
  </section>;
}


function DemandPlot({group,report}:{group:Group;report:Report}) {
  const svg=useRef<SVGSVGElement>(null);
  const [width,setWidth]=useState(720);
  const height=225;
  useEffect(()=>{
    if(!svg.current) return;
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(260,entry.contentRect.width)));
    observer.observe(svg.current);
    return()=>observer.disconnect();
  },[group.series.length>0]);
  const actual=group.series.map(point=>({start:point.start,kw:point.avg_kw}));
  const future=report.bucket_seconds===3600 && Math.abs(Date.parse(report.virtual_ts)/1000-report.end)<1
    ? group.forecast.filter(point=>point.start>=report.end).slice(0,2) : [];
  const points=[...actual,...future];
  if(!points.length) return <p>No elapsed readings for this period.</p>;
  const maximum=Math.max(0.1,...points.map(p=>p.kw));
  const magnitude=10**Math.floor(Math.log10(maximum/4));
  const grid=Math.ceil(maximum/4/magnitude)*magnitude;
  const left=45,right=width-21,top=20,bottom=height-37;
  const x=(i:number)=>left+i*(right-left)/Math.max(1,points.length-1);
  const y=(kw:number)=>bottom-(bottom-top)*kw/(grid*4);
  const line=(items:typeof points,offset=0)=>items.map((p,i)=>x(i+offset)+","+y(p.kw)).join(" ");
  const labelEvery=Math.max(1,Math.ceil(points.length/(width/70)));
  const last=actual.at(-1);
  return <>
    <div className={styles.legend}><span>Actual</span>{future.length>0&&<span className={styles.dashed}>Forecast</span>}</div>
    <svg className={styles.monitorPlot} ref={svg} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Average demand in kW; numeric readings below">
      {[0,1,2,3,4].map(i=><g key={i}><line x1={left} x2={right} y1={y(i*grid)} y2={y(i*grid)} stroke="#ded3c5"/><text x={left-6} y={y(i*grid)+4} textAnchor="end">{number.format(i*grid)}</text></g>)}
      <text x={left} y={13}>kW</text>
      {points.map((p,i)=>i%labelEvery===0&&<text key={p.start} x={x(i)} y={bottom+18} textAnchor="middle">{report.bucket_seconds===3600?clock(p.start):date(p.start).split(" ").slice(0,2).join(" ")}</text>)}
      {last && <><polygon points={`${left},${bottom} ${line(actual)} ${x(actual.length-1)},${bottom}`} fill="#f8dfc9"/>
        <polyline points={line(actual)} stroke="var(--accent)" strokeWidth="2.6" fill="none"/>
        <circle cx={x(actual.length-1)} cy={y(last.kw)} r="4" fill="var(--accent)"/></>}
      {future.length>0&&<polyline points={line(last?[last,...future]:future,last?actual.length-1:0)} stroke="var(--accent)" strokeWidth="2.6" strokeDasharray="6 4" fill="none"/>}
      {points.map((p,i)=><circle key={p.start} cx={x(i)} cy={y(p.kw)} r="7" fill="transparent"><title>{dateTime(p.start)} · {number.format(p.kw)} kW</title></circle>)}
    </svg>
  </>;
}
