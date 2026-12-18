"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useAccount } from "../../auth/account";

type Members = Record<string,{name:string}>;
type Task = {id:string; site:string; room:string; kind:string; status:string; version:number; checks:string[];
  readings:{start_ts:string;power_kw:number}[]; history:{status:string;note:string;finding:string;activity?:string}[]};

export async function staffRequest<T>(view:string, token:string, data?:object):Promise<T> {
  const response = await fetch("/api/site/run?view="+view,{method:data?"POST":"GET",cache:"no-store",
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined});
  const result = await response.json();
  if (!response.ok) throw Error(result.message || "Unable to load technician work.");
  return result;
}

export function MemberSelect({token,selected,onSelect}:{token:string;selected:string;onSelect:(id:string,name:string)=>void}) {
  const [members,setMembers]=useState<Members>({});
  const [error,setError]=useState("");
  useEffect(()=>{let current=true;staffRequest<Members>("technicians",token).then(m=>{if(current)setMembers(m);})
    .catch(e=>{if(current)setError(e.message);});return ()=>{current=false;};},[token]);
  return <><label>Site technician <select aria-label="Site technician" value={selected} onChange={e=>onSelect(e.target.value,members[e.target.value]?.name ?? "")}>
    <option value="">Record an offline technician</option>{Object.entries(members).map(([id,m])=><option key={id} value={id}>{m.name}</option>)}</select></label>
    <Link href="/workspace/investigations?scope=members">Manage site technicians</Link>{error && <p role="alert">{error}</p>}</>;
}

export default function TechnicianWork({members=false}:{members?:boolean}) {
  const {session,error}=useAccount();
  return <main id="main-content"><h1>{members?"Site technicians":"My assignments"}</h1>
    <Link href="/workspace/investigations?scope=site">Site investigations</Link>
    {session ? members ? <Roster token={session.access_token}/> : <Inbox token={session.access_token} id={session.user.id}/>
      : error ? <p role="alert">{error}</p> : session===undefined ? <p>Checking sign-in…</p> : <p><Link href="/auth">Sign in to access technician work</Link></p>}</main>;
}

function Roster({token}:{token:string}) {
  const [members,setMembers]=useState<Members>({});
  const [name,setName]=useState(""),[id,setId]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  useEffect(()=>{staffRequest<Members>("technicians",token).then(setMembers).catch(e=>setError(e.message));},[token]);
  async function change(action:string,account_id:string) {
    setBusy(true);setError("");
    try {setMembers(await staffRequest<Members>("technicians",token,{action,account_id,name}));setName("");setId("");}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <><p>Add a technician using the account ID shown in their My assignments view. A technician can read and report on cases you assign to them.</p>
    <form onSubmit={e=>{e.preventDefault();void change("add",id);}}><fieldset disabled={busy}><legend>Add site technician</legend>
      <label>Name <input required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>{" "}
      <label>Account ID <input required value={id} onChange={e=>setId(e.target.value.trim())}/></label>{" "}<button>Add technician</button></fieldset></form>
    <ul>{Object.entries(members).map(([key,m])=><li key={key}>{m.name} <button disabled={busy} onClick={()=>void change("remove",key)}>Remove {m.name}</button></li>)}</ul>
    {error && <p role="alert">{error}</p>}</>;
}

function Inbox({token,id}:{token:string;id:string}) {
  const [cases,setCases]=useState<Task[]>(),[error,setError]=useState(""),[refresh,setRefresh]=useState(0);
  useEffect(()=>{let current=true;setError("");staffRequest<{cases:Task[]}>("assignments",token)
    .then(r=>{if(current)setCases(r.cases);}).catch(e=>{if(current)setError(e.message);});return()=>{current=false;};},[token,refresh]);
  return <><p>Your technician account ID is <code>{id}</code>.</p><button onClick={()=>setRefresh(v=>v+1)}>Refresh assignments</button>
    {error ? <p role="alert">{error}</p> : !cases ? <p>Loading cases…</p> : !cases.length ? <p>No cases assigned to you.</p> :
      cases.map(c=><WorkItem key={c.id+":"+c.version} item={c} token={token} reload={()=>setRefresh(v=>v+1)}/>)}</>;
}

function WorkItem({item,token,reload}:{item:Task;token:string;reload:()=>void}) {
  const [note,setNote]=useState(""),[activity,setActivity]=useState("working"),[finding,setFinding]=useState("unknown");
  const [error,setError]=useState(""),[busy,setBusy]=useState(false);
  async function save(e:FormEvent) {
    e.preventDefault();setBusy(true);setError("");
    try {await staffRequest("assignments",token,{case_id:item.id,version:item.version,activity,finding,note});reload();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <section><h2>{item.site} · {item.room}</h2><p>{item.kind==="rising_demand"?"Rising operating demand":"After-hours demand"} · {item.status}</p>
    <ul>{item.checks.map(c=><li key={c}>{c}</li>)}</ul><details><summary>Meter evidence</summary><ul>{item.readings.map(r=><li key={r.start_ts}>
      {new Date(r.start_ts).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})} IST · {r.power_kw.toFixed(2)} kW</li>)}</ul></details>
    <ol>{item.history.map((e,i)=><li key={i}>{e.activity ?? e.status} · {e.note}</li>)}</ol>
    {["assigned","applied"].includes(item.status) && <form onSubmit={save}><fieldset disabled={busy}><legend>Technician report</legend>
      <label>Progress <select aria-label="Progress" value={activity} onChange={e=>setActivity(e.target.value)}><option value="working">Work in progress</option><option value="submitted">Submit findings</option></select></label>{" "}
      <label>Finding <select aria-label="Finding" value={finding} onChange={e=>setFinding(e.target.value)}><option value="unknown">Undetermined</option><option value="confirmed">Confirmed by check</option><option value="ruled_out">Ruled out by check</option></select></label>
      <label>Technician evidence <textarea required maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label><button>Save technician report</button></fieldset></form>}
    {error && <p role="alert">{error}</p>}</section>;
}
