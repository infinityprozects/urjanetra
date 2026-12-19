import { useState, useRef, type PointerEvent } from "react";
import type { SiteRoom, Footprint } from "../../setup/site-config";
import LayoutEditor from "./layout-editor";

export default function FloorWorkspace({rooms,busy,onChange}:{rooms:SiteRoom[];busy:boolean;onChange:(rooms:SiteRoom[])=>void}) {
  const [id,select]=useState(rooms[0]?.id);
  const room=rooms.find(r=>r.id===id) ?? rooms[0];
  const [mode,setMode]=useState("Select");
  const [blueprint,setBlueprint]=useState(false);
  const [grid,setGrid]=useState(1);
  const [dimensions,setDimensions]=useState(true);
  const [floor,setFloor]=useState(room?.footprint?.floor ?? 1);
  const drag=useRef<{x:number;z:number;id:string;original?:Footprint;mode:string}|null>(null);
  if(!room) return null;
  const placed=rooms.flatMap(r=>r.footprint?.floor===floor ? [{...r,f:r.footprint}] : []);
  const width=Math.max(30,...placed.map(r=>r.f.x+r.f.width+4));
  const depth=Math.max(22,...placed.map(r=>r.f.z+r.f.depth+4));
  function point(e:PointerEvent<SVGSVGElement>){
    const matrix=e.currentTarget.getScreenCTM()!;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
    return {x:Math.max(0,Math.round(p.x/grid)*grid),z:Math.max(0,Math.round(p.y/grid)*grid)};
  }
  function choose(id:string){select(id);const f=rooms.find(r=>r.id===id)?.footprint;if(f)setFloor(f.floor);}
  function finish(e:PointerEvent<SVGSVGElement>){
    const start=drag.current;drag.current=null;if(!start||busy)return;
    const end=point(e),f=start.original;
    let next:Footprint;
    if(start.mode==="Draw") next={floor,x:Math.min(200,start.x,end.x),z:Math.min(200,start.z,end.z),width:Math.min(100,Math.max(1,Math.abs(end.x-start.x))),depth:Math.min(100,Math.max(1,Math.abs(end.z-start.z)))};
    else if(!f)return;
    else if(start.mode==="Move") next={...f,x:Math.min(200,Math.max(0,f.x+end.x-start.x)),z:Math.min(200,Math.max(0,f.z+end.z-start.z))};
    else next={...f,width:Math.max(1,Math.min(100,f.width+end.x-start.x)),depth:Math.max(1,Math.min(100,f.depth+end.z-start.z))};
    onChange(rooms.map(r=>r.id===start.id?{...r,footprint:next}:r));
  }
  return <div className="floor-work" id="floor-layout">
    <div><label>Floor<select value={floor} onChange={e=>{const n=Number(e.target.value);setFloor(n);const first=rooms.find(r=>r.footprint?.floor===n);if(first)select(first.id);}}>{Array.from(new Set([1,floor,...rooms.map(r=>r.footprint?.floor??1)])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>Floor {n}</option>)}</select></label>
      <aside>{rooms.filter(r=>!r.footprint||r.footprint.floor===floor).map(r=><button type="button" key={r.id} aria-pressed={room.id===r.id} onClick={()=>choose(r.id)}>{r.name}</button>)}</aside></div>
    <div><div className="floor-tools">{["Select","Draw","Move","Resize"].map(m=><button type="button" disabled={busy} key={m} aria-pressed={m===mode} onClick={()=>setMode(m)}>{m}</button>)}
      <select aria-label="Grid spacing" value={grid} onChange={e=>setGrid(Number(e.target.value))}><option value="1">1 m grid</option><option value="2">2 m grid</option></select>
      <label><input type="checkbox" checked={dimensions} onChange={e=>setDimensions(e.target.checked)}/>Dimensions</label></div>
      <svg className="plan" aria-label="Editable floor plan in metres" viewBox={`-1 -1 ${width+2} ${depth+2}`}
        onPointerDown={e=>{if(busy)return;const hit=(e.target as Element).closest("[data-room]")?.getAttribute("data-room");
          if(hit && mode!=="Draw")choose(hit);
          if(mode==="Select"||(!hit&&mode!=="Draw"))return;
          const target=mode==="Draw"?room:rooms.find(r=>r.id===hit)!;
          drag.current={...point(e),id:target.id,original:target.footprint,mode};e.currentTarget.setPointerCapture(e.pointerId);
        }} onPointerCancel={()=>{drag.current=null;}} onPointerUp={finish}>
        <defs><pattern id="floor-grid" width={grid} height={grid} patternUnits="userSpaceOnUse"><path d={`M ${grid} 0 H 0 V ${grid}`} fill="none" stroke="#c7bbac" strokeWidth=".04"/></pattern></defs>
        <rect width={width} height={depth} fill="url(#floor-grid)"/>
        {placed.map(({id,name,f})=><g key={id} data-room={id} fill={id===room.id?"#f8d7b5":"#f8f2e9"} stroke={id===room.id?"#b8430b":"#594c41"} strokeWidth=".13">
          {f.polygon?<polygon points={f.polygon.map(([a,b])=>[f.x+a*f.width,f.z+b*f.depth].join(",")).join(" ")}/>:<rect x={f.x} y={f.z} width={f.width} height={f.depth}/>}
          <text x={f.x+f.width/2} y={f.z+f.depth/2} textAnchor="middle" fill="#261d16" stroke="none" fontSize={Math.min(1,f.width/(name.length*.65+1),f.depth/3)}>{name}
          {dimensions&&<tspan x={f.x+f.width/2} dy="1.4em" fontSize=".8em">{f.width} × {f.depth} m</tspan>}</text>
        </g>)}
      </svg><small>{mode==="Select"?"Select a room to inspect its footprint.":mode==="Draw"?"Drag to draw a rectangular footprint for the selected room.":"Drag the room and release to apply the change."}</small></div>
    <div><h2>{room.name}</h2><label>Room name<input required maxLength={80} disabled={busy} value={room.name} onChange={e=>onChange(rooms.map(r=>r.id===room.id?{...r,name:e.target.value}:r))}/></label>
      <button type="button" onClick={()=>setBlueprint(!blueprint)}>{blueprint?"Footprint coordinates":"Upload blueprint"}</button>
      <LayoutEditor key={room.id} rooms={rooms} busy={busy} selection={{id:room.id,select:choose,mode:blueprint?"blueprint":"layout"}} onChange={updated=>{onChange(updated);const f=updated.find(r=>r.id===room.id)?.footprint;if(f)setFloor(f.floor);}}/></div>
  </div>;
}
