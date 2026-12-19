"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount } from "../../auth/account";
import type { DemoAlert } from "../demo-alert";
import type { Comparison } from "../use-comparisons";
import { CaseWorkflow, caseName, type CaseSummary, type Detail, type Workflow } from "./site-casework";
import EvidenceChart from "./evidence-chart";
import type {ReactNode} from "react";
import CorrectiveTask from "./corrective-task";

const formatTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Kolkata",
});
const formatNumber = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

function Investigation({ alert, revision, comparisonId, comparisonsReady, accessToken, replay, reload, workflow, status, severity, occurrences, previousId }: {
  occurrences: DemoAlert[]; previousId?: string; workflow?:ReactNode; status?:string; severity?:string; alert: DemoAlert; revision: number; comparisonId?: string; comparisonsReady?: boolean;
  accessToken?: string; replay?: Comparison; reload: () => void;
}) {
  const [evidenceId, setEvidenceId] = useState(alert.id);
  const evidence = occurrences.find(item => item.id === evidenceId) ?? alert;
  const latest = occurrences.at(-1) ?? alert;
  const { causes } = evidence.investigation;
  const { preview } = alert.investigation;
  const scope = accessToken ? "site" : "demo";
  const estimate = replay ? {
    observed_kwh: replay.original.energy_kwh, projected_kwh: replay.corrected.energy_kwh,
    observed_peak_kw: replay.original.peak_kw, projected_peak_kw: replay.corrected.peak_kw,
    estimated_avoided_kwh: replay.avoided_kwh, estimated_avoided_inr: replay.avoided_inr,
  } : preview;
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [applyError, setApplyError] = useState("");

  async function applyCorrection() {
    setPending(true);
    setApplyError("");
    try {
      const response = await fetch(accessToken ? "/api/site/run" : "/api/demo/run", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...(accessToken
          ? { Authorization: `Bearer ${accessToken}` } : { "X-Urja-Demo": "1" }) },
        body: JSON.stringify({
          action: "apply_correction",
          alert_id: alert.id,
          revision,
          confirmed_discretionary: confirmed,
          ...(accessToken && { preview_tariff: replay?.tariff }),
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        if (response.status === 409) setConfirmed(false);
        throw new Error(body.message);
      }
      router.push(`/workspace/optimization?scope=${scope}&comparison=${encodeURIComponent(body.comparison_id)}`);
    } catch (failure) {
      setApplyError(failure instanceof Error ? failure.message : "Could not apply the correction.");
    } finally {
      setPending(false);
    }
  }

  return (
    <><section className="incident-evidence" aria-labelledby="investigation-title">
      <header className="case-heading">
        <p className="case-meta"><span className="case-badge">{status ?? "Detected"}</span>
          {severity && <span className="case-badge">Severity · {severity}</span>}</p>
        <h2 id="investigation-title">{alert.room_name}</h2>
        <p>{caseName(alert.kind)} · {occurrences.length} {occurrences.length === 1 ? "occurrence" : "occurrences"}</p>
        <dl className="case-timestamps">
          <div><dt>First detected</dt><dd>{formatTime.format(new Date(alert.detected_ts))} IST</dd></div>
          <div><dt>Latest detection</dt><dd>{formatTime.format(new Date(latest.detected_ts))} IST</dd></div>
        </dl>
        {previousId && <Link className="case-link" href={{ pathname: "/workspace/investigations", query: { scope, alert: previousId } }}>View earlier case →</Link>}
      </header>
      {occurrences.length > 1 && <label className="case-occurrence">Readings for occurrence
        <select value={evidence.id} onChange={event => setEvidenceId(event.target.value)}>
          {occurrences.map((item, index) => <option key={item.id} value={item.id}>{index + 1} · {formatTime.format(new Date(item.detected_ts))} IST</option>)}
        </select>
      </label>}
      <p>{evidence.kind === "rising_demand" ? "Six consecutive scheduled readings show increasing excess relative to four previous matching weeks of simulated operation." : `Demand stayed above ${formatNumber.format(evidence.threshold_kw)} kW for ${evidence.duration_min} minutes.`}</p>
      <EvidenceChart alert={evidence}/><details><summary>Supporting readings</summary><div className="table-scroll" role="region" aria-label="Supporting meter readings" tabIndex={0}><table>
        <caption>Supporting simulated meter readings</caption>
        <thead>
          <tr><th scope="col">Interval start (IST)</th><th scope="col">Duration (min)</th><th scope="col">Room load (kW)</th><th scope="col">{alert.kind === "rising_demand" ? "Matched reference" : "Expected standby"} (kW)</th><th scope="col">Schedule</th></tr>
        </thead>
        <tbody>
          {evidence.readings.map((reading) => (
            <tr key={reading.start_ts}>
              <th scope="row">{formatTime.format(new Date(reading.start_ts))}</th>
              <td>{reading.duration_s / 60}</td>
              <td>{formatNumber.format(reading.power_kw)}</td>
              <td>{formatNumber.format(reading.expected_kw ?? reading.standby_kw)}</td>
              <td>{reading.scheduled ? "Scheduled use" : "No scheduled use"}</td>
            </tr>
          ))}
        </tbody>
      </table></div></details>
      <h3>Likely causes to check</h3>
      <p>Confirm the cause with the room owner or a technician. The meter measures total room demand.</p>
      <ol>
        {causes.map((cause) => (
          <li key={cause.title}>
            <strong>{cause.title}</strong>
            <p>{cause.evidence}</p><p><strong>Suggested check</strong> · {cause.check}</p>
          </li>
        ))}
      </ol>
      </section><aside className="incident-actions"><p className="case-meta"><span className="case-badge">{comparisonId ? "Replay saved" : accessToken ? replay ? "Ready for review" : "Preview unavailable" : comparisonsReady ? "Ready for review" : "Approval unavailable"}</span></p>
        <h2>Corrective replay</h2>
        <p>Review the simulated correction for {alert.room_name}.</p>
        {occurrences.length > 1 && <p>The replay uses the first occurrence in this case, detected {formatTime.format(new Date(alert.detected_ts))} IST.</p>}
        {(!accessToken || replay) && <div className="case-replay">
        {accessToken ? <p>The replay removes the injected load from the observed {alert.duration_min}-minute window and preserves the room’s normal scheduled and standby demand. Both sides use the same tariff for those intervals.</p> : <p>
          After confirming the room is empty, switch off equipment that can safely be turned off. This preview caps room demand at {formatNumber.format(preview.target_kw)} kW over the same {alert.duration_min}-minute window. It assumes enough discretionary load is available and essential equipment stays powered.
        </p>}
        <div className="table-scroll" role="region" aria-label="Replay metrics" tabIndex={0}><table>
          <caption>Same-window simulated comparison</caption>
          <thead><tr><th scope="col">Metric</th><th scope="col">Observed simulation</th><th scope="col">Projected with correction</th></tr></thead>
          <tbody>
            <tr><th scope="row">Energy (kWh)</th><td>{formatNumber.format(estimate.observed_kwh)}</td><td>{formatNumber.format(estimate.projected_kwh)}</td></tr>
            <tr><th scope="row">Peak (kW)</th><td>{formatNumber.format(estimate.observed_peak_kw)}</td><td>{formatNumber.format(estimate.projected_peak_kw)}</td></tr>
          </tbody>
        </table></div>
        <p>Simulated reduction of {formatNumber.format(estimate.estimated_avoided_kwh)} kWh and ₹{formatNumber.format(estimate.estimated_avoided_inr)}{accessToken ? (comparisonId ? " using the tariff saved with this replay" : " using the current site tariff") : ` at the demo tariff of ₹${formatNumber.format(preview.rate_inr_per_kwh)}/kWh`}.</p>
        {comparisonId ? (
          <Link className="case-link" href={{ pathname: "/workspace/optimization", query: { scope, comparison: comparisonId } }}>Open before-and-after comparison →</Link>
        ) : !accessToken && !comparisonsReady ? (
          <p>Applying a correction requires the demo corrections migration in Supabase.</p>
        ) : (
          <div className="apply-correction">
            <p>Apply saves a separate replay with the injected load switched off for this window. Your ongoing run keeps its original readings.</p>
            <label>
              <input type="checkbox" checked={confirmed} disabled={pending} onChange={(event) => setConfirmed(event.target.checked)} />{" "}
              {alert.kind === "rising_demand" ? "Confirm the simulated correction preserves the scheduled workload." : "Confirm the room is unoccupied and the simulated load is safe to switch off."}
            </label>
            <button type="button" disabled={!confirmed || pending || Boolean(accessToken && !replay?.tariff)} onClick={() => void applyCorrection()}>
              {pending ? "Saving replay…" : "Approve simulated fix"}
            </button>
            {applyError && <p role="alert">{applyError} <button onClick={() => { setApplyError(""); setConfirmed(false); reload(); }}>Reload investigation</button></p>}
          </div>
        )}
      </div>}
      {!accessToken && alert.id.startsWith("after-hours:classroom:") && <CorrectiveTask alertId={alert.id} comparisonId={comparisonId} />}
    {workflow}</aside></>
  );
}

export default function InvestigationView({ alertId, scope }: { alertId?: string; scope?: "site" | "demo" }) {
  const { session, error } = useAccount();
  if (scope !== "demo" && !error && session === undefined) {
    return <main id="main-content"><h1>Investigations</h1><p role="status">Checking sign-in…</p></main>;
  }
  if (scope === "site" && !session) {
    return <main id="main-content"><h1>Investigations</h1><p><Link href="/auth">Sign in</Link> to open site investigations.</p></main>;
  }
  const siteSession = scope === "demo" ? null : session;
  return <RunInvestigations key={`${siteSession?.user.id ?? "demo"}:${alertId ?? ""}`} alertId={alertId} accessToken={siteSession?.access_token} />;
}

function RunInvestigations({ alertId, accessToken }: { alertId?: string; accessToken?: string }) {
  const site = Boolean(accessToken);
  const [query,search]=useState("");
  const [filter,setFilter]=useState("all");
  const [run, setRun] = useState<{
    revision: number;
    cases?: CaseSummary[];
    selected?: Detail;
    case_groups?: DemoAlert[][];
    comparisons?: { id: string; alert_id: string }[];
    comparisons_ready?: boolean;
    replay_preview?: Comparison;
    replay_saved?: boolean;
  } | null>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const endpoint = accessToken
          ? "/api/site/run?view=cases" + (alertId ? `&alert=${encodeURIComponent(alertId)}` : "")
          : "/api/demo/run?comparisons=1";
        const response = await fetch(endpoint, {
          cache: "no-store", signal: controller.signal,
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        let body = await response.json();
        if(response.ok && accessToken && !alertId && !body.selected && body.cases?.length){
          const detail=await fetch(endpoint+"&alert="+encodeURIComponent(body.cases[0].id),{headers:{Authorization:"Bearer "+accessToken},signal:controller.signal,cache:"no-store"});
          if(detail.ok)body={...body,...await detail.json()};
        }
        if (controller.signal.aborted) return;
        if (response.status === 404) {
          setRun(null);
        } else if (response.ok) {
          setRun(body);
        } else {
          throw new Error(body.message);
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : "Could not load investigations.");
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [accessToken, alertId, retry]);

  function acceptWorkflow(workflow: Workflow) {
    setRun(current => {
      if (!current?.selected) return current;
      const selected = { ...current.selected, status: workflow.status, assignee: workflow.assignee, workflow };
      return { ...current, selected, cases: current.cases?.map(c => c.id === selected.id ? { ...c, status: workflow.status, assignee: workflow.assignee } : c) };
    });
  }

  const groups = run?.case_groups ?? [];
  const demoGroup = alertId ? groups.find(group => group.some(alert => alert.id === alertId)) : groups[0];
  const selected = run?.selected ?? demoGroup?.[0];
  const queue = site ? run?.cases ?? [] : groups.map(group => ({
    ...group[0], occurrence_count: group.length, status: "detected", severity: "",
  }));
  const comparisonId = run?.replay_saved ? run.replay_preview?.id : run?.comparisons?.find((item) => item.alert_id === selected?.id)?.id;
  return (
    <main id="main-content">
      <nav className="case-links" aria-label="Investigation shortcuts">
        <Link className="case-link" href={site ? "/workspace" : "/workspace?scope=demo"}>← Overview</Link>
        <Link className="case-link" href={site ? "/workspace/lab?scope=site" : "/workspace/lab?scope=demo"}>Open Simulation Lab →</Link>
        {site && <Link className="case-link" href="/workspace/investigations?scope=demo">Campus demo →</Link>}
      </nav>
      {error && <p role="alert">{error} <button onClick={() => { setError(""); setRetry((value) => value + 1); }}>Retry</button></p>}
      {run === undefined && !error && <p role="status">Loading recent meter alerts…</p>}
      <div className="incident-work"><aside className="incident-list"><h2>Incident queue</h2>
        <input type="search" aria-label="Search cases" placeholder="Search cases" value={query} onChange={e=>search(e.target.value)}/>
        <select aria-label="Filter case status" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option>
          {[...new Set(site?(run?.cases??[]).map(c=>c.status):["detected"])].map(s=><option key={s} value={s}>{s}</option>)}</select>
        {queue.filter(c=>(filter==="all"||filter===c.status)&&
          [c.room_name,caseName(c.kind),c.status,c.severity].join(" ").toLowerCase().includes(query.toLowerCase())).map(c=>
          <Link key={c.id} aria-current={selected?.id===c.id?"page":undefined} href={{pathname:"/workspace/investigations",query:{scope:site?"site":"demo",alert:c.id}}}>
            <strong>{c.room_name} · {caseName(c.kind)}</strong><small>{c.status}{c.severity&&" · "+c.severity} · {c.occurrence_count} {c.occurrence_count === 1 ? "occurrence" : "occurrences"}</small></Link>)}
        </aside>{!selected&&run!==undefined&&<section><h2>{alertId?"Case unavailable":"No case selected"}</h2><p>{site&&run===null?<Link href="/setup">Set up your site</Link>:<Link href={site?"/workspace/lab":"/workspace/lab?scope=demo"}>Open Simulation Lab</Link>}</p></section>}
      {run && selected && <Investigation key={selected.id} alert={selected} occurrences={run.selected?.occurrences ?? demoGroup ?? [selected]} previousId={run.selected?.previous_id} revision={run.revision} comparisonId={comparisonId} comparisonsReady={run.comparisons_ready} accessToken={accessToken} replay={run.replay_preview} reload={() => setRetry((value) => value + 1)} status={run.selected?.status} severity={run.selected?.severity} workflow={run.selected && accessToken && <CaseWorkflow key={`${run.selected.id}:${run.selected.workflow.version}`} item={run.selected} updated={acceptWorkflow} token={accessToken} replaySaved={Boolean(run.replay_saved)} reload={() => { setError(""); setRetry(v => v + 1); }} />} />}</div>
    </main>
  );
}
