"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../auth/account";
import type { DemandPolicy } from "../setup/site-config";

type Breach = {
  id: string; kind: "observed" | "forecast"; status: string; severity: string;
  start: number; end: number; peak_kw: number; samples: {at: number; kw: number}[];
};
type Result = {site: string; policy: DemandPolicy | null; virtual_ts: string; alerts: Breach[]};
const time = (seconds: number) => new Date(seconds*1000).toLocaleString("en-IN", {timeZone:"Asia/Kolkata", dateStyle:"short", timeStyle:"short"});
const kw = new Intl.NumberFormat("en-IN", {maximumFractionDigits:3});

export function LimitEvidence({windowId}: {windowId?: string}) {
  const {session, error} = useAccount();
  if (error) return <p role="alert">{error}</p>;
  if (session === undefined) return <p role="status">Checking account…</p>;
  if (!session) return <p><Link href="/auth">Sign in</Link> to see your site’s limit evidence.</p>;
  return <DemandAlerts key={session.user.id} token={session.access_token} evidence windowId={windowId}/>;
}

export default function DemandAlerts({token, evidence=false, windowId}: {token:string; evidence?:boolean; windowId?:string}) {
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch("/api/site/run?view=demand-alerts", {headers:{Authorization:"Bearer "+token},cache:"no-store",signal:controller.signal});
        const body = await response.json();
        if (!response.ok) throw Error(body.message || "Limit evidence unavailable.");
        if (!controller.signal.aborted) { setResult(body); setError(""); }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Limit evidence unavailable.");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll,15000);
      }
    }
    void poll();
    return () => {controller.abort();clearTimeout(timer);};
  },[token,attempt]);
  const policy = result?.policy;
  const alerts = result?.alerts ?? [];
  const visible = evidence ? alerts : alerts.filter(a => a.status !== "Recovered").slice(0,3);
  return <section aria-label="Site demand alerts">
    <h2>{evidence ? "Site limit evidence" : "Site demand alerts"}</h2>
    {error && <p role="alert">{error} {result && "Showing the last check."} <button onClick={()=>setAttempt(i=>i+1)}>Retry</button></p>}
    {!result && !error && <p role="status">Checking demand…</p>}
    {result && (policy ? <>
      <p>{result.site} · {kw.format(policy.limit_kw)} kW limit · Checked {time(Date.parse(result.virtual_ts)/1000)} IST</p>
      <p>{policy.observed ? "Observed: "+policy.consecutive*5+" consecutive minutes above limit today." : "Observed alerts off."} {policy.predicted ? "Forecast: next 24 hours." : "Forecast alerts off."}</p>
      {windowId && !alerts.some(a=>a.id===windowId) && <p>This window is outside the current policy, day or forecast horizon.</p>}
      {!visible.length && <p>{evidence ? "No qualifying windows." : "No active or predicted limit breaches."}</p>}
      {visible.map(a => <article key={a.id}>
        <strong>{a.status} · {a.severity}</strong> · Peak {kw.format(a.peak_kw)} kW
        <p>{time(a.start)} – {time(a.end)} IST</p>
        {evidence ? <details open={windowId === a.id || undefined}><summary>{a.samples.length} {a.kind === "observed" ? "completed five-minute readings" : "hourly predictions"}</summary>
          <table><thead><tr><th>Interval start (IST)</th><th>Site demand (kW)</th><th>Over limit (kW)</th></tr></thead>
          <tbody>{a.samples.map(s=><tr key={s.at}><td>{time(s.at)}</td><td>{kw.format(s.kw)}</td><td>{kw.format(s.kw-policy.limit_kw)}</td></tr>)}</tbody></table>
        </details> : <Link href={"/workspace/investigations?scope=limits&window="+encodeURIComponent(a.id)}>Review {a.kind} evidence</Link>}
      </article>)}
      {!evidence && <p><Link href="/workspace/investigations?scope=limits">All limit windows and recoveries</Link></p>}
    </> : <p>Set a site limit to monitor measured and forecast demand.</p>)}
    <Link href="/workspace/settings#alerts">Edit alert preferences</Link>
  </section>;
}
