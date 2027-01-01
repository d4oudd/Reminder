"use client";
import { FormEvent, useState } from "react";
import { homeUrl } from "@/lib/site";
import { supabase } from "@/lib/supabase";

export function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setBusy(true); setSent(false); setError("");
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${homeUrl()}reset-password/` });
    setBusy(false);
    if (!error) return setSent(true);
    setError(error.status === 429 ? "Too many requests. Wait a few minutes, then try again." : `Could not send the reset link. ${error.message}`);
  }

  return (
    <form onSubmit={send} className="grid gap-4">
      <h1>Reset your password</h1>
      <p className="sub">Enter your registered email. We need it to send you a secure reset link.</p>
      <label>Email<input name="email" type="email" required autoComplete="email" placeholder="you@example.com" /></label>
      <button className="primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
      <button type="button" onClick={onBack}>Back to sign in</button>
      {sent && <p role="status" className="note">If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.</p>}
      {error && <p role="alert" className="note bad">{error}</p>}
    </form>
  );
}
