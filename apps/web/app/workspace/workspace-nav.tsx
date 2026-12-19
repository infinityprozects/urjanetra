import Link from "next/link";
import { usePathname } from "next/navigation";
import { Box, ChartNoAxesColumn, FileText, FlaskConical, House, Leaf, Menu, Search, Settings, UserRound } from "lucide-react";
import Brand from "../brand";
import styles from "./overview.module.css";

const pages = [
  ["Overview", "", House],
  ["Digital Twin", "/twin", Box],
  ["Energy Intelligence", "/intelligence", ChartNoAxesColumn],
  ["Investigations", "/investigations", Search],
  ["Optimization", "/optimization", Leaf],
  ["Simulation Lab", "/lab", FlaskConical],
  ["Billing & Reports", "/billing", FileText],
  ["Settings", "/settings", Settings],
] as const;

export default function WorkspaceNav({ source, owner, signedIn }: { source: string; owner: boolean; signedIn: boolean }) {
  const pathname = usePathname();
  const menu = <>
    <nav aria-label="Workspace">
      {pages.map(([label, path, Icon]) => {
        const route = "/workspace" + path;
        const params = path === "/twin" ? "?view=live&source=" + source :
          ["/lab", "/investigations"].includes(path) ? "?scope=" + (source === "site" ? "site" : "demo") : "";
        return <Link key={path} href={route + params} aria-current={route === pathname ? "page" : undefined}>
          <Icon />{label}
        </Link>;
      })}
    </nav>
    <Link href="/auth" className={styles.account}><UserRound />{owner ? "Site owner" : signedIn ? "My account" : "Sign in"}</Link>
  </>;
  return <aside className={styles.sidebar}>
    <Brand />
    <div className={styles.desktop}>{menu}</div>
    <details className={styles.mobile}>
      <summary><Menu size={20} />Workspace</summary>
      <div>{menu}</div>
    </details>
  </aside>;
}
