import WorkPage from "../work-page";
import "../planning.css";
import Link from "next/link";
import TechnicianWork from "./technician-work";
import InvestigationView from "./investigation-view";

export default async function InvestigationsPage({
  searchParams,
}: {
  searchParams: Promise<{ alert?: string; scope?: string }>;
}) {
  const { alert, scope } = await searchParams;
  const alertId = typeof alert === "string" ? alert : undefined;
  const tools=[["All cases",scope==="demo"?"?scope=demo":""],["My assignments","?scope=assignments"],["Manage technicians","?scope=members"]] as const;
  return <WorkPage demo={scope==="demo"}><div className="incidents-page"><header className="work-context">Energy workspace · Simulated incidents</header><h1>Investigations</h1>
    <nav className="planning-tabs" aria-label="Investigation tools">{tools.map(([label,query],i)=><Link key={label} href={"/workspace/investigations"+query}
      aria-current={(i===(scope==="assignments"?1:scope==="members"?2:0))?"page":undefined}>{label}</Link>)}</nav>
    {scope==="assignments"||scope==="members"?<TechnicianWork members={scope==="members"}/>:<InvestigationView alertId={alertId} scope={scope==="site"||scope==="demo"?scope:alertId?"demo":undefined}/>}
  </div></WorkPage>;
}
