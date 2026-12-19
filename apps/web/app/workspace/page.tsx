import { SharedOverview } from "./monitor-access";
import MeterDashboard from "./meter-dashboard";

export default async function Overview({ searchParams }: { searchParams: Promise<{ scope?: string; monitor?: string }> }) {
  const { scope, monitor } = await searchParams;
  if (monitor) return <SharedOverview ownerId={monitor}/>;
  return <MeterDashboard source={scope === "demo" ? "session" : undefined} />;
}
