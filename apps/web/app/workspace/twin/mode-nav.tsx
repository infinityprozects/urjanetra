import Link from "next/link";
import { twinThemes, type TwinMode } from "./twin-layout";

export default function ModeNav({ mode, source }: { mode: TwinMode; source: string }) {
  return <nav className="mode-links" aria-label="Digital Twin mode">
    {(Object.keys(twinThemes) as TwinMode[]).map(view =>
      <Link key={view} aria-current={view === mode ? "page" : undefined}
        href={{ pathname: "/workspace/twin", query: { view, source } }}>{twinThemes[view].label}</Link>)}
  </nav>;
}
