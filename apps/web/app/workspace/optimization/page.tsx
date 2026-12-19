import WorkPage from "../work-page";
import "../planning.css";
import Link from "next/link";
import OptimizedTwin from "../twin/optimized-twin";
import OptimizationView from "./optimization-view";
import SiteRationing from "./site-rationing";
import AccountBudgetView from "./account-budget-view";

export default async function OptimizationPage({
  searchParams,
}: {
  searchParams: Promise<{ comparison?: string; view?: string; cut?: string; as_of?: string; scope?: string }>;
}) {
  const { comparison, view: requestedView, cut, as_of, scope } = await searchParams;
  const view = requestedView ?? (!scope && !comparison ? "rationing" : "replays");
  const comparisonId = typeof comparison === "string" ? comparison : undefined;
  const source = scope === "site" || scope === "demo" ? scope : cut || comparisonId ? "demo" : undefined;
  const tabs = [["replays", "Corrective replays"], ["rationing", "Power rationing & relocation"],
    ["budget", "Reverse budgeting"], ["schedule", "Operational scheduling"]];
  return <WorkPage demo={source==="demo"}><div className="planning-page"><header className="work-context">Energy workspace · Simulated plans</header><h1>Optimization</h1><nav className="planning-tabs" aria-label="Optimization tools">{tabs.map(([id, label]) =>
    <Link key={id} aria-current={(view ?? "replays") === id ? "page" : undefined}
      href={{ pathname: "/workspace/optimization", query: { view: id, ...(source ? { scope: source } : {}) } }}>{label}</Link>)}</nav>
    {view === "rationing" ? <SiteRationing scope={source} cut={cut} />
      : view === "budget" ? <AccountBudgetView key={`${source}:${as_of}`} scope={source} asOf={typeof as_of === "string" && /^\d+$/.test(as_of) ? as_of : undefined} />
      : view === "schedule" ? <OptimizedTwin source={source === "demo" ? "session" : "site"} />
      : <OptimizationView comparisonId={comparisonId} scope={source} />}</div></WorkPage>;
}
