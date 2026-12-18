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
    client, userId, site: owned?.site, error: owned?.error,
    pending: (session === undefined && !authError) || Boolean(userId && !owned),
  };
}

export async function fetchSiteBill(site: Site, asOf?: string, budgetPaise?: number, signal?: AbortSignal) {
  const response = await fetch("/api/setup?view=billing", {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal,
    body: JSON.stringify({
      site,
      as_of: asOf ? Number(asOf) : undefined,
      budget_paise: budgetPaise,
    }),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.message ?? "Could not calculate the site bill.");
  return body;
}
