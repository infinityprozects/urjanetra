"use client";
import dynamic from "next/dynamic";
import type {Footprint} from "../../setup/site-config";
const Building=dynamic(()=>import("../twin/building-stage"),{ssr:false});
type Room={id:string;name:string;kw:number;footprint?:Footprint;changed:boolean};

export default function AllocationMap({title,rooms,selected,choose}:{title:string;rooms:Room[];selected:string;choose:(id:string)=>void}){
  const ordered=rooms.filter(r=>r.footprint);
  const plotted=(ordered.length?ordered:rooms).map((r,i)=>({...r,footprint:r.footprint??{floor:1,x:i%2*6,z:Math.floor(i/2)*5,width:6,depth:5}}));
  const colors=Object.fromEntries(rooms.map(r=>[r.id,r.changed?"#efa044":r.kw>0?"#939767":"#ddd2c0"]));
  return <article className="allocation-map"><h3>{title}</h3><Building rooms={plotted} selected={selected} choose={choose} colors={colors}/>
    <small>{ordered.length?"Saved room geometry":"Schematic layout"}</small>
    <div className="room-chips">{rooms.map(r=><button key={r.id} aria-pressed={selected===r.id} onClick={()=>choose(r.id)}>{r.name} · {Number(r.kw.toFixed(2))} kW</button>)}</div>
  </article>;
}
