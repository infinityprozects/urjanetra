"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { supplyNumber as number, useSupplyCut } from "../use-supply-cut";

const RelocationScene = dynamic(() => import("./relocation-scene"), { ssr: false, loading: () => <p>Loading campus floor…</p> });

export default function RelocationView({ cutId }: { cutId?: string }) {
  const { cut, error, retry } = useSupplyCut(cutId);
  const plan = cut?.plan;
  const moved = plan?.feasible ? plan.proposed.findIndex((item, index) => item.room_id !== plan.baseline[index].room_id) : -1;
  const origin = moved >= 0 ? plan?.baseline[moved] : undefined;
  const target = moved >= 0 && plan?.feasible ? plan.proposed[moved] : undefined;
  return (
    <main id="main-content">
      <div className="page-heading">
        <div><h1>3D Digital Twin</h1><p>Proposed activity relocation during the campus supply cut.</p></div>
        <Link className="button" href={{ pathname: "/workspace/optimization", query: { view: "rationing", ...(cutId ? { cut: cutId } : {}) } }}>Back to rationing plan</Link>
      </div>
      {error && <p role="alert">{error} <button onClick={retry}>Retry</button></p>}
      {cut === undefined && !error && <p role="status">Loading the proposed move…</p>}
      {cut === null && <p>No supply cut is available for this session.</p>}
      {plan && !plan.feasible && <p>{plan.reason} There is no proposed move.</p>}
      {plan?.feasible && !target && <p>The feasible plan keeps activities in their original rooms.</p>}
      {origin && target && (
        <section aria-labelledby="relocation-title">
          <h2 id="relocation-title">{target.activity}</h2>
          <p><strong className="load-high">{origin.room_name}</strong> → <strong className="load-normal">{target.room_name}</strong> · Start at +{target.start_min} min · {target.people} people, {target.room_capacity} seats · {target.required_equipment} available</p>
          <RelocationScene fromRoom={origin.room_id} toRoom={target.room_id} />
          <p>Illustrative campus layout. Amber marks the original room and green marks the proposed room. Activity demand changes from {number.format(origin.load_kw)} kW to {number.format(target.load_kw)} kW.</p>
        </section>
      )}
    </main>
  );
}
