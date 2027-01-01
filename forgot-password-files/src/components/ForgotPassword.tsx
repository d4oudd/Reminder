"use client";
import { FormEvent, useState } from "react";
import { supabase } from "@/lib/supabase";

export function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setBusy(true); setSent(false); setError("");
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH || ""}/reset-password` });
    setBusy(false);
    if (!error) return setSent(true);
    setError(error.status === 429 ? "Too many requests. Wait a few minutes, then try again." : `Could not send the reset link. ${error.message}`);
  }

  return (
    <form onSubmit={send} className="grid gap-4">
      <h2 className="text-2xl font-bold">Reset your password</h2>
      <p>Enter your email and we will send you a link to choose a new password.</p>
      <label>Email<input name="email" type="email" required autoComplete="email" /></label>
      <button className="primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
      <button type="button" onClick={onBack}>Back to sign in</button>
      {sent && <p role="status" className="rounded-xl bg-teal-50 p-3 font-semibold text-teal-800">If an account exists for that email, a reset link is on its way. Check your inbox and spam folder.</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 font-semibold text-red-800">{error}</p>}
    </form>
  );
}
