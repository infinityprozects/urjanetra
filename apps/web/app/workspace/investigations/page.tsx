import InvestigationView from "./investigation-view";

export default async function InvestigationsPage({
  searchParams,
}: {
  searchParams: Promise<{ alert?: string }>;
}) {
  const { alert } = await searchParams;
  return <InvestigationView alertId={typeof alert === "string" ? alert : undefined} />;
}
