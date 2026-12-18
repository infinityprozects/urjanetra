import LabView from "./lab-view";

export default async function Lab({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const { scope } = await searchParams;
  return <LabView demo={scope === "demo"} />;
}
