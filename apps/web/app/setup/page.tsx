"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { loadSite, sectors, siteSnapshot, type Presets, type Sector, type Site } from "./site-config";
import { useAccount, readAccountSite, writeAccountSite } from "../auth/account";
import type { SupabaseClient } from "@supabase/supabase-js";

import LayoutEditor from "../workspace/settings/layout-editor";
import { RoomFields, SiteDetails } from "./site-fields";

export default function Setup() {
  const { client, session, error } = useAccount();
  if (client && session) return <SiteEditor key={session.user.id} client={client} userId={session.user.id} />;
  return (
    <main id="main-content">
      <h1>Organization Setup</h1>
      {!error && session === undefined ? <p role="status">Checking sign-in…</p> : (
        <>
          {error && <p role="alert">{error}</p>}
          <p>Sign in to save your site and reopen it on another device.</p>
          <div className="twin-orbit"><Link className="button button-primary" href="/auth">Sign in or create an account</Link><Link className="button" href="/workspace/lab?scope=demo">Try Demo</Link></div>
        </>
      )}
    </main>
  );
}

function SiteEditor({ client, userId }: { client: SupabaseClient; userId: string }) {
  const router = useRouter();
  const [site, setSite] = useState<Site>({ name: "", location: "", sector: "education", rooms: [] });
  const [presets, setPresets] = useState<Presets>();
  const [step, setStep] = useState(0);
  const [editing, setEditing] = useState(false);
  const [previousSite, setPreviousSite] = useState<Site>();
  const [busy, setBusy] = useState(false);
  const [presetError, setPresetError] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [localDraft, setLocalDraft] = useState<Site | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    readAccountSite(client, userId, controller.signal).then((saved) => {
      if (controller.signal.aborted) return;
      if (saved) { setSite(saved); setPreviousSite(saved); setEditing(true); }
      else setLocalDraft(loadSite());
      setLoaded(true);
    }).catch((failure) => {
      if (!controller.signal.aborted) setLoadError(failure.message);
    });
    return () => controller.abort();
  }, [client, userId, retry]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/setup", { signal: controller.signal }).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      setPresets(body);
    }).catch((failure) => {
      if (!controller.signal.aborted) setPresetError(failure instanceof Error ? failure.message : "Could not load presets.");
    });
    return () => controller.abort();
  }, [retry]);

  function choosePreset(sector: Sector) {
    if (!presets) return;
    const rooms = presets[sector].rooms.map(({ name, schedule_from, equipment }) => ({
      id: crypto.randomUUID(), name, schedule_from, equipment,
    }));
    setSite({ ...site, sector, rooms });
  }

  async function next() {
    setError("");
    if (step < 2) {
      if (step === 0 && (!site.name.trim() || !site.location.trim())) {
        setError("Enter a site name and location.");
        return;
      }
      if (step === 1 && !site.rooms.length) choosePreset(site.sector);
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      const clean = { ...site, name: site.name.trim(), location: site.location.trim() };
      await siteSnapshot(clean);
      await writeAccountSite(client, userId, clean, previousSite);
      router.push("/workspace");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save the site.");
      setBusy(false);
    }
  }

  const names = ["Site details", "Sector preset", "Rooms and equipment"];

  return (
    <main id="main-content">
      <h1>Organization Setup</h1>
      <p>Configure a simulated site. Your saved site follows your account.</p>
      {loadError && <p role="alert">{loadError} <button type="button" onClick={() => { setLoadError(""); setPresetError(""); setRetry((value) => value + 1); }}>Retry</button></p>}
      {!loaded && !loadError && <p role="status">Loading your saved site…</p>}
      {loaded && <>
      {localDraft && step === 0 && <button type="button" onClick={() => { setSite(localDraft); setLocalDraft(null); }}>Use previous browser setup as a draft</button>}
      <ol className="setup-steps" aria-label="Setup steps">
        {names.map((name, index) => <li key={name} aria-current={step === index ? "step" : undefined}>{name}</li>)}
      </ol>
      <form onSubmit={(event) => { event.preventDefault(); void next(); }}>
        <h2>{names[step]}</h2>
        {step === 0 && (
          <SiteDetails site={site} onChange={(update) => setSite({ ...site, ...update })} />
        )}
        {step === 1 && (
          <>
            <p>Preset schedules use India Standard Time. The location labels your site.</p>
            {!presets && !presetError && <p role="status">Loading sector presets…</p>}
            {presetError && <p role="alert">{presetError} <button type="button" onClick={() => { setPresetError(""); setRetry((value) => value + 1); }}>Retry</button></p>}
            {presets && (
              <div className="setup-presets">
                {(Object.keys(sectors) as Sector[]).map((sector) => (
                  <label key={sector} className="entry-panel">
                    <input type="radio" name="sector" checked={site.sector === sector} onChange={() => choosePreset(sector)} />
                    <strong>{sectors[sector]}</strong>
                    <span>{presets[sector].name} · {presets[sector].rooms.length} rooms</span>
                  </label>
                ))}
              </div>
            )}
            {editing && <p>Changing the sector replaces the rooms in this draft. Your saved site updates at launch.</p>}
          </>
        )}
        {step === 2 && presets && (
          <>
            <p>{site.name} · {site.location} · {sectors[site.sector]}. Standby runs continuously. Additional load runs during the selected schedule.</p>
            <RoomFields site={site} presets={presets} busy={busy} onChange={(rooms) => setSite({ ...site, rooms })} />
            <LayoutEditor rooms={site.rooms} busy={busy} onChange={rooms=>setSite({...site,rooms})} />
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="twin-orbit setup-actions">
          {step > 0 && <button type="button" disabled={busy} onClick={() => { setError(""); setStep(step - 1); }}>Back</button>}
          <button className="button-primary" disabled={busy || (step === 1 && !presets)} type="submit">{busy ? "Launching…" : step === 2 ? "Launch dashboard" : "Continue"}</button>
          <Link className="button" href="/workspace/lab?scope=demo">Try Demo</Link>
        </div>
      </form>
      </>}
    </main>
  );
}
