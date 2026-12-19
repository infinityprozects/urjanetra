"use client";

import {useState} from "react";
import SupplyCutControl from "../lab/supply-cut-control";
import AllocationMap from "./allocation-map";
import Link from "next/link";
import { supplyNumber as number, supplyTime, useSupplyCut } from "../use-supply-cut";

export default function RationingView({ cutId }: { cutId?: string }) {
  const [showLatest, setShowLatest] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const { cut, error, retry } = useSupplyCut(showLatest ? undefined : cutId, refresh);
  const plan = cut?.plan;
  const [slot,setSlot]=useState(0),[room,select]=useState("");
  return (
    <main id="main-content">
      <div className="allocation-work"><aside className="allocation-constraints"><h2>Constraints</h2>
        <div><p>Protect campus standby loads and schedule activities within the available power.</p></div>
        <div className="twin-orbit">
          <SupplyCutControl onSaved={() => { setShowLatest(true); setRefresh(v => v + 1); setSlot(0); }} />
          <Link className="button" href="/workspace/optimization?view=budget&scope=demo">Reverse budgeting</Link>
          <Link className="button" href="/workspace/optimization?scope=demo">Corrective replays</Link>
        </div>
      </aside><div className="allocation-result"><h2>Proposed allocation</h2>
      {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
      {cut === undefined && !error && <p role="status">Loading supply cut…</p>}
      {cut === null && <p>{cutId ? "This supply cut is unavailable in this run." : "Set the available power and schedule a campus cut to see the allocation."}</p>}
      {cut && plan && (
        <section>
<span className="case-badge">{plan.feasible ? "Feasible" : "Infeasible"}</span>
          <p>Starts {supplyTime.format(new Date(cut.starts_at))} IST · 60-minute cut · Full supply assumed after restoration</p>
          <dl className="metrics">
            <div><dt>Available power</dt><dd>{number.format(plan.capacity_kw)} kW</dd></div>
            <div><dt>Protected standby</dt><dd>{number.format(plan.protected_kw)} kW</dd></div>
            <div><dt>Original peak demand</dt><dd>{number.format(plan.baseline_peak_kw)} kW</dd></div>
            {plan.feasible && <div><dt>Minimum spare power</dt><dd>{number.format(plan.capacity_kw-plan.proposed_peak_kw)} kW</dd></div>}
            {plan.feasible && <div><dt>Proposed peak demand</dt><dd>{number.format(plan.proposed_peak_kw)} kW</dd></div>}
          </dl>
          <p>Standby reserved in every slot: {plan.protected_loads.map((load) => `${load.room_name} ${number.format(load.kw)} kW`).join(", ")}.</p>
          {plan.feasible ? (
            <>
              <label>Compare interval <select value={slot} onChange={e=>setSlot(Number(e.target.value))}>{Array.from({length:Math.max(plan.baseline_slots_kw.length,...plan.proposed.map(a=>Math.ceil(a.end_min/15)))}).map((_,i)=><option key={i} value={i}>{i*15}–{(i+1)*15} min</option>)}</select></label>
              <div className="allocation-pair">{[plan.baseline,plan.proposed].map((activities,i)=><AllocationMap key={i} title={i?"Proposed":"Current"} selected={room} choose={select} rooms={plan.protected_loads.map(load=>{
                const active=activities.filter(a=>a.room_name===load.room_name && a.start_min<=slot*15 && a.end_min>slot*15);
                return {id:load.room_name,name:load.room_name,active:active.length>0,kw:load.kw+active.reduce((s,a)=>s+a.load_kw,0),changed:active.some(a=>plan.proposed.some(p=>p.activity===a.activity&&plan.baseline.some(b=>b.activity===a.activity&&(p.start_min!==b.start_min||p.room_id!==b.room_id))))};
              })}/>)}</div>
              <p>{plan.proposed.some(p => plan.baseline.some(b => b.activity === p.activity && (p.room_id !== b.room_id || p.start_min !== b.start_min))) ? "Select an activity time below to inspect its room." : "No changes needed. The original schedule fits."}</p>
              <p>{plan.completed_during_cut} of {plan.baseline.length} activities finish during the cut. All meet their deadlines, including any work deferred until power is restored.</p>
              <Link className="button button-primary" href={{ pathname: "/workspace/twin", query: { view: "rationing", cut: cut.id } }}>Show proposed move in 3D</Link>
            </>
          ) : (
            <div className="forecast-alerts">
              <p role="alert">{plan.reason}{plan.essential_shortfall_kw > 0 && <> Essential shortfall: <strong>{number.format(plan.essential_shortfall_kw)} kW</strong>. The planner will retain every protected load.</>}</p>
              {plan.minimum_service_peak_kw != null && <p>The lowest compatible peak for all required activities is {number.format(plan.minimum_service_peak_kw)} kW.</p>}
            </div>
          )}
          <table>
            <caption>Campus activities · minutes from start of cut</caption>
            <thead><tr><th scope="col">Activity and requirements</th><th scope="col">Original</th><th scope="col">Proposed</th><th scope="col">Deadline</th></tr></thead>
            <tbody>{plan.baseline.map((activity, index) => {
              const proposed = plan.feasible ? plan.proposed[index] : undefined;
              const moves = proposed && proposed.room_id !== activity.room_id;
              return (
                <tr key={activity.activity}>
                  <th scope="row">{activity.activity}<br /><small>{activity.people} people · {activity.required_equipment}</small></th>
                  <td>{activity.room_name}<br />{activity.start_min}–{activity.end_min} min</td>
                  <td>{proposed ? <>{proposed.room_name}<br /><button onClick={() => { setSlot(Math.floor(proposed.start_min/15)); select(proposed.room_name); }}>{proposed.start_min}–{proposed.end_min} min</button>{moves && <><br />Relocate · seats {proposed.room_capacity}</>}{proposed.start_min >= plan.restoration_min && <><br />Deferred until restoration</>}</> : "—"}</td>
                  <td>{activity.deadline_min} min</td>
                </tr>
              );
            })}</tbody>
          </table>
          <table>
            <caption>Power during the supply cut</caption>
            <thead><tr><th scope="col">Minutes</th><th scope="col">Original (kW)</th><th scope="col">Proposed (kW)</th><th scope="col">Available (kW)</th></tr></thead>
            <tbody>{plan.baseline_slots_kw.map((kw, index) => (
              <tr key={index}><th scope="row">{index * 15}–{(index + 1) * 15}</th><td className={kw > plan.capacity_kw ? "load-high" : undefined}>{number.format(kw)}</td><td>{plan.feasible ? number.format(plan.proposed_slots_kw[index]) : "—"}</td><td>{number.format(plan.capacity_kw)}</td></tr>
            ))}</tbody>
          </table>
          <p>This is a planning preview for the campus exercise. Room moves and deferred activities are proposed for simulation only.</p>
        </section>
      )}
    </div></div></main>
  );
}
