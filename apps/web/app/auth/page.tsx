"use client";

import Link from "next/link";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import Brand from "../brand";
import styles from "./auth.module.css";
import photo from "./solar-reference.png";
import { useState } from "react";
import { useAccount } from "./account";

type Mode = "signin" | "signup" | "reset";
const titles = { signin: "Sign in", signup: "Create an account", reset: "Reset password" };

export default function AuthPage() {
  const { client, session, error: configError, recovery, finishRecovery } = useAccount();
  const [mode, setMode] = useState<Mode>("signin");
  const [visible, setVisible] = useState(false);
  const signedIn = session && !recovery;
  const signingIn = mode === "signin" && !recovery;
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

  function switchMode(next: Mode) {
    setMode(next);
    setVisible(false);
    setMessage("");
    setError("");
  }

  return (
    <main id="main-content" className={`earth ${styles.page}`}>
      <header className={styles.top}>
        <Brand /><span aria-hidden="true" />
        <Link className="action" href="/workspace/lab?scope=demo">Try demo</Link>
      </header>
      <aside className={styles.scene}>
        <div className={styles.house}><img src={photo.src} alt="" /></div>
        <h2>See energy <em>clearly.</em></h2>
        <p>Understand where power goes.<br />Decide what changes.</p>
      </aside>
      <div className={styles.formArea}>
        <h1>{signedIn ? "Your account" : signingIn ? "Welcome back" : title}</h1>
        {signedIn ? <p>Signed in as {session.user.email}</p> : <p className={styles.intro}>
          {signingIn ? "Sign in to your workspace." : recovery ? "Enter at least eight characters." :
            mode === "signup" ? "Save your site and simulation." : "Enter your email to request a reset link."}
        </p>}
        {configError && <p role="alert">{configError}</p>}
        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
        {!configError && session === undefined && <p role="status">Checking sign-in…</p>}
        {signedIn ? (
          <div className={styles.account}>
            <Link className="action primary" href="/workspace">Open dashboard</Link>
            <Link className="action" href="/setup">Open site setup</Link>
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
        ) : !configError && session !== undefined && (
          <form onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
            {!recovery && <div>
              <label htmlFor="email">Email</label>
              <input type="email" name="email" id="email" autoComplete="email" placeholder="Enter your email" required />
            </div>}
            {(recovery || mode !== "reset") && <div>
              <div className={styles.row}>
                <label htmlFor="password">Password</label>
                {signingIn && <button className={styles.text} type="button" disabled={busy} onClick={() => switchMode("reset")}>Forgot password?</button>}
              </div>
              <div className={styles.password}>
                <input key={title} type={visible ? "text" : "password"} name="password" id="password"
                  placeholder={signingIn ? "Enter your password" : "At least 8 characters"}
                  autoComplete={signingIn ? "current-password" : "new-password"} minLength={signingIn ? undefined : 8} required />
                <button className={styles.eye} type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
                  {visible ? <EyeOff /> : <Eye />}
                </button>
              </div>
            </div>}
            <button className={`primary ${styles.submit}`} disabled={busy}>{busy ? "Please wait…" : title}</button>
            {!recovery && <p className={styles.switch}>
              {signingIn ? "New to Urja Netra? " : "Already have an account? "}
              <button className={styles.text} type="button" disabled={busy} onClick={() => switchMode(signingIn ? "signup" : "signin")}>
                {signingIn ? "Create an account" : "Sign in"}
              </button>
            </p>}
          </form>
        )}
        <Link className={`action ${styles.demo}`} href="/workspace/lab?scope=demo">Continue to demo</Link>
        <p className={styles.note}><LockKeyhole size={19} />The demo runs separately from your site.</p>
      </div>
    </main>
  );
}
