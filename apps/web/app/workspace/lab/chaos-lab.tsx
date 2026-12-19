"use client";

import {useEffect,useState} from "react";
import Link from "next/link";
import type {Site} from "../../setup/site-config";
import {useDemoTariff} from "../use-demo-tariff";
import styles from "./chaos.module.css";

type CapturedSite=Site & {approved_shifts?:unknown[];virtual_ts?:string};
const kinds = {
  left_on:{name:"Equipment left on",unit:"Extra load (kW)",value:2,description:"Adds discretionary demand while the selected room is closed."},
  failure:{name:"Sudden equipment failure",unit:"Operating capacity lost (%)",value:80,description:"Reduces operating capacity and measures lost service. A verified repair can restore it."},
  degradation:{name:"Gradual efficiency degradation",unit:"Extra operating demand at end (%)",value:60,description:"Progressively raises scheduled equipment demand across the event."},
  occupancy:{name:"Unexpected occupancy",unit:"Additional required load (kW)",value:3,description:"Adds required demand for the selected room; its service is protected."},
  heatwave:{name:"Heatwave",unit:"Cooling demand increase (%)",value:35,description:"Increases scheduled cooling and HVAC loads across the site."},
  capacity_loss:{name:"Supply capacity loss",unit:"Available power (kW)",value:4,description:"Tests the capacity planner against a reduced supply during the event."},
  tariff_hike:{name:"Tariff hike",unit:"Rate increase (%)",value:50,description:"Raises the existing tariff during the event and evaluates cheaper authorized work times."},
  budget_cut:{name:"Budget cut",unit:"Exercise cost target (INR)",value:25,description:"Sets a cost target across the complete exercise, including deferred work."},
  expansion:{name:"Infrastructure expansion",unit:"New required load (kW)",value:4,description:"Adds sustained required equipment demand for the selected event window."},
  workload_shift:{name:"Flexible workload shift",unit:"Target peak (kW)",value:5,description:"Tests whether authorized work can be deferred to meet a requested peak limit."},
} as const;
type Kind=keyof typeof kinds;
type Exercise={site:CapturedSite;seed:number;start:number;lead_min:number;duration_min:number;kind:Kind;room_id?:string;
  magnitude:number;flexible:string[];delay_min:number;allow_repair:boolean;destination?:string;headcount?:number;seats?:number;};
type Frame={at:number;baseline:number;stressed:number;optimized:number;rate:number;rooms:{id:string;baseline:number;stressed:number;optimized:number;deviation:boolean}[]};
type Metrics={energy_kwh:number;cost_inr:number;peak_kw:number;event_peak_kw:number;limit_shortfall_kw:number;energy_above_limit_kwh:number;lost_service_equivalent_min:number;budget_shortfall_inr?:number};
type Score={mae_kw:number;rmse_kw:number;wape_pct:number|null};
type Result={start:number;end:number;event_start:number;event_end:number;kind:Kind;seed:number;site:string;rooms:{id:string;name:string}[];frames:Frame[];
  metrics:Record<"baseline"|"stressed"|"optimized",Metrics>;actions:{room_id:string;destination?:string;from:number;to:number;end:number;kind:string}[];reason:string;
  capacity_kw:number|null;target_inr:number|null;allocation?:{feasible:boolean|null;protected_peak_kw:number;protected_rooms:string[];work_minutes?:number;shortfall_kw?:number;minimum_service_kw?:number};
  evaluation:{detection:{physical:boolean;tp:number;fp:number;fn:number;precision:number|null;recall:number|null;latency_min:number|null;
    production_alerts:{room:string;kind:string;detected:string}[];notices:{room_id:string;room:string;first:number;detected:number;observed_kw:number;expected_kw:number}[]};
    forecast:{model:Score;seasonal:Score;hours:number;rows:{start:number;observed_kw:number;forecast_kw:number;seasonal_kw:number}[]}}};
type Clock={cursor:number;anchor:number;speed:number;running:boolean};
type Saved={exercise:Exercise;clock:Clock};
const n=new Intl.NumberFormat("en-IN",{maximumFractionDigits:3});
const money=new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"});
const stamp=(s:number)=>new Date(s*1000).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"short",timeStyle:"short"});
const speeds=[1,10,60,1440];
const branches=["baseline","stressed","optimized"] as const;
const branchNames={baseline:"Normal reference",stressed:"Stress scenario",optimized:"Proposed response"};
const color={baseline:"#575e2c",stressed:"#b8430b",optimized:"#2d6d77"};
const candidates=["capacity_loss","workload_shift","tariff_hike","budget_cut"];
const repair=["left_on","failure","degradation"];
const needsRoom=["left_on","failure","degradation","occupancy","expansion"];
const localStart=(timestamp=Date.now())=>new Date((Math.floor(timestamp/300000)*300000)+19800000).toISOString().slice(0,16);
const cursor=(clock:Clock,now=Date.now())=>clock.cursor+(clock.running?Math.max(0,now-clock.anchor)*clock.speed/1000:0);

async function evaluate(exercise:Exercise,signal?:AbortSignal){
  const response=await fetch("/api/chaos",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(exercise),signal});
  const body=await response.json();
  if(!response.ok)throw Error(body.message??"Could not evaluate the scenario.");
  return body as Result;
}

export default function ChaosLab({token,accountId}:{token?:string;accountId?:string}){
  const key="urja-chaos-v1:"+(accountId??"demo");
  const [source,setSource]=useState(token?"site":"education");
  const [site,setSite]=useState<CapturedSite>();
  const [sourceError,setSourceError]=useState("");
  const [sourceRetry,setSourceRetry]=useState(0);
  const {tariff}=useDemoTariff();
  const [kind,setKind]=useState<Kind>("left_on");
  const [magnitude,setMagnitude]=useState(2);
  const [room,setRoom]=useState("");
  const [start,setStart]=useState(()=>localStart());
  const [seed,setSeed]=useState(42);
  const [lead,setLead]=useState(15);
  const [duration,setDuration]=useState(60);
  const [delay,setDelay]=useState(60);
  const [flexible,setFlexible]=useState<string[]>([]);
  const [destination,setDestination]=useState("");
  const [headcount,setHeadcount]=useState(1);
  const [seats,setSeats]=useState(0);
  const [allowRepair,setAllowRepair]=useState(true);
  const [saved,setSaved]=useState<Saved>();
  const [result,setResult]=useState<Result>();
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState("");
  const [storageError,setStorageError]=useState("");
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{
    const controller=new AbortController();
    setSite(undefined);setSourceError("");setRoom("");setFlexible([]);setDestination("");
    const endpoint=source==="site"?"/api/site/run?view=scenario-source":"/api/chaos?sector="+source;
    fetch(endpoint,{headers:source==="site"&&token?{Authorization:"Bearer "+token}:undefined,cache:"no-store",signal:controller.signal})
      .then(async res=>{const body=await res.json();if(!res.ok)throw Error(body.message);if(!controller.signal.aborted){setSite(body);setRoom(body.rooms[0]?.id??"");if(body.virtual_ts&&!saved)setStart(localStart(Date.parse(body.virtual_ts)));}})
      .catch(problem=>{if(!controller.signal.aborted)setSourceError(problem.message);});
    return()=>controller.abort();
  },[source,token,sourceRetry]);

  useEffect(()=>{
    const controller=new AbortController();
    try{
      const raw=localStorage.getItem(key);
      if(raw){
        const value=JSON.parse(raw) as Saved;
        setBusy(true);
        evaluate(value.exercise,controller.signal).then(body=>{
          if(!controller.signal.aborted){
            setSaved(value);setResult(body);setNow(Date.now());
          }
        }).catch(problem=>{if(!controller.signal.aborted)setFailure(problem.message);})
          .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
      }
    }catch{setStorageError("Saved exercise could not be loaded. Create a new exercise.");}
    return()=>controller.abort();
  },[key]);

  function persist(value:Saved){
    setSaved(value);
    try{localStorage.setItem(key,JSON.stringify(value));setStorageError("");}
    catch{setStorageError("Browser storage is unavailable. This exercise can be used until the page closes.");}
  }
  useEffect(()=>{
    if(!saved?.clock.running||!result)return;
    const timer=setInterval(()=>{
      const real=Date.now();
      setNow(real);
      if(cursor(saved.clock,real)>=result.end){
        persist({...saved,clock:{...saved.clock,cursor:result.end,anchor:real,running:false}});
        clearInterval(timer);
      }
    },100);
    return()=>clearInterval(timer);
  },[saved,result]);
  function updateClock(patch:Partial<Clock>){
    if(!saved||!result)return;
    const real=Date.now();
    const current=Math.min(result.end,cursor(saved.clock,real));
    persist({...saved,clock:{...saved.clock,cursor:current,anchor:real,...patch}});
    setNow(real);
  }
  async function create(){
    if(!site)return;
    setBusy(true);setFailure("");
    try{
      const exercise:Exercise={site:source==="site"?site:{...site,tariff},seed,start:Date.parse(start+":00+05:30")/1000,
        lead_min:lead,duration_min:duration,kind,room_id:needsRoom.includes(kind)?room:undefined,
        magnitude,flexible:candidates.includes(kind)?flexible:[],delay_min:candidates.includes(kind)?delay:0,allow_repair:repair.includes(kind)&&allowRepair,
        destination:["capacity_loss","workload_shift"].includes(kind)&&destination?destination:undefined,headcount,seats};
      const body=await evaluate(exercise);
      const clock={cursor:body.start,anchor:Date.now(),speed:60,running:false};
      persist({exercise,clock});setResult(body);setNow(Date.now());
    }catch(problem){setFailure(problem instanceof Error?problem.message:"Could not create the exercise.");}
    finally{setBusy(false);}
  }
  const position=saved&&result?Math.min(result.end,cursor(saved.clock,now)):0;
  const frame=result?.frames[Math.min(result.frames.length-1,Math.max(0,Math.floor((position-result.start)/300)))];
  const ended=!!result&&position>=result.end;
  return <main id="main-content" className={styles.lab}>
    <header className="work-context">Simulation workspace · Isolated exercise</header><h1>Simulation Lab</h1>
    <p>Chaos Mode runs an independent, repeatable scenario from captured site settings. Its clock, injected conditions and proposed responses stay inside this sandbox.</p>
    {storageError&&<p role="alert">{storageError}</p>}
    <div className={styles.grid}>
      <section className={styles.constraints}><h2>Configure a new stress test</h2>
        <form onSubmit={e=>{e.preventDefault();void create();}}>
          <label>Source<select value={source} onChange={e=>setSource(e.target.value)}>
            {token&&<option value="site">My configured site</option>}
            <option value="education">Education preset</option><option value="industrial">Industrial preset</option><option value="residential">Residential preset</option><option value="commercial">Commercial preset</option>
          </select></label>
          {sourceError&&<p role="alert">{sourceError} <button type="button" onClick={()=>setSourceRetry(i=>i+1)}>Retry source</button></p>}
          {!site&&!sourceError&&<p role="status">Loading source…</p>}
          {site&&<small>{site.name} · {site.rooms.length} rooms</small>}
          <label>Stress event<select value={kind} onChange={e=>{const next=e.target.value as Kind;setKind(next);setMagnitude(kinds[next].value);}}>{Object.entries(kinds).map(([id,item])=><option key={id} value={id}>{item.name}</option>)}</select></label>
          <p>{kinds[kind].description}</p>
          {needsRoom.includes(kind)&&<label>Affected room<select required value={room} onChange={e=>setRoom(e.target.value)}>{site?.rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
          <label>{kinds[kind].unit}<input type="number" required min={["capacity_loss","workload_shift","budget_cut"].includes(kind)?0:.001} max={kind==="failure"?100:["degradation","heatwave","tariff_hike"].includes(kind)?300:["left_on","occupancy","expansion"].includes(kind)?2000:1000000} step="any" value={magnitude} onChange={e=>setMagnitude(Number(e.target.value))}/></label>
          <label>Scenario start (IST)<input type="datetime-local" required step="300" value={start} onChange={e=>setStart(e.target.value)}/></label>
          <div className={styles.fields}>
            <label>Lead-in (minutes)<input type="number" required min="0" max="120" step="5" value={lead} onChange={e=>setLead(Number(e.target.value))}/></label>
            <label>Event duration (minutes)<input type="number" required min="15" max="360" step="5" value={duration} onChange={e=>setDuration(Number(e.target.value))}/></label>
          </div>
          <label>Repeatable seed<input type="number" required min="0" max="2147483647" value={seed} onChange={e=>setSeed(Number(e.target.value))}/></label>
          {candidates.includes(kind)&&<fieldset><legend>Authorized flexible work</legend>
            <p>Unselected room activities and standby loads are protected. Flexible work must finish within the allowed delay.</p>
            {site?.rooms.map(r=><label key={r.id} className={styles.check}><input type="checkbox" checked={flexible.includes(r.id)} onChange={e=>{setFlexible(e.target.checked?[...flexible,r.id]:flexible.filter(id=>id!==r.id));if(e.target.checked&&destination===r.id)setDestination("");}}/>{r.name}</label>)}
            {["capacity_loss","workload_shift"].includes(kind)&&<>
              <label>Authorized relocation destination<select value={destination} onChange={e=>setDestination(e.target.value)}><option value="">Deferral only</option>{site?.rooms.filter(r=>!flexible.includes(r.id)).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
              {destination&&<div className={styles.fields}><label>People per activity<input type="number" min="1" max="10000" required value={headcount} onChange={e=>setHeadcount(Number(e.target.value))}/></label><label>Available seats<input type="number" min="0" max="10000" required value={seats} onChange={e=>setSeats(Number(e.target.value))}/></label></div>}
            </>}
            <label>Maximum delay (minutes)<input type="number" required min="0" max="180" step="5" value={delay} onChange={e=>setDelay(Number(e.target.value))}/></label>
          </fieldset>}
          {repair.includes(kind)&&<label className={styles.check}><input type="checkbox" checked={allowRepair} onChange={e=>setAllowRepair(e.target.checked)}/> Authorize a simulated repair or discretionary shutdown after a detected deviation</label>}
          <button className="primary" disabled={busy||!site}>{busy?"Evaluating…":"Create scenario"}</button>
        </form>
        {failure&&<p role="alert">{failure}</p>}
      </section>
      <section className={styles.stage}>
        {!result&&<div><h2>Scenario comparison</h2><p>Choose a source, stress event and constraints, then create the scenario. Normal, stressed and proposed response branches will use matched five-minute intervals.</p></div>}
        {result&&saved&&frame&&<>
          <div className={styles.clock}>
            <div><small>SCENARIO CLOCK · SEED {result.seed}</small><h2>{stamp(position)} IST</h2><p>{result.site} · {kinds[result.kind].name} · {ended?"Completed":saved.clock.running?"Running":"Paused"}</p></div>
            <div className={styles.controls}>
              <button disabled={ended} onClick={()=>updateClock({running:!saved.clock.running})}>{saved.clock.running&&!ended?"Pause exercise":"Run exercise"}</button>
              {speeds.map(speed=><button key={speed} aria-pressed={saved.clock.speed===speed} onClick={()=>updateClock({speed})}>{speed}×</button>)}
              <button disabled={ended} onClick={()=>updateClock({cursor:Math.min(result.end,result.start+(Math.floor((position-result.start)/300)+1)*300),running:false})}>Advance 5 min</button>
              <button disabled={ended} onClick={()=>updateClock({cursor:result.end,running:false})}>Finish exercise</button>
              <button onClick={()=>updateClock({cursor:result.start,running:false})}>Reset exercise</button>
            </div>
          </div>
          <label>Shared playback timeline <input aria-label="Shared playback timeline" type="range" min={result.start} max={result.end} step={300} value={Math.min(result.end,result.start+Math.floor((position-result.start)/300)*300)} onChange={e=>updateClock({cursor:Number(e.target.value),running:false})}/></label>
          <div className={styles.event}><strong>{kinds[result.kind].name} · {n.format(saved.exercise.magnitude)} {saved.exercise.kind==="budget_cut"?"INR":["failure","degradation","heatwave","tariff_hike"].includes(saved.exercise.kind)?"%":"kW"}</strong><span>{position<result.event_start?"Scheduled":position<result.event_end?"Active":"Ended"}</span><small>{stamp(result.event_start)} – {stamp(result.event_end)} IST</small></div>
          <h2>Demand comparison</h2>
          <p>Full exercise projection · {result.capacity_kw!=null?"Requested demand, with the power constraint shown separately.":"Matched simulated demand and the authorized response."}</p>
          <dl className={styles.readings}>{branches.map(b=><div key={b}><dt>{branchNames[b]}</dt><dd style={{color:color[b]}}>{n.format(frame[b])} kW</dd></div>)}</dl>
          <DemandPlot result={result} position={position}/>
          <details><summary>Room readings at selected interval</summary><div className={styles.table} role="region" aria-label="Room readings" tabIndex={0}><table><thead><tr><th>Room</th>{branches.map(b=><th key={b}>{branchNames[b]} (kW)</th>)}<th>Deviation</th></tr></thead><tbody>{frame.rooms.map(r=><tr key={r.id}><th>{result.rooms.find(item=>item.id===r.id)?.name}</th>{branches.map(b=><td key={b}>{n.format(r[b])}</td>)}<td>{r.deviation?"Detected":"—"}</td></tr>)}</tbody></table></div></details>
          <h2>Outcome and constraints</h2><p>{result.reason}</p>
          {result.capacity_kw!=null&&<p>Event power limit <strong>{n.format(result.capacity_kw)} kW</strong> · {result.metrics.optimized.limit_shortfall_kw===0?"No peak shortfall":"Unresolved power demand"}{result.allocation?.feasible&&" · Minimum spare power "+n.format(Math.max(0,result.capacity_kw-result.metrics.optimized.event_peak_kw))+" kW"}</p>}
          {result.target_inr!=null&&<p>Exercise budget <strong>{money.format(result.target_inr)}</strong> · Remaining shortfall {money.format(result.metrics.optimized.budget_shortfall_inr??0)}</p>}
          {result.allocation&&<p role="status"><strong>{result.allocation.feasible===true?"Feasible":result.allocation.feasible===false?"Infeasible":"Search incomplete"}</strong> · Protected peak {n.format(result.allocation.protected_peak_kw)} kW · Protected rooms {result.allocation.protected_rooms.join(", ")||"standby only"}{result.allocation.work_minutes!=null&&" · "+result.allocation.work_minutes+" flexible room-minutes served"}{result.allocation.shortfall_kw!=null&&" · "+n.format(result.allocation.shortfall_kw)+" kW shortfall"}</p>}
          <Outcome result={result}/>
          <h3>Response actions ({result.actions.length})</h3>
          {result.actions.length?<div className={styles.table} role="region" aria-label="Response actions" tabIndex={0}><table><thead><tr><th>Action</th><th>Room</th><th>Original / detected (IST)</th><th>Response (IST)</th><th>Finish (IST)</th></tr></thead><tbody>{result.actions.map((a,i)=><tr key={i}><td>{a.kind}</td><td>{result.rooms.find(r=>r.id===a.room_id)?.name}{a.destination&&a.destination!==a.room_id&&" → "+result.rooms.find(r=>r.id===a.destination)?.name}</td><td>{stamp(a.from)}</td><td>{stamp(a.to)}</td><td>{stamp(a.end)}</td></tr>)}</tbody></table></div>:<p>No response changes were selected.</p>}
          <Evaluation result={result}/>
          <p><Link href={"/workspace/lab"+(accountId?"":"?scope=demo")}>Return to live simulation</Link> · Saved in this browser under this account or demo session.</p>
        </>}
      </section>
    </div>
  </main>;
}

function DemandPlot({result,position}:{result:Result;position:number}){
  const width=720,height=230,left=45,right=700,top=20,bottom=195;
  const max=Math.max(0.1,result.capacity_kw??0,...result.frames.flatMap(f=>branches.map(b=>f[b])));
  const scale=Math.ceil(max/4/10**Math.floor(Math.log10(max/4)))*10**Math.floor(Math.log10(max/4));
  const x=(s:number)=>left+(s-result.start)/(result.end-result.start)*(right-left);
  const y=(v:number)=>bottom-v/(scale*4)*(bottom-top);
  return <div className={styles.plot}><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Paired scenario demand in kW with shared timeline">
    <rect x={x(result.event_start)} y={top} width={x(result.event_end)-x(result.event_start)} height={bottom-top} fill="#f5e3cc"/>
    {[0,1,2,3,4].map(i=><g key={i}><line x1={left} x2={right} y1={y(i*scale)} y2={y(i*scale)} stroke="#d8cfc0"/><text x={left-5} y={y(i*scale)+4} textAnchor="end">{n.format(i*scale)}</text></g>)}
    {branches.map(b=><polyline key={b} points={result.frames.map(f=>x(f.at)+","+y(f[b])).join(" ")} fill="none" stroke={color[b]} strokeWidth="2.5" strokeDasharray={b==="baseline"?"5 4":undefined}/>)}
    {result.capacity_kw!=null&&<line x1={x(result.event_start)} x2={x(result.event_end)} y1={y(result.capacity_kw)} y2={y(result.capacity_kw)} stroke="#9b2226" strokeDasharray="4 4" strokeWidth="2"/>}
    <line x1={x(position)} x2={x(position)} y1={top} y2={bottom} stroke="#261d16" strokeWidth="1.5"/>
    {[0,1,2,3,4].map(i=><text key={i} x={left+i*(right-left)/4} y={bottom+20} textAnchor="middle">{Math.round((result.end-result.start)*i/4/60)} min</text>)}
    <text x="8" y="13">kW</text>
  </svg><div className={styles.legend}>{branches.map(b=><span key={b} style={{color:color[b]}}>{branchNames[b]}</span>)}{result.capacity_kw!=null&&<span>Supply / target limit</span>}</div></div>;
}

function Outcome({result}:{result:Result}){
  const rows:[string,keyof Metrics,(v:number)=>string][]=[
    ["Energy (kWh)","energy_kwh",n.format],["Cost (INR)","cost_inr",money.format],["Peak demand (kW)","peak_kw",n.format],
    ["Event peak (kW)","event_peak_kw",n.format],["Equivalent operating minutes lost","lost_service_equivalent_min",n.format]];
  if(result.capacity_kw!=null) rows.push(["Peak shortfall (kW)","limit_shortfall_kw",n.format],["Energy above limit (kWh)","energy_above_limit_kwh",n.format]);
  if(result.target_inr!=null)rows.push(["Budget shortfall (INR)","budget_shortfall_inr",money.format]);
  return <div className={styles.table} role="region" aria-label="Scenario outcomes" tabIndex={0}><table><thead><tr><th>Full exercise</th>{branches.map(b=><th key={b}>{branchNames[b]}</th>)}</tr></thead><tbody>
    {rows.map(([label,key,format])=><tr key={key}><th>{label}</th>{branches.map(b=><td key={b}>{format(result.metrics[b][key]??0)}</td>)}</tr>)}</tbody></table></div>;
}

function Evaluation({result}:{result:Result}){
  const {detection,forecast}=result.evaluation;
  const percent=(value:number|null)=>value==null?"Unavailable":n.format(value*100)+"%";
  return <section className={styles.evaluation}><h2>Scenario evaluation</h2>
    <p>Evaluation uses the full stress branch; the detector receives readings, schedule context and historical references. The injected conditions are used only when scoring the result.</p>
    {detection.physical?<><dl className={styles.readings}>
      <div><dt>Deviation precision</dt><dd>{percent(detection.precision)}</dd></div>
      <div><dt>Deviation recall</dt><dd>{percent(detection.recall)}</dd></div>
      <div><dt>First true detection</dt><dd>{detection.latency_min==null?"Not detected":n.format(detection.latency_min)+" min"}</dd></div>
    </dl><p>{detection.tp} true positives · {detection.fp} false positives · {detection.fn} missed room intervals</p></>:<p>This policy or planning event does not inject a meter anomaly.</p>}
    <details><summary>Detected deviations ({detection.notices.length})</summary>{detection.notices.map((item,i)=><p key={i}>{item.room} · {stamp(item.detected)} IST · {n.format(item.observed_kw)} kW vs {n.format(item.expected_kw)} kW reference</p>)}</details>
    <details><summary>Production detector alerts ({detection.production_alerts.length})</summary>{detection.production_alerts.map((item,i)=><p key={i}>{item.kind} · {item.room} · {stamp(Date.parse(item.detected)/1000)} IST</p>)}</details>
    <h3>Pre-event forecast performance</h3><p>{forecast.hours} matched hourly buckets · fitted before the exercise · includes partial-hour averages where applicable</p>
    <div className={styles.table} role="region" aria-label="Forecast performance" tabIndex={0}><table><thead><tr><th>Model</th><th>MAE (kW)</th><th>RMSE (kW)</th><th>WAPE</th></tr></thead><tbody>
      {([["Calendar model",forecast.model],["Prior-week baseline",forecast.seasonal]] as const).map(([label,s])=><tr key={label}><th>{label}</th><td>{n.format(s.mae_kw)}</td><td>{n.format(s.rmse_kw)}</td><td>{s.wape_pct==null?"—":n.format(s.wape_pct)+"%"}</td></tr>)}</tbody></table></div>
    <details><summary>Forecast evidence</summary><div className={styles.table} role="region" aria-label="Forecast evidence" tabIndex={0}><table><thead><tr><th>Hour (IST)</th><th>Stressed kW</th><th>Forecast kW</th><th>Prior week kW</th></tr></thead><tbody>{forecast.rows.map(r=><tr key={r.start}><td>{stamp(r.start)}</td><td>{n.format(r.observed_kw)}</td><td>{n.format(r.forecast_kw)}</td><td>{n.format(r.seasonal_kw)}</td></tr>)}</tbody></table></div></details>
  </section>;
}
