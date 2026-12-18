import TwinView from "./twin-view";
import RelocationView from "./relocation-view";

export default async function TwinPage({
  searchParams,
}: {
  searchParams: Promise<{ comparison?: string; view?: string; cut?: string }>;
}) {
  const { comparison, view, cut } = await searchParams;
  if (view === "rationing") return <RelocationView cutId={typeof cut === "string" ? cut : undefined} />;
  return <TwinView comparisonId={typeof comparison === "string" ? comparison : undefined} />;
}
