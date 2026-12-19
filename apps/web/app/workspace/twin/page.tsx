import ApprovedAllocation from "./approved-allocation";
import HistoryTwin from "./history-twin";
import MeterDashboard from "../meter-dashboard";
import OptimizedTwin from "./optimized-twin";
import ForecastTwin from "./forecast-twin";
import TwinView from "./twin-view";
import RelocationView from "./relocation-view";

export default async function TwinPage({
  searchParams,
}: {
  searchParams: Promise<{ allocation?: string; comparison?: string; view?: string; cut?: string; scope?: string; source?: string }>;
}) {
  const { allocation, comparison, view, cut, scope, source } = await searchParams;
  if (view === "allocation") return <ApprovedAllocation key={allocation} id={allocation ?? ""} />;
  if (view === "history") return <HistoryTwin source={source && ["session","education","industrial","commercial","residential"].includes(source) ? source : "site"} />;
  if (view === "optimized") return <OptimizedTwin source={source && ["session","education","industrial","commercial","residential"].includes(source) ? source : "site"} />;
  if (view === "forecast") {
    const allowed = ["site", "session", "education", "industrial", "commercial", "residential"];
    return <ForecastTwin key={source} source={source && allowed.includes(source) ? source : "education"} />;
  }
  if (view === "rationing") return <RelocationView cutId={typeof cut === "string" ? cut : undefined} />;
  if (view === "live" || (!view && !comparison)) {
    const validSource = source && ["session", "site", "education", "industrial", "commercial", "residential"].includes(source);
    return <MeterDashboard twin source={validSource ? source : undefined} />;
  }
  return <TwinView scope={scope === "site" ? "site" : "demo"} comparisonId={typeof comparison === "string" ? comparison : undefined} />;
}
