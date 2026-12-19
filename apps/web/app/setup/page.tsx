"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { loadSite, sectors, siteSnapshot, type Presets, type Sector, type Site } from "./site-config";
import { useAccount, readAccountSite, writeAccountSite } from "../auth/account";
import type { SupabaseClient } from "@supabase/supabase-js";

import { Check, LogOut } from "lucide-react";
import Brand from "../brand";
import Rooms from "./rooms";
import styles from "./setup.module.css";
import { SiteDetails } from "./site-fields";

export default function Setup() {
  const { client, session, error } = useAccount();
  return (
    <main id="main-content" className={`earth ${styles.setup}`}>
      <header className={styles.top}>
        <Brand /><span>Organization Setup</span>
        <Link className="action" href={session ? "/workspace" : "/"}><LogOut size={19}/>Exit setup</Link>
      </header>
      {client && session ? <SiteEditor key={session.user.id} client={client} userId={session.user.id} /> :
        <div className={styles.gate}>
          <h1>Organization Setup</h1>
          {!error && session === undefined ? <p role="status">Checking sign-in…</p> : <>
            {error && <p role="alert">{error}</p>}
            <p>Sign in to save your site and reopen it on another device.</p>
            <div className="twin-orbit">
              <Link className="action primary" href="/auth">Sign in or create an account</Link>
              <Link className="action" href="/workspace/lab?scope=demo">Try demo</Link>
            </div>
          </>}
        </div>}
    </main>
  );
}

function SiteEditor({ client, userId }: { client: SupabaseClient; userId: string }) {
  const router = useRouter();
  const [site, setSite] = useState<Site>({ name: "", location: "", sector: "education", rooms: [] });
  const [presets, setPresets] = useState<Presets>();
  const [step, setStep] = useState(0);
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
      if (saved) { setSite(saved); setPreviousSite(saved); }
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
    const incomplete = site.rooms.findIndex(room => !room.name.trim() || room.equipment.some(device => !device.name.trim()));
    if (incomplete >= 0) {
      const room = site.rooms[incomplete];
      setError(`Complete the room and equipment names in ${room.name.trim() || "Room " + (incomplete + 1)}.`);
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

  const names = ["Site details", "Sector preset", "Rooms & layout"];
  const headings = [previousSite ? "Review your site." : "Tell us about your site.", "Choose a sector preset.", "Make this site yours."];
  const instructions = [
    previousSite ? `Editing ${previousSite.name}. Your saved site updates when you launch the dashboard.` : "Name your simulated site and add its location.",
    "Choose a starting set of rooms and equipment. Preset schedules use India Standard Time.",
    "Add rooms, set their operating schedule and key equipment, and define the floor layout for your simulation.",
  ];

  return (
    <>
      {loadError && <p role="alert">{loadError} <button type="button" onClick={() => { setLoadError(""); setPresetError(""); setRetry((value) => value + 1); }}>Retry</button></p>}
      {!loaded && !loadError && <p role="status">Loading your saved site…</p>}
      {loaded && <>
      <ol className={styles.steps} aria-label="Setup steps">
        {names.map((name, index) => <li key={name} aria-current={step === index ? "step" : undefined} data-done={index < step}>
          <span>{index < step ? <Check /> : index + 1}</span>
          <strong>{index < step && `${index + 1}  `}{name}</strong>
        </li>)}
      </ol>
      <form className={styles.form} onSubmit={(event) => { event.preventDefault(); if (!busy) void next(); }}>
        <div className={styles.lead}>
          <h1>{headings[step]}</h1>
          <p>{instructions[step]}</p>
        </div>
        {step === 0 && <div className={styles.details}>
          <SiteDetails site={site} onChange={(update) => setSite({ ...site, ...update })} />
          {localDraft && <button type="button" onClick={() => { setSite(localDraft); setLocalDraft(null); }}>Use previous browser setup as a draft</button>}
        </div>}
        {step === 1 && (
          <>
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
            {site.rooms.length > 0 && <p>Changing the sector replaces the rooms in this draft. Your saved site updates at launch.</p>}
          </>
        )}
        {step === 2 && presets && <Rooms site={site} presets={presets} busy={busy} onChange={rooms => setSite({ ...site, rooms })} />}
        <footer className={styles.footer}>
          {error && <p role="alert">{error}</p>}
          <div>{site.name || "Site details"}{step > 0 && ` · ${sectors[site.sector]}`}{step === 2 && ` · ${site.rooms.length} ${site.rooms.length === 1 ? "room" : "rooms"}`}</div>
          {step > 0 && <button type="button" disabled={busy} onClick={() => { setError(""); setStep(step - 1); }}>Back</button>}
          <button className="primary" disabled={busy || (step === 1 && !presets)} type="submit">{busy ? "Launching…" : step === 2 ? "Launch dashboard" : "Continue"}</button>
        </footer>
      </form>
      </>}
    </>
  );
}
