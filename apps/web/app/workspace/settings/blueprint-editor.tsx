"use client";

import { useState } from "react";
import type { Footprint, SiteRoom } from "../../setup/site-config";

type Point=[number,number];
type Sheet={width:number;height:number;pages:number;image:string;outlines:Point[][]};
const encode=(points:Point[])=>points.map(p=>p.join(",")).join(" ");
function decode(text:string):Point[] {
  if (!text.trim()) return [];
  return text.trim().split(/\s+/).map(pair=>{
    const values=pair.split(",").map(Number);
    if(values.length!==2 || !values.every(Number.isFinite)) throw Error("Enter coordinate pairs such as 10,20.");
    return [values[0],values[1]];
  });
}
export function footprint(points:Point[],floor:number):Footprint {
  if(points.length<3 || points.length>64 || points.some(p=>p.some(x=>!Number.isFinite(x)))) throw Error("Choose 3 to 64 vertices.");
  const x=Math.min(...points.map(p=>p[0])), z=Math.min(...points.map(p=>p[1]));
  const width=Math.max(...points.map(p=>p[0]))-x, depth=Math.max(...points.map(p=>p[1]))-z;
  if(width<1 || depth<1 || width>100 || depth>100 || x<0 || z<0 || x>200 || z>200 || !Number.isInteger(floor) || floor<1 || floor>99)
    throw Error("Check the room dimensions, drawing scale and floor.");
  return {x,z,width,depth,floor,polygon:points.map(([a,b])=>[(a-x)/width,(b-z)/depth])};
}

export function SavedOutline({value,apply}:{value:Footprint;apply:(f:Footprint)=>void}) {
  const points:Point[]=(value.polygon ?? [[0,0],[1,0],[1,1],[0,1]]).map(([x,z])=>[Math.round(value.x+x*value.width),Math.round(value.z+z*value.depth)]);
  const [text,setText]=useState(encode(points)),[error,setError]=useState("");
  return <details><summary>Edit outline vertices</summary><label>Vertices in metres (X,Z) <textarea value={text} onChange={e=>setText(e.target.value)}/></label>
    <button type="button" onClick={()=>{try{apply(footprint(decode(text),value.floor));setError("");}catch(e){setError((e as Error).message);}}}>Update outline</button>
    {error && <p role="alert">{error}</p>}</details>;
}

export default function BlueprintEditor({rooms,token,change,selectedRoom}:{selectedRoom?:SiteRoom;rooms:SiteRoom[];token:string;change:(id:string,f:Footprint)=>void}) {
  const [file,setFile]=useState<File>(),[sheet,setSheet]=useState<Sheet>(),[page,setPage]=useState(1);
  const [id,setId]=useState(selectedRoom?.id ?? rooms[0]?.id ?? ""),[floor,setFloor]=useState(selectedRoom?.footprint?.floor ?? 1),[metres,setMetres]=useState("");
  const [text,setText]=useState(""),[index,setIndex]=useState(-1),[busy,setBusy]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
  let vertices:Point[]=[];try{vertices=decode(text);}catch{}
  async function read(input:File|undefined,n:number) {
    setFile(input);setSheet(undefined);setText("");setIndex(-1);setMessage("");setError("");setPage(n);
    if(!input)return;
    if(input.size>5*1024*1024){setError("Choose a file up to 5 MB.");return;}
    setBusy(true);
    try{
      const res=await fetch("/api/site/run?view=blueprint&page="+n,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/octet-stream"},body:input});
      const body=await res.json();if(!res.ok)throw Error(body.message);setSheet(body);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function select(i:number){setIndex(i);setText(i>=0 && sheet?encode(sheet.outlines[i]):"");setMessage("");}
  function useOutline(){
    try{
      if(!sheet || !(Number(metres)>0) || !rooms.some(r=>r.id===id))throw Error("Choose an existing room and enter the width of the entire drawing in metres.");
      const points=decode(text);
      if(points.some(([x,z])=>x<0 || x>sheet.width || z<0 || z>sheet.height))throw Error("Keep all vertices inside the drawing.");
      const scaled=points.map(([x,z]):Point=>[Math.round(x*Number(metres)/sheet.width),Math.round(z*Number(metres)/sheet.width)]);
      const snapped=scaled.filter((p,i)=>p.join()!==scaled[(i+scaled.length-1)%scaled.length].join());
      change(id,footprint(snapped,floor));setError("");setMessage("Outline added to the site draft. Save changes to use it in the Twin.");
    }catch(e){setError((e as Error).message);}
  }
  return <details open={selectedRoom ? true : undefined}><summary>Import blueprint</summary><fieldset disabled={busy}><legend>Review a floor plan</legend>
    <label>Blueprint image or PDF <input type="file" accept="image/png,image/jpeg,application/pdf" onChange={e=>void read(e.target.files?.[0],1)}/></label>
    {busy && <p role="status">Reading floor plan…</p>}
    {sheet && <>{sheet.pages>1 && <label>PDF page <select value={page} onChange={e=>void read(file,Number(e.target.value))}>{Array.from({length:sheet.pages},(_,i)=><option key={i}>{i+1}</option>)}</select></label>}
      <p>{sheet.outlines.length} candidate outlines. Select one to review or click around a room to draw its outline. Coordinates can also be edited below.</p>
      <label>Candidate outline <select value={index} onChange={e=>select(Number(e.target.value))}><option value={-1}>Draw manually</option>{sheet.outlines.map((_,i)=><option key={i} value={i}>Outline {i+1}</option>)}</select></label>
      <svg viewBox={`0 0 ${sheet.width} ${sheet.height}`} style={{display:"block",width:"100%",maxHeight:480}} aria-label="Blueprint and reviewed outline"
        onClick={e=>{const svg=e.currentTarget;const screen=svg.getScreenCTM();if(!screen)return;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(screen.inverse());
          if(vertices.length<64){setText(encode([...vertices,[Math.round(p.x),Math.round(p.y)]]));setIndex(-1);}}}>
        <image href={sheet.image} width={sheet.width} height={sheet.height}/>
        {sheet.outlines.map((p,i)=><polygon key={i} points={encode(p)} fill="transparent" stroke="#207ca2" strokeWidth={2} onClick={e=>{if(index!==-1){e.stopPropagation();select(i);}}}/>)}
        <polygon points={encode(vertices)} fill="#36e5aa55" stroke="#11714e" strokeWidth={3} pointerEvents="none"/>
      </svg>
      <label>Outline vertices (pixel X,Y) <textarea value={text} onChange={e=>setText(e.target.value)}/></label>{" "}
      <button type="button" onClick={()=>select(-1)}>Clear outline</button>{" "}
      <label>Drawing width (metres) <input type="number" min="1" max="300" step="any" value={metres} onChange={e=>setMetres(e.target.value)}/></label>{" "}
      <label>Import floor <input type="number" min="1" max="99" value={floor} onChange={e=>setFloor(e.target.valueAsNumber)}/></label>{" "}
      <label>Assign outline to room <select value={id} onChange={e=>setId(e.target.value)}>{rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>{" "}
      <button type="button" onClick={useOutline}>Use reviewed outline</button></>}
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}</fieldset></details>;
}
