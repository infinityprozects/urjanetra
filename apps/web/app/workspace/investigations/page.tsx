import InvestigationView from "./investigation-view";

export default async function InvestigationsPage({
  searchParams,
}: {
  searchParams: Promise<{ alert?: string; scope?: string }>;
}) {
  const { alert, scope } = await searchParams;
  const alertId = typeof alert === "string" ? alert : undefined;
  return <InvestigationView alertId={alertId} scope={scope === "site" || scope === "demo" ? scope : alertId ? "demo" : undefined} />;
}
