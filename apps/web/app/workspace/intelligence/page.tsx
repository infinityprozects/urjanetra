import WorkPage from "../work-page";
import Intelligence from "./site-intelligence";

export default async function IntelligencePage({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const { scope } = await searchParams;
  return <WorkPage demo={scope === "demo" || scope === "campus-report"}><Intelligence scope={scope} /></WorkPage>;
}
