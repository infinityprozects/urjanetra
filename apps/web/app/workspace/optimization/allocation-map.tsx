"use client";
import dynamic from "next/dynamic";
import type {Footprint} from "../../setup/site-config";
const Building=dynamic(()=>import("../twin/building-stage"),{ssr:false});
type Room={id:string;name:string;kw:number;footprint?:Footprint;changed:boolean;active:boolean};

export default function AllocationMap({title,rooms,selected,choose}:{title:string;rooms:Room[];selected:string;choose:(id:string)=>void}){
  const ordered=rooms.filter(r=>r.footprint);
  const right = Math.max(0, ...ordered.map(r => r.footprint!.x + r.footprint!.width));
  const unplaced = rooms.filter(r => !r.footprint);
  const plotted = rooms.map(r => {
    const i = unplaced.indexOf(r);
    return {...r, footprint:r.footprint ?? {floor:1,x:right+(ordered.length ? 2 : 0)+i%2*6,z:Math.floor(i/2)*5,width:6,depth:5}};
  });
  const colors=Object.fromEntries(rooms.map(r=>[r.id,r.active && r.changed?"#efa044":r.active?"#939767":"#ddd2c0"]));
  return <article className="allocation-map"><h3>{title}</h3><Building rooms={plotted} selected={selected} choose={choose} colors={colors} markers={Object.fromEntries(rooms.filter(r=>r.changed).map(r=>[r.id,"#bc520c"]))}/>
    <small>{ordered.length ? (unplaced.length ? "Saved layout · unplaced rooms shown schematically alongside" : "Saved room geometry") : "Schematic layout"}</small>
    <div className="room-chips">{rooms.map(r=><button key={r.id} aria-pressed={selected===r.id} onClick={()=>choose(r.id)}>{r.name} · {r.active ? "Active" : "Standby"}{ordered.length > 0 && !r.footprint && " · Unplaced"} · {Number(r.kw.toFixed(2))} kW</button>)}</div>
  </article>;
}
