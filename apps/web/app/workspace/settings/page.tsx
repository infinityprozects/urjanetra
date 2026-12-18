"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readAccountSite, useAccount, writeAccountSite } from "../../auth/account";
import LayoutEditor from "./layout-editor";
import { RoomFields, SiteDetails } from "../../setup/site-fields";
import { sectors, siteSnapshot, type Presets, type Site } from "../../setup/site-config";

export default function Settings() {
  const { client, session, error } = useAccount();
  return (
    <main id="main-content">
      <h1>Settings</h1>
      {client && session ? (
        <SavedSiteEditor key={session.user.id} client={client} userId={session.user.id} />
      ) : error ? <p role="alert">{error}</p>
        : session === undefined ? <p role="status">Checking sign-in…</p>
        : <p><Link href="/auth">Sign in</Link> to edit your saved site.</p>}
    </main>
  );
}

function SavedSiteEditor({ client, userId }: { client: SupabaseClient; userId: string }) {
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
      <p>Edit the {sectors[draft.sector].toLowerCase()} site saved to your account.</p>
      <form onSubmit={(event) => { event.preventDefault(); if (!busy && changed) void save(draft); }}>
        <section>
          <h2>Site details</h2>
          <SiteDetails site={draft} disabled={busy} onChange={edit} />
        </section>
        <section>
          <h2>Rooms, equipment, and schedules</h2>
          <p>Standby demand runs continuously. Additional equipment demand follows each room’s operating hours.</p>
          <RoomFields site={draft} presets={presets} busy={busy} onChange={(rooms) => edit({ rooms })} />
        </section>
        <LayoutEditor rooms={draft.rooms} busy={busy} onChange={(rooms) => edit({ rooms })} />
        {saveError && <p role="alert">{saveError}</p>}
        {message && <p role="status">{message}</p>}
        <div className="setup-actions twin-orbit">
          <button className="button-primary" disabled={!changed || busy}>{busy ? "Saving…" : "Save changes"}</button>
          <button type="button" disabled={!changed || busy} onClick={() => { setDraft(saved ?? undefined); setSaveError(""); setMessage(""); }}>Discard changes</button>
          <Link className="button" href="/workspace">Open Overview</Link>
        </div>
      </form>
    </>
  );
}
