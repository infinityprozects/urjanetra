"use client";

import { useEffect, useState } from "react";
import type { Site, Footprint } from "../setup/site-config";
import { readAccountSite, useAccount } from "../auth/account";
import LiveStage from "./twin/live-stage";
import Overview from "./overview";
import type { DemoAlert } from "./demo-alert";

export type Snapshot = {
  supply_allocations?: { id: string; start: number; end: number; capacity_kw: number; peak_kw: number; work_minutes: number }[];
  approved_schedules?: { id: string; room_name: string; destination_name?: string; start: number; end: number; delay: number; status: string }[];
  name: string;
  location?: string;
  virtual_ts: string;
  timezone: string;
  rate_inr_per_kwh: number;
  totals: {
    power_kw: number;
    energy_today_kwh: number;
    cost_today_inr: number;
    peak_today_kw: number;
  };
  rooms: { building?:string; floor?:number; footprint?: Footprint; id: string; name: string; power_kw: number; energy_today_kwh: number }[];
  history_today: { start_ts: string; duration_s: number; avg_kw: number; energy_kwh: number }[];
};


export default function MeterDashboard({ twin = false, source }: { twin?: boolean; source?: string }) {
  const { client, session, error } = useAccount();
  return <Dashboard twin={twin} source={source} key={`${source ?? "default"}:${session?.user.id ?? (session === undefined && !error ? "loading" : "guest")}`} client={client} userId={session?.user.id} accessToken={session?.access_token} checking={session === undefined && !error} />;
}

function Dashboard({ client, userId, accessToken, checking, twin, source }: { source?: string; twin: boolean; client: ReturnType<typeof useAccount>["client"]; userId?: string; accessToken?: string; checking: boolean }) {
  const [sector, setSector] = useState(source === "site" ? "session" : source ?? "session");
  const [reading, setReading] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [run, setRun] = useState<{ id: string; running: boolean; speed: number; alerts?: DemoAlert[] }>();
  const [site, setSite] = useState<Site | null>();
  const [siteError, setSiteError] = useState("");

  useEffect(() => {
    if (checking) return;
    if (!client || !userId) { setSite(null); return; }
    const controller = new AbortController();
    readAccountSite(client, userId, controller.signal).then((saved) => {
      if (controller.signal.aborted) return;
      if (saved && (!source || source === "site")) setSector("site");
      setSite(saved);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      setSiteError(failure.message);
      setSite(null);
    });
    return () => controller.abort();
  }, [checking, client, userId, source]);

  useEffect(() => {
    if (site === undefined) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    async function refresh() {
      try {
        if (sector === "site" && site && accessToken) {
          const response = await fetch("/api/site/run", {
            headers: { Authorization: `Bearer ${accessToken}` }, signal: controller.signal, cache: "no-store",
          });
          const result = await response.json();
          if (controller.signal.aborted) return;
          if (!response.ok) throw new Error(result.message);
          const { id, running, speed, snapshot, alerts } = result;
          setRun({ id, running, speed, alerts });
          setReading(snapshot);
          setError("");
          return;
        }
        if (sector === "session") {
          const session = await fetch("/api/demo/run", { signal: controller.signal });
          if (session.ok) {
            const { id, running, speed, snapshot, alerts } = await session.json();
            if (controller.signal.aborted) return;
            setRun({ id, running, speed, alerts });
            setReading(snapshot);
            setError("");
            return;
          }
          if (session.status !== 404) {
            const body = await session.json();
            throw new Error(body.message ?? "Could not load the Lab run.");
          }
        }
        const preset = sector === "session" ? "education" : sector;
        const response = await fetch(`/api/demo/${preset}`, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message);
        if (controller.signal.aborted) return;
        setRun(undefined);
        setReading(body);
        setError("");
      } catch (failure) {
        if (controller.signal.aborted) return;
        setError(failure instanceof Error ? failure.message : "Could not load readings.");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 5000);
      }
    }

    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [accessToken, sector, site]);

  const picker = (
    <select aria-label="Data source" value={sector} onChange={event => {
      setReading(undefined);
      setRun(undefined);
      setError("");
      setSector(event.target.value);
    }}>
      {site && <option value="site">{site.name} · My site</option>}
      <option value="session">Campus demo run</option>
      <option value="education">Education preset</option>
      <option value="residential">Residential preset</option>
      <option value="industrial">Industrial preset</option>
      <option value="commercial">Commercial preset</option>
    </select>
  );

  if (!twin) return <Overview sector={sector} picker={picker} reading={reading} run={run}
    token={accessToken} owner={!!site} error={error} siteError={siteError} />;

  return <LiveStage token={accessToken} key={sector} data={reading} site={sector==="site"?site:null} run={run} picker={picker}
    source={sector==="session"&&!run?"education":sector} error={[error,siteError].filter(Boolean).join(" ")} />;
}
