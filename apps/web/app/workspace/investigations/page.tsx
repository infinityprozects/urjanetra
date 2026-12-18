import Link from "next/link";
import TechnicianWork from "./technician-work";
import InvestigationView from "./investigation-view";

export default async function InvestigationsPage({
  searchParams,
}: {
  searchParams: Promise<{ alert?: string; scope?: string }>;
}) {
  const { alert, scope } = await searchParams;
  const alertId = typeof alert === "string" ? alert : undefined;
  if (scope === "assignments" || scope === "members") return <TechnicianWork members={scope === "members"} />;
  return <><nav className="twin-orbit" aria-label="Investigation tools"><Link href="/workspace/investigations?scope=assignments">My assignments</Link>
    <Link href="/workspace/investigations?scope=members">Manage site technicians</Link></nav><InvestigationView alertId={alertId} scope={scope === "site" || scope === "demo" ? scope : alertId ? "demo" : undefined} /></>;
}
