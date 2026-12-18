"use client";

import { useEffect, useState } from "react";
import { readAccountSite, useAccount } from "../auth/account";
import type { Site } from "../setup/site-config";

export function useBillingSite() {
  const { client, session, error: authError } = useAccount();
  const userId = session?.user.id;
  const [loaded, setLoaded] = useState<{ userId: string; site: Site | null; error?: string }>();

  useEffect(() => {
    if (!client || !userId) return;
    const controller = new AbortController();
    readAccountSite(client, userId, controller.signal)
      .then((site) => { if (!controller.signal.aborted) setLoaded({ userId, site }); })
      .catch((error) => {
        if (!controller.signal.aborted) setLoaded({ userId, site: null, error: error.message });
      });
    return () => controller.abort();
  }, [client, userId]);

  const owned = userId && loaded?.userId === userId ? loaded : undefined;
  return {
    client, userId, token: session?.access_token, site: owned?.site, error: owned?.error,
    pending: (session === undefined && !authError) || Boolean(userId && !owned),
  };
}

export async function fetchSiteBill(token: string, asOf?: string, budgetPaise?: number, signal?: AbortSignal) {
  const query = new URLSearchParams({ view: "billing" });
  if (asOf) query.set("as_of", asOf);
  if (budgetPaise !== undefined) query.set("budget_paise", String(budgetPaise));
  const response = await fetch(`/api/site/run?${query}`, {
    headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message ?? "Could not calculate the site bill.");
  return body;
}
