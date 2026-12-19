"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import WorkPage from "./work-page";
import MeterReport from "./meter-report";
import {useAccount} from "../auth/account";
import styles from "./overview.module.css";

const uuid = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
type Access = {owner:string;members:string[]};

export function MonitorAccess({token,owner}: {token:string;owner:boolean}) {
  const {session}=useAccount();
  const [access,setAccess] = useState<Access>();
  const [account,setAccount] = useState("");
  const [shared,setShared] = useState("");
  const [failure,setFailure] = useState("");
  const [busy,setBusy] = useState(false);
  const [attempt,setAttempt] = useState(0);
  useEffect(()=>{
    if(!owner) return;
    const controller=new AbortController();
    fetch("/api/site/run?view=monitor-access",{headers:{Authorization:"Bearer "+token},signal:controller.signal,cache:"no-store"})
      .then(async res=>{const body=await res.json();if(!res.ok) throw Error(body.message);if(!controller.signal.aborted){setAccess(body);setFailure("");}})
      .catch(problem=>{if(!controller.signal.aborted)setFailure(problem.message);});
    return()=>controller.abort();
  },[token,owner,attempt]);
  async function change(action:"add"|"remove",id:string){
    setBusy(true);setFailure("");
    try{
      const res=await fetch("/api/site/run?view=monitor-access",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
        body:JSON.stringify({action,account_id:id})});
      const body=await res.json();if(!res.ok)throw Error(body.message);
      setAccess(body);setAccount("");
    } catch(problem){setFailure(problem instanceof Error?problem.message:"Could not update access.");}
    finally{setBusy(false);}
  }
  return <details className={styles.monitorAccess}>
    <summary>Shared monitoring</summary>
    <p>Site owners can grant another signed-in account read-only access to their location meters, costs and forecasts. The owner controls the run.</p>
    {session && <p>Your account ID <code>{session.user.id}</code></p>}
    {owner && <>
      {access && <><p>Owner account ID <code>{access.owner}</code></p>
        <p><Link href={"/workspace?monitor="+access.owner}>Shared Overview link</Link></p>
        <form onSubmit={e=>{e.preventDefault();void change("add",account);}}>
          <label>Viewer account ID<input required pattern={uuid} value={account} onChange={e=>setAccount(e.target.value)}/></label>
          <button disabled={busy}>Grant monitoring access</button>
        </form>
        {access.members.length ? <ul>{access.members.map(id=><li key={id}><code>{id}</code> <button disabled={busy} onClick={()=>void change("remove",id)}>Revoke access</button></li>)}</ul>:<p>No monitoring viewers registered.</p>}
      </>}
      {failure && <p role="alert">{failure} <button onClick={()=>setAttempt(v=>v+1)}>Reload access</button></p>}
    </>}
    <form onSubmit={e=>{e.preventDefault();location.assign("/workspace?monitor="+encodeURIComponent(shared));}}>
      <label>Shared site owner ID<input required pattern={uuid} value={shared} onChange={e=>setShared(e.target.value)}/></label>
      <button>Open shared site</button>
    </form>
  </details>;
}

export function SharedOverview({ownerId}:{ownerId:string}){
  const {session,error}=useAccount();
  return <WorkPage><main id="main-content" className={styles.sharedOverview}>
    <h1>Overview</h1><p>Shared site monitoring · Read-only</p><Link href="/workspace">Back to my workspace</Link>
    {error?<p role="alert">{error}</p>:session===undefined?<p role="status">Checking account…</p>:
      session?<MeterReport key={session.user.id+ownerId} source="site" token={session.access_token} ownerId={ownerId}/>:
      <p><Link href={"/auth"}>Sign in</Link> with an account granted monitoring access, then reopen this shared link.</p>}
  </main></WorkPage>;
}
