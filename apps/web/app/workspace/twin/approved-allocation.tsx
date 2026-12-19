"use client";

import "../planning.css";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount } from "../../auth/account";
import { Comparison, type ComparisonRoom, type Plan } from "../optimization/site-rationing";

export default function ApprovedAllocation({ id }: { id: string }) {
  const { session, error: authError } = useAccount();
  const token = session?.access_token;
  const [result, setResult] = useState<{ rooms: ComparisonRoom[]; plan: Plan }>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setResult(undefined);
    setError("");
    async function load() {
      const response = await fetch("/api/site/run?view=supply-plan&allocation=" + encodeURIComponent(id), {
        headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: controller.signal,
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.message);
      if (!controller.signal.aborted) setResult(body);
    }
    load().catch(problem => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [token, id]);
  return <main id="main-content"><h1>Digital Twin</h1>
    <Link href="/workspace/optimization?view=rationing&scope=site">Back to allocations</Link>
    {authError || error ? <p role="alert">{authError || error}</p>
      : session === null ? <Link href="/auth">Sign in to view this allocation</Link>
      : result && token ? <Comparison rooms={result.rooms} plan={result.plan} approved />
      : <p role="status">Loading approved window…</p>}
  </main>;
}
