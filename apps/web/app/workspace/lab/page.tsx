import LabView from "./lab-view";

import WorkPage from "../work-page";

export default async function Lab({ searchParams }: { searchParams: Promise<{ scope?: string; mode?: string }> }) {
  const { scope, mode } = await searchParams;
  return <WorkPage demo={scope === "demo"}><LabView demo={scope === "demo"} chaos={mode === "chaos"}/></WorkPage>;
}
