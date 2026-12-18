"use client";

import Link from "next/link";
import { useState } from "react";
import { useAccount } from "./account";

type Mode = "signin" | "signup" | "reset";
const titles = { signin: "Sign in", signup: "Create an account", reset: "Reset password" };

export default function AuthPage() {
  const { client, session, error: configError, recovery, finishRecovery } = useAccount();
  const [mode, setMode] = useState<Mode>("signin");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const title = recovery ? "Choose a new password" : titles[mode];

  async function submit(form: FormData) {
    if (!client || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const redirectTo = new URL("/auth", location.origin).href;
    try {
      if (recovery) {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw error;
        finishRecovery();
        setMessage("Password updated.");
      } else if (mode === "signup") {
        const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        if (!data.session) setMessage("Check your inbox for the confirmation link, then sign in.");
      } else if (mode === "reset") {
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
        if (error) throw error;
        setMessage("If an account exists for that address, check your inbox for a reset link.");
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not complete the request.");
    } finally { setBusy(false); }
  }

  return (
    <main id="main-content">
      <h1>{session && !recovery ? "Your account" : title}</h1>
      {configError && <p role="alert">{configError}</p>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {!configError && session === undefined && <p role="status">Checking sign-in…</p>}
      {session && !recovery ? (
        <>
          <p>Signed in as {session.user.email}</p>
          <div className="twin-orbit">
            <Link className="button button-primary" href="/workspace">Open dashboard</Link>
            <Link className="button" href="/setup">Open site setup</Link>
            <button type="button" disabled={busy} onClick={async () => {
              if (!client) return;
              setBusy(true); setError(""); setMessage("");
              try {
                const { error } = await client.auth.signOut({ scope: "local" });
                if (error) throw error;
              } catch (failure) {
                setError(failure instanceof Error ? failure.message : "Could not sign out.");
              } finally { setBusy(false); }
            }}>Sign out</button>
          </div>
        </>
      ) : !configError && session !== undefined && (
        <form onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
          <div className="setup-fields">
            {!recovery && <label>Email<input type="email" name="email" autoComplete="email" required /></label>}
            {(recovery || mode !== "reset") && <label>Password<input type="password" name="password" autoComplete={mode === "signin" && !recovery ? "current-password" : "new-password"} minLength={mode === "signin" && !recovery ? undefined : 8} required /></label>}
          </div>
          <div className="twin-orbit setup-actions">
            <button className="button-primary" disabled={busy}>{busy ? "Please wait…" : title}</button>
            {!recovery && (Object.keys(titles) as Mode[]).filter((item) => item !== mode).map((item) => (
              <button type="button" disabled={busy} key={item} onClick={() => { setMode(item); setError(""); setMessage(""); }}>{titles[item]}</button>
            ))}
          </div>
        </form>
      )}
      <p className="setup-actions"><Link href="/workspace/lab?scope=demo">Try Demo without an account</Link></p>
    </main>
  );
}
