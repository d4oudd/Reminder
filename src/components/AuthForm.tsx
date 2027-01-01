"use client";
import { FormEvent, useEffect, useState } from "react";
import { oauthSignIn, Provider, signIn, signUp } from "@/lib/auth";
import { homeUrl } from "@/lib/site";
import { authConfig, supabase, urlError } from "@/lib/supabase";
import { AuthShell } from "@/components/AuthShell";
import { ForgotPassword } from "@/components/ForgotPassword";
import { PasswordField } from "@/components/PasswordField";

const icons = {
  google: <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>,
  github: <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>,
};

type View = "signin" | "signup" | "forgot";

export function AuthForm() {
  const [view, setView] = useState<View>("signin");
  const [busy, setBusy] = useState<"" | "form" | Provider>("");
  const [msg, setMsg] = useState({ text: urlError ? `Sign-in did not finish: ${urlError}` : "", bad: true });
  const [username, setUsername] = useState("");
  const [checked, setChecked] = useState({ name: "", free: false });
  const [pw, setPw] = useState({ password: "", confirm: "" });
  const name = username.trim();
  const valid = /^[A-Za-z0-9_.]{3,30}$/.test(name);

  useEffect(() => {
    if (view !== "signup" || !valid) return;
    let live = true;
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc("username_available", { p_username: name });
      if (live && !error && typeof data === "boolean") setChecked({ name, free: data });
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [view, name, valid]);

  // Coming back from a provider with the Back button restores the page as it was; unlock it.
  useEffect(() => {
    const reset = () => setBusy("");
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const go = (next: View) => { setView(next); setMsg({ text: "", bad: false }); setPw({ password: "", confirm: "" }); };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const value = (k: string) => String(f.get(k) ?? "");
    setBusy("form"); setMsg({ text: "", bad: false });
    if (view === "signup") {
      const { ok, message } = await signUp(supabase, { username: name, email: value("email"), password: value("password"), confirm: value("confirm") }, homeUrl());
      if (ok) { go("signin"); setUsername(""); }
      setMsg({ text: message, bad: !ok });
    } else {
      setMsg({ text: await signIn(supabase, value("identifier"), value("password")), bad: true });
    }
    setBusy("");
  }

  async function social(provider: Provider) {
    setBusy(provider); setMsg({ text: "", bad: false });
    const text = await oauthSignIn(supabase, provider, homeUrl(), authConfig);
    if (text) { setMsg({ text, bad: true }); setBusy(""); }
  }

  if (view === "forgot") return <AuthShell><div className="card"><ForgotPassword onBack={() => go("signin")} /></div></AuthShell>;

  const signup = view === "signup";
  return (
    <AuthShell>
      <div className="card">
        <h1>{signup ? "Create your account" : "Welcome back!"}</h1>
        <p className="sub">{signup ? "Set up your medicines in a few minutes." : "Your health routine is waiting for you."}</p>
        <form key={view} onSubmit={submit} style={{ display: "grid", gap: "1rem" }}>
          {signup ? (
            <>
              <label>Username<input name="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Choose a username" required minLength={3} maxLength={30} pattern="[A-Za-z0-9_.]+" autoCapitalize="none" autoComplete="username" />
                <span className="hint" aria-live="polite">{!valid ? "3 to 30 letters, numbers, dots or underscores." : checked.name !== name ? "Checking availability…" : checked.free ? "✓ Username is available" : "✗ That username is taken"}</span></label>
              <label>Email<input name="email" type="email" required placeholder="you@example.com" autoComplete="email" /></label>
              <PasswordField label="Password" name="password" placeholder="At least 8 characters" minLength={8} autoComplete="new-password" onChange={(e) => setPw({ ...pw, password: e.target.value })} />
              <PasswordField label="Confirm Password" name="confirm" placeholder="Repeat your password" minLength={8} autoComplete="new-password" onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
              {pw.confirm && <span className="hint" aria-live="polite">{pw.password === pw.confirm ? "✓ Passwords match" : "✗ Passwords do not match yet"}</span>}
            </>
          ) : (
            <>
              <label>Username<input name="identifier" required placeholder="Enter your username" autoCapitalize="none" autoCorrect="off" autoComplete="username" /></label>
              <PasswordField label="Password" name="password" placeholder="Enter your password" autoComplete="current-password" />
              <button type="button" className="link end" onClick={() => go("forgot")}>Forgot password?</button>
            </>
          )}
          <button className="primary" disabled={!!busy}>{signup ? (busy === "form" ? "Creating account…" : "Create account") : busy === "form" ? "Signing in…" : "Sign In"}</button>
        </form>
        {msg.text && <p className={msg.bad ? "note bad" : "note"} role={msg.bad ? "alert" : "status"}>{msg.text}</p>}
        {!signup && (
          <>
            <div className="or">OR CONTINUE WITH</div>
            {(["google", "github"] as const).map((p) => (
              <button key={p} type="button" className="social" disabled={!!busy} onClick={() => social(p)}>{icons[p]}{busy === p ? "Connecting…" : `Continue with ${p === "google" ? "Google" : "GitHub"}`}</button>
            ))}
          </>
        )}
        <p className="switch">{signup ? "Already have an account? " : "New to Reminder? "}<button type="button" className="link" disabled={!!busy} onClick={() => go(signup ? "signin" : "signup")}>{signup ? "Back to sign in" : "Create account"}</button></p>
      </div>
    </AuthShell>
  );
}
