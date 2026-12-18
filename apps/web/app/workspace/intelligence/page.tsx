import Intelligence from "./site-intelligence";

export default async function IntelligencePage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const { scope } = await searchParams;
  return <Intelligence scope={scope} />;
}
