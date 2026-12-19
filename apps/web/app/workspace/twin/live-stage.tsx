"use client";
import ModeNav from "./mode-nav";
import { placeTwinRooms, twinThemes } from "./twin-layout";
import RoomTrend from "./room-trend";
import dynamic from "next/dynamic";
import Link from "next/link";
import {useState,type ReactNode} from "react";
import type {Snapshot} from "../meter-dashboard";
import type {Site} from "../../setup/site-config";
import type {DemoAlert} from "../demo-alert";
const Building=dynamic(()=>import("./building-stage"),{ssr:false});
const fmt=new Intl.NumberFormat("en-IN",{maximumFractionDigits:2});
export default function LiveStage({data,site,source,picker,error,run,token}:{token?:string;data?:Snapshot;site?:Site|null;source:string;picker:ReactNode;error:string;run?:{running:boolean;speed:number;alerts?:DemoAlert[]}}){
  const [id,select]=useState(""),[floor,setFloor]=useState("all"),[open,setOpen]=useState(true);
  const rooms=data?.rooms??[], saved=rooms.some(r=>r.footprint);
  const placed=placeTwinRooms(rooms,source).flatMap(r=>r.footprint?[{...r,footprint:r.footprint,kw:r.power_kw}]:[]);
  const markers=Object.fromEntries(rooms.filter(room=>run?.alerts?.some(alert=>alert.room_name===room.name))
    .map(room=>[room.id,"#bd302f"]));
  const visible=placed.filter(r=>floor==="all"||String(r.footprint.floor)===floor);
  const options=floor==="all"?rooms:rooms.filter(r=>visible.some(v=>v.id===r.id));
  const room=options.find(r=>r.id===id)??options[0];
  const inventory=site?.rooms.find(r=>r.id===room?.id);
  const alert=run?.alerts?.find(a=>a.room_name===room?.name);
  const choose=(v:string)=>{select(v);setOpen(true);};
  return <main id="main-content"><header className="work-context">{picker}<strong>{data?.name}</strong> · Simulated site
    {data&&<time>{new Date(data.virtual_ts).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"})} IST　·　{error?"Last reading":run?.running===false?"Paused":"Live"}</time>}</header>
    <div className="twin-top"><h1>Digital Twin</h1><ModeNav mode="live" source={source}/>
    <select aria-label="Floor" value={floor} onChange={e=>setFloor(e.target.value)}><option value="all">All floors</option>{[...new Set(placed.map(r=>r.footprint.floor))].sort((a,b)=>a-b).map(n=><option key={n} value={n}>Floor {n}</option>)}</select>
    <select aria-label="Inspect room" value={room?.id??""} onChange={e=>choose(e.target.value)}>{options.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></div>
    {error&&<p role="alert">{error}</p>}{!data&&!error&&<p>Loading simulated readings…</p>}
    {data&&<><div className="twin-stage"><Building rooms={visible} selected={room?.id??""} choose={choose} markers={markers} scaleKw={Math.max(...rooms.map(room=>room.power_kw))}/>
    {room&&open&&<aside><button className="close-room" aria-label="Close inspector" onClick={()=>setOpen(false)}>×</button><h2>{room.name}</h2>
      <p>{room.footprint?`Floor ${room.footprint.floor} · Saved layout`:saved?"Unplaced room":"Illustrative room layout"}</p>
      <dl><div><dt>Current load</dt><dd>{fmt.format(room.power_kw)} kW</dd></div><div><dt>{inventory?"Standby load":"Energy today"}</dt><dd>{inventory?fmt.format(inventory.equipment.reduce((s,e)=>s+e.standby_kw,0))+" kW":fmt.format(room.energy_today_kwh)+" kWh"}</dd></div></dl>
      {alert&&<p>{alert.kind==="rising_demand"?"Rising demand":"After-hours load"} · {alert.duration_min} min</p>}
      <RoomTrend key={source} source={source} token={token} room={room.id} ts={data.virtual_ts}/>
      <Link className="action primary" href={`/workspace/investigations?scope=${source==="site"?"site":"demo"}${alert?"&alert="+encodeURIComponent(alert.id):""}`}>Investigate →</Link></aside>}
    </div><footer className="intel-foot"><Link href={`/workspace/lab?scope=${source==="site"?"site":"demo"}`}>Simulation clock {run&&`· ${run.speed}×`}</Link><span>{twinThemes.live.legend}</span><button onClick={()=>setOpen(!open)}>Room inspector</button></footer>
    <details><summary>Room readings and replay tools</summary><table><thead><tr><th>Room</th><th>Current load</th><th>Energy today</th></tr></thead><tbody>{rooms.map(r=><tr key={r.id}><td><button onClick={()=>{setFloor("all");choose(r.id);}}>{r.name}</button></td><td>{fmt.format(r.power_kw)} kW</td><td>{fmt.format(r.energy_today_kwh)} kWh</td></tr>)}</tbody></table><Link href={`/workspace/twin?view=replay&scope=${source==="site"?"site":"demo"}`}>Saved corrective replays</Link>　<Link href="/workspace/settings#floor-layout">Edit floors</Link></details></>}
  </main>;
}
