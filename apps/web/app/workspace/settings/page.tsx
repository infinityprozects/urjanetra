"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAccountSite, useAccount, writeAccountSite } from "../../auth/account";
import WorkPage from "../work-page";
import FloorWorkspace from "./floor-workspace";
import { RoomFields, SiteDetails } from "../../setup/site-fields";
import { sectors, siteSnapshot, type DemandPolicy, type Presets, type Site } from "../../setup/site-config";

export default function Settings() {
  const { client, session, error } = useAccount();
  return (
    <WorkPage><main id="main-content">
      <header className="work-context">Workspace · Site configuration</header><h1>Settings</h1>
      {client && session ? (
        <SavedSiteEditor key={session.user.id} client={client} userId={session.user.id} />
      ) : error ? <p role="alert">{error}</p>
        : session === undefined ? <p role="status">Checking sign-in…</p>
        : <p><Link href="/auth">Sign in</Link> to edit your saved site.</p>}
    </main></WorkPage>
  );
}

function SavedSiteEditor({ client, userId }: { client: SupabaseClient; userId: string }) {
  const [tab, setTab] = useState("Site identity");
  useEffect(() => { if (location.hash === "#floor-layout") setTab("Floor layout"); else if (location.hash === "#alerts") setTab("Smart alerts"); }, []);
  const [saved, setSaved] = useState<Site | null>();
  const [draft, setDraft] = useState<Site>();
  const [presets, setPresets] = useState<Presets>();
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const loadPresets = fetch("/api/setup", { signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      return body as Presets;
    });
    Promise.all([readAccountSite(client, userId, controller.signal), loadPresets])
      .then(([site, defaults]) => {
        if (controller.signal.aborted) return;
        setPresets(defaults);
        setSaved(site);
        setDraft(site ?? undefined);
      })
      .catch((error) => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [client, userId, attempt]);

  function edit(update: Partial<Site>) {
    setDraft((site) => site ? { ...site, ...update } : site);
    setMessage("");
    setSaveError("");
  }

  async function save(site: Site) {
    setBusy(true);
    setMessage("");
    setSaveError("");
    const clean = {
      ...site, name: site.name.trim(), location: site.location.trim(),
      rooms: site.rooms.map((room) => ({
        ...room, name: room.name.trim(),
        equipment: room.equipment.map((device) => ({ ...device, name: device.name.trim() })),
      })),
    };
    try {
      await siteSnapshot(clean);
      await writeAccountSite(client, userId, clean, saved ?? undefined);
      setSaved(clean);
      setDraft(clean);
      setMessage("Site settings saved.");
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save the site.");
    } finally { setBusy(false); }
  }

  if (loadError) return <p role="alert">{loadError} <button onClick={() => { setLoadError(""); setAttempt((i) => i + 1); }}>Retry</button></p>;
  if (saved === null) return <p><Link href="/setup">Set up a site</Link> before editing its settings.</p>;
  if (!draft || !presets) return <p role="status">Loading your saved site…</p>;

  const changed = JSON.stringify(saved) !== JSON.stringify(draft);
  return (
    <>
      <nav className="work-tabs" aria-label="Settings sections">{["Site identity","Rooms & equipment","Floor layout","Smart alerts"].map(name =>
        <button key={name} aria-pressed={tab===name} onClick={()=>setTab(name)}>{name}</button>)}</nav>
      <p><strong>{draft.name}</strong>　·　{sectors[draft.sector]}　·　{draft.rooms.length} rooms</p>
      <form onSubmit={(event) => { event.preventDefault(); if (!busy && changed) void save(draft); }}>
        {tab === "Site identity" && <section>
          <h2>Site details</h2>
          <SiteDetails site={draft} disabled={busy} onChange={edit} />
        </section>}
        {tab === "Rooms & equipment" && <section>
          <h2>Rooms, equipment, and schedules</h2>
          <p>Standby demand runs continuously. Additional equipment demand follows each room’s operating hours.</p>
          <RoomFields site={draft} presets={presets} busy={busy} onChange={(rooms) => edit({ rooms })} />
        </section>}
        {tab === "Floor layout" && <FloorWorkspace rooms={draft.rooms} busy={busy} onChange={rooms=>edit({rooms})} />}
        {tab === "Smart alerts" && <section><h2>Site demand alerts</h2>
          <label><input type="checkbox" checked={!!draft.demand_policy} disabled={busy}
            onChange={e => edit({demand_policy:e.target.checked ? {limit_kw:10, consecutive:3, observed:true, predicted:true} : null})}/> Monitor a site power limit</label>
          {draft.demand_policy && <fieldset disabled={busy}><legend>Power limit and evidence</legend>
            <label>Site limit (kW) <input type="number" step="any" min="0.000001" max="1000000" required
              value={draft.demand_policy.limit_kw || ""} onChange={e=>edit({demand_policy:{...draft.demand_policy!,limit_kw:Number(e.target.value)}})}/></label>
            <label><input type="checkbox" checked={draft.demand_policy.observed}
              onChange={e=>edit({demand_policy:{...draft.demand_policy!,observed:e.target.checked}})}/> Alert on observed demand</label>
            <label>Time continuously above limit <select disabled={!draft.demand_policy.observed} value={draft.demand_policy.consecutive}
              onChange={e=>edit({demand_policy:{...draft.demand_policy!,consecutive:Number(e.target.value) as DemandPolicy["consecutive"]}})}>
              {[1,2,3,6].map(n=><option key={n} value={n}>{n*5} minutes</option>)}</select></label>
            <label><input type="checkbox" checked={draft.demand_policy.predicted}
              onChange={e=>edit({demand_policy:{...draft.demand_policy!,predicted:e.target.checked}})}/> Warn about forecast breaches in the next 24 hours</label>
            <p>High severity starts at 25% above the limit. Saving a new policy restarts observed monitoring at the next five-minute boundary.</p>
          </fieldset>}
          <Link href="/workspace/investigations?scope=limits">View limit evidence</Link>
        </section>}
        {saveError && <p role="alert">{saveError}</p>}
        {message && <p role="status">{message}</p>}
        <div className="savebar"><strong>{changed ? "Unsaved changes" : "Saved site settings"}</strong>
          <button className="button-primary" disabled={!changed || busy}>{busy ? "Saving…" : "Save changes"}</button>
          <button type="button" disabled={!changed || busy} onClick={() => { setDraft(saved ?? undefined); setSaveError(""); setMessage(""); }}>Discard changes</button>
          <Link className="button" href="/workspace">Open Overview</Link>
        </div>
      </form>
    </>
  );
}
