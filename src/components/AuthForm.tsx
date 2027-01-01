"use client";
import { FormEvent, useState } from "react";
import { signIn, signUp } from "@/lib/auth";
import { homeUrl } from "@/lib/site";
import { supabase } from "@/lib/supabase";

export function AuthForm() {
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const value = (name: string) => String(f.get(name) ?? "");
    setBusy(true); setMsg("");
    if (creating) {
      const { ok, message } = await signUp(supabase, { username: value("username"), email: value("email"), password: value("password"), confirm: value("confirm") }, homeUrl());
      if (ok) { form.reset(); setCreating(false); }
      setMsg(message);
    } else {
      setMsg(await signIn(supabase, value("identifier"), value("password")));
    }
    setBusy(false);
  }

  return (
    <form key={creating ? "signup" : "signin"} onSubmit={submit} className="mt-8 grid gap-4">
      <h1 className="text-3xl font-bold">Reminder</h1>
      {creating ? (
        <>
          <label>Username<input name="username" required minLength={3} maxLength={30} pattern="[A-Za-z0-9_.]+" title="Letters, numbers, dots and underscores" autoCapitalize="none" autoComplete="username" /></label>
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <label>Password<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
          <label>Confirm Password<input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
        </>
      ) : (
        <>
          <label>Email or Username<input name="identifier" required autoCapitalize="none" autoCorrect="off" autoComplete="username" /></label>
          <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
        </>
      )}
      <button className="primary" disabled={busy}>{creating ? "Create account" : "Sign in"}</button>
      <button type="button" disabled={busy} onClick={() => { setCreating(!creating); setMsg(""); }}>{creating ? "Back to sign in" : "Create account"}</button>
      <p role="status">{msg}</p>
    </form>
  );
}
