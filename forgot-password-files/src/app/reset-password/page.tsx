"use client";
import { FormEvent, useEffect, useState } from "react";
import { configured, endRecovery, inRecovery, linkError, supabase } from "@/lib/supabase";
import { ForgotPassword } from "@/components/ForgotPassword";

type Status = "checking" | "ready" | "invalid" | "request" | "done";
// A full load on purpose: it clears the failed-link flag.
// eslint-disable-next-line @next/next/no-location-assign-relative-destination
const home = () => window.location.assign(`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/`);

export default function ResetPasswordPage() {
  const [status, setStatus] = useState<Status>("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const { data } = supabase.auth.onAuthStateChange((_, session) => {
      // Deferred: the client announces PASSWORD_RECOVERY just after the first session event.
      // Only a recovery session may set a password here; a normal sign-in may not.
      timers.push(setTimeout(() => {
        const ok = !linkError && session !== null && inRecovery(session.user.id);
        // The router can put the tokens back after the client removes them, so remove them again.
        if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
        setStatus((s) => (s === "done" || s === "request" ? s : ok ? "ready" : "invalid"));
      }, 0));
    });
    return () => { timers.forEach(clearTimeout); data.subscription.unsubscribe(); };
  }, []);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    if (password !== f.get("repeat")) return setError("The passwords do not match.");
    setBusy(true); setError("");
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      if (error.name === "AuthSessionMissingError" || error.status === 401 || error.status === 403) return setStatus("invalid");
      return setError(error.message);
    }
    setStatus("done");
    endRecovery();
    // Ends the recovery session and any other sessions, so the new password is needed everywhere.
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) await supabase.auth.signOut({ scope: "local" });
  }

  async function cancel() {
    endRecovery();
    await supabase.auth.signOut({ scope: "local" });
    home();
  }

  if (!configured) return <p>Add your Supabase keys to .env.local (see README.md).</p>;

  return (
    <div className="mt-8 grid gap-4">
      <h1 className="text-3xl font-bold">Reminder</h1>
      {status === "checking" && <p role="status">Checking your reset link…</p>}

      {status === "ready" && (
        <form onSubmit={save} className="grid gap-4">
          <h2 className="text-2xl font-bold">Choose a new password</h2>
          <label>New password<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
          <label>Confirm new password<input name="repeat" type="password" required minLength={8} autoComplete="new-password" /></label>
          <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
          <button type="button" onClick={cancel} disabled={busy}>Cancel</button>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 font-semibold text-red-800">{error}</p>}
        </form>
      )}

      {status === "invalid" && (
        <>
          <p role="alert" className="rounded-xl bg-red-50 p-3 font-semibold text-red-800">This reset link is invalid or has expired. Each link works only once. Request a new one.</p>
          <button className="primary" onClick={() => setStatus("request")}>Request a new link</button>
          <button onClick={home}>Go to Reminder</button>
        </>
      )}

      {status === "request" && <ForgotPassword onBack={home} />}

      {status === "done" && (
        <>
          <p role="status" className="rounded-xl bg-teal-50 p-3 font-semibold text-teal-800">Your password has been updated. Sign in with your new password.</p>
          <button className="primary" onClick={home}>Go to sign in</button>
        </>
      )}
    </div>
  );
}
