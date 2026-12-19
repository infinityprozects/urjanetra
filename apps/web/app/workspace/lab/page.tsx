import LabView from "./lab-view";

import WorkPage from "../work-page";

export default async function Lab({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  const { scope } = await searchParams;
  return <WorkPage demo={scope === "demo"}><LabView demo={scope === "demo"} /></WorkPage>;
}
