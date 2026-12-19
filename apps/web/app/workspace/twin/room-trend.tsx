import {useEffect,useState} from "react";
import Link from "next/link";
import type {History} from "./history-twin";
import {tariffQuery,useDemoTariff} from "../use-demo-tariff";

export default function RoomTrend({source,token,room,ts}:{source:string;token?:string;room:string;ts:string}){
  const [history,setHistory]=useState<History>();
  const [index,setIndex]=useState<number|null>(null);
  const [failed,fail]=useState(false);
  const {tariff}=useDemoTariff();
  const query=source==="site"?"":tariffQuery(tariff).toString();
  const tick=Math.floor(Date.parse(ts)/300000);
  useEffect(()=>{
    const abort=new AbortController();
    const url=source==="site"?"/api/site/run":source==="session"?"/api/demo/run":"/api/demo/"+source;
    fetch(url+"?view=history&mode=events&"+query,{signal:abort.signal,headers:token&&source==="site"?{Authorization:"Bearer "+token}:undefined}).then(async res=>{
      if(!res.ok)throw Error();
      const data=await res.json();if(!abort.signal.aborted){setHistory(data);setIndex(null);fail(false);}
    }).catch(()=>{if(!abort.signal.aborted){setHistory(undefined);fail(true);}});
    return ()=>abort.abort();
  },[tick,source,token,query]);
  const samples=history?.frames.flatMap(f=>{
    const i=history.versions[f.version].rooms.findIndex(r=>r.id===room);
    return i<0?[]:[{t:f.start,value:f.actual[i]}];
  })??[];
  const i=Math.min(index??samples.length-1,samples.length-1),sample=samples[i];
  if(!sample)return <small>{failed?"Room history unavailable.":history?"No completed readings for this room.":"Loading room history…"}</small>;
  const max=Math.max(.01,...samples.map(s=>s.value));
  const x=(j:number)=>4+232*j/Math.max(1,samples.length-1),y=(v:number)=>68-60*v/max;
  return <div className="room-trend"><small>Load (kW) · Latest hour</small><svg viewBox="0 0 240 75" aria-label="Room demand trend" role="img">
    <path d="M4 8H236 M4 38H236 M4 68H236" fill="none" stroke="#d8cfc0"/>
    <polyline points={samples.map((s,j)=>x(j)+","+y(s.value)).join(" ")} fill="none" stroke="#b8430b" strokeWidth="2.4"/>
    <circle cx={x(i)} cy={y(sample.value)} r="3" fill="#b8430b"/></svg>
    <input aria-label="Inspect completed interval" type="range" min={0} max={samples.length-1} value={i} onChange={e=>setIndex(Number(e.target.value))}/>
    <small>{new Date(sample.t*1000).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Kolkata"})} IST · {sample.value.toFixed(2)} kW</small>
  </div>;
}
