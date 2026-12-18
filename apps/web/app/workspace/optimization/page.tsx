import OptimizationView from "./optimization-view";
import RationingView from "./rationing-view";
import AccountBudgetView from "./account-budget-view";

export default async function OptimizationPage({
  searchParams,
}: {
  searchParams: Promise<{ comparison?: string; view?: string; cut?: string; as_of?: string; scope?: string }>;
}) {
  const { comparison, view, cut, as_of, scope } = await searchParams;
  if (view === "rationing") return <RationingView cutId={typeof cut === "string" ? cut : undefined} />;
  if (view === "budget") return <AccountBudgetView key={`${scope}:${as_of}`} scope={scope} asOf={typeof as_of === "string" && /^\d+$/.test(as_of) ? as_of : undefined} />;
  const comparisonId = typeof comparison === "string" ? comparison : undefined;
  return <OptimizationView comparisonId={comparisonId} scope={scope === "site" || scope === "demo" ? scope : comparisonId ? "demo" : undefined} />;
}
