import BillingView from "./billing-view";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ as_of?: string; scope?: string }> }) {
  const { as_of, scope } = await searchParams;
  return <BillingView key={`${scope}:${as_of}`} demo={scope === "demo"} asOf={typeof as_of === "string" && /^\d+$/.test(as_of) ? as_of : undefined} />;
}
