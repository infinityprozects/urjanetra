"use client";
import {useEffect,useState} from "react";

type Snapshot={virtual_ts:string;rooms:{id:string;name:string;power_kw:number}[]};
export function MeterIndex(){
  const [data,setData]=useState<Snapshot>(),[selected,pick]=useState("classroom"),[error,setError]=useState(false),[attempt,retry]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();setError(false);
    fetch("/api/demo/education",{cache:"no-store",signal:abort.signal}).then(async r=>{if(!r.ok)throw Error();return r.json();})
      .then(body=>{if(!abort.signal.aborted)setData(body);}).catch(()=>{if(!abort.signal.aborted)setError(true);});
    return ()=>abort.abort();
  },[attempt]);
  const room=data?.rooms.find(r=>r.id===selected) ?? data?.rooms[0];
  return <aside className="atlas-index"><h2>Campus meter index</h2>{error?<p>Meter unavailable. <button onClick={()=>retry(v=>v+1)}>Retry</button></p>:!data?<p role="status">Reading simulated meters…</p>:<>
    <div className="atlas-list" role="group" aria-label="Select campus meter">{data.rooms.map(r=><button key={r.id} aria-pressed={r.id===room?.id} onClick={()=>pick(r.id)}>{r.name}<span aria-hidden="true">↗</span></button>)}</div>
    {room && <div className="atlas-value" aria-live="polite"><span>{room.name}</span><strong>{room.power_kw.toFixed(2)} <small>kW</small></strong>
      <span>Simulated · {new Date(data.virtual_ts).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit"})} IST</span></div>}</>}</aside>;
}

export function TariffExample(){
  const [units,setUnits]=useState(10);
  const money=(rupees:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(rupees);
  return <div className="ledger-tool"><h2>Try a tariff shift</h2><p>Illustrative rates for the same scheduled work.</p>
    <label htmlFor="un-units">Energy moved <b>{units} kWh</b></label><input id="un-units" type="range" min="0" max="50" step="1" value={units} onChange={e=>setUnits(e.target.valueAsNumber)}/>
    <div className="ledger-row"><span>Regular · ₹9/kWh</span><strong>{money(units*9)}</strong></div>
    <div className="ledger-row"><span>Off-peak · ₹5/kWh</span><strong>{money(units*5)}</strong></div>
    <div className="ledger-total" aria-live="polite"><span>Difference</span><strong>{money(units*4)}</strong></div></div>;
}

export function CapacityExample(){
  const [approved,setApproved]=useState(false);
  const peak=approved?10.109:15.746,limit=11.325;
  return <div className="works-meter"><div className="works-meter-head"><h2>Capacity test</h2><span>Industrial simulation</span></div>
    <div role="group" aria-label="Compare schedules" className="works-toggle">{["Original","Relocated"].map((label,i)=><button key={label} aria-pressed={approved===Boolean(i)} onClick={()=>setApproved(Boolean(i))}>{label}</button>)}</div>
    <div aria-live="polite"><strong>{peak.toFixed(2)} <small>kW peak</small></strong><div className="works-track" aria-hidden="true"><i style={{width:100*peak/18+"%"}}/><b style={{left:100*limit/18+"%"}}/></div>
    <p>{Math.abs(peak-limit).toFixed(2)} kW {approved?"below":"above"} the {limit.toFixed(2)} kW limit.</p></div></div>;
}
