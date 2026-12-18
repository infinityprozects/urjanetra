"use client";

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import type { Site } from "../setup/site-config";

let clientRequest: Promise<SupabaseClient> | undefined;

function getClient() {
  clientRequest ??= fetch("/api/auth-config", { cache: "no-store" })
    .then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      return createClient(body.url, body.key);
    })
    .catch((error) => { clientRequest = undefined; throw error; });
  return clientRequest;
}

export function useAccount() {
  const [client, setClient] = useState<SupabaseClient>();
  const [session, setSession] = useState<Session | null>();
  const [error, setError] = useState("");
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    getClient().then((instance) => {
      if (cancelled) return;
      setClient(instance);
      const { data } = instance.auth.onAuthStateChange((event, next) => {
        setSession(next);
        if (event === "PASSWORD_RECOVERY") setRecovery(true);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    }).catch((failure) => { if (!cancelled) setError(failure.message); });
    return () => { cancelled = true; unsubscribe?.(); };
  }, []);

  return { client, session, error, recovery, finishRecovery: () => setRecovery(false) };
}

export async function readAccountSite(client: SupabaseClient, userId: string, signal?: AbortSignal) {
  const request = client.from("account_sites").select("config").eq("owner_id", userId);
  if (signal) request.abortSignal(signal);
  const { data, error } = await request.maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.config) return null;
  const { twin_history, technicians, ...site } = data.config;
  return site as Site;
}

export async function writeAccountSite(client: SupabaseClient, userId: string, site: Site, previous?: Site) {
  if (previous) {
    const { data } = await client.auth.getSession();
    if (!data.session || data.session.user.id !== userId) throw new Error("Sign in again before changing the site.");
    const response = await fetch("/api/site/run?view=config-edit", { method: "POST",
      headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ previous, site }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? "Could not save the site.");
    return;
  }
  const { error } = await client.from("account_sites").insert({ owner_id: userId, config: site });
  if (error) throw new Error(error.message);
}
