import MeterDashboard from "./meter-dashboard";

export default async function Overview({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const { scope } = await searchParams;
  return <MeterDashboard source={scope === "demo" ? "session" : undefined} />;
}
