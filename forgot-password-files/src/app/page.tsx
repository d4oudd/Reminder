"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { configured, inRecovery, linkError, supabase } from "@/lib/supabase";
import { ForgotPassword } from "@/components/ForgotPassword";
import { FamilyScreen } from "@/components/FamilyScreen";
import { Notifications } from "@/components/Notifications";
import { watchNotifications } from "@/lib/family";
import { ProfileScreen } from "@/components/ProfileScreen";
import { Avatar } from "@/components/Avatar";
import { defaultUsername, getProfiles, Profile, saveProfile } from "@/lib/profiles";
import { DoseEvent, Med, daysLeft, doses } from "@/lib/domain";


export default function Page() {
  const [session, setSession] = useState<Session | null>(null);
  const [meds, setMeds] = useState<Med[]>([]);
  const [events, setEvents] = useState<DoseEvent[]>([]);
  const [unread, setUnread] = useState(0);
  const [grace, setGrace] = useState(30);
  const [tab, setTab] = useState("Medicines");
  const [edit, setEdit] = useState<Med | "new" | null>(null);
  const [times, setTimes] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [profile, setProfile] = useState<Profile>();
  const [version, setVersion] = useState(0);
  const [forgot, setForgot] = useState(false);
  const me = session?.user.id;
  const person = me;

  const load = useCallback(async () => {
    if (!person) return;
    const since = new Date(Date.now() - 31 * 864e5).toISOString().slice(0, 10);
    const [m, e, s] = await Promise.all([
      supabase.from("medications").select("*").eq("user_id", person).order("name"),
      supabase.from("dose_events").select("*").eq("user_id", person).gte("day", since),
      supabase.from("settings").select("grace").eq("user_id", person),
    ]);
    if (m.error || e.error) return setMsg("Could not load. Check your connection.");
    setMeds(m.data); setEvents(e.data);
    setGrace(s.data?.[0]?.grace ?? 30);
  }, [person]);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      // A recovery link that landed here, or an unfinished reset: go and finish it.
      if (s && inRecovery(s.user.id)) return window.location.replace(`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/reset-password`);
      if (event === "INITIAL_SESSION" && !s && linkError) setMsg("That email link is invalid or has expired. Request a new one.");
      setSession(s);
      // Nothing from one account may stay on screen for the next one.
      if (!s) { setMeds([]); setEvents([]); setProfile(undefined); setUnread(0); setEdit(null); setTab("Medicines"); if (event === "SIGNED_OUT") setMsg(""); }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (me) supabase.from("profiles").select("id").eq("id", me).then(({ data, error }) => { if (!error && !data.length) saveProfile(me, defaultUsername(me), null); });
  }, [me]);

  useEffect(() => {
    if (me) getProfiles([me]).then(([p]) => setProfile(p)).catch(() => {});
  }, [me, version]);

  useEffect(() => me ? watchNotifications(me, async () => {
    const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    setUnread(count ?? 0);
  }) : undefined, [me]);

  useEffect(() => { const first = setTimeout(load, 0); const t = setInterval(load, 30000); return () => { clearTimeout(first); clearInterval(t); }; }, [load]);

  const done = (error: { message: string } | null, text: string) => { setMsg(error ? error.message : text); load(); };
  const open = (m: Med | "new") => { setEdit(m); setTimes(m === "new" ? ["08:00"] : m.times); };

  async function auth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const signup = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "signup";
    const f = new FormData(e.currentTarget);
    const credentials = { email: String(f.get("email")), password: String(f.get("password")) };
    // The confirmation link must return to this app, including the GitHub Pages sub-path.
    const { error } = signup
      ? await supabase.auth.signUp({ ...credentials, options: { emailRedirectTo: window.location.origin + window.location.pathname } })
      : await supabase.auth.signInWithPassword(credentials);
    setMsg(error ? error.message : signup ? "Check your email to confirm your account." : "");
  }

  async function saveMed(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const stock = Number(f.get("stock"));
    const row = { name: String(f.get("name")), type: String(f.get("type")), per_dose: Number(f.get("per")), pills_per_box: Number(f.get("box")), times: [...new Set(times)].sort() };
    const { error } = edit && edit !== "new"
      ? await supabase.from("medications").update({ ...row, stock }).eq("id", edit.id)
      : await supabase.from("medications").insert({ ...row, stock, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    if (!error) setEdit(null);
    done(error, "Saved");
  }

  async function signOut() {
    await supabase.auth.signOut();
  }

  if (!configured) return <p>Add your Supabase keys to .env.local (see README.md).</p>;
  if (!session) return forgot ? (
    <div className="mt-8 grid gap-4">
      <h1 className="text-3xl font-bold">Reminder</h1>
      <ForgotPassword onBack={() => { setForgot(false); setMsg(""); }} />
    </div>
  ) : (
    <form onSubmit={auth} className="mt-8 grid gap-4">
      <h1 className="text-3xl font-bold">Reminder</h1>
      <label>Email<input name="email" type="email" required /></label>
      <label>Password<input name="password" type="password" required minLength={8} /></label>
      <button className="primary" value="signin">Sign in</button>
      <button value="signup">Create account</button>
      <button type="button" onClick={() => setForgot(true)} className="justify-self-center border-0! bg-transparent! text-blue-700 underline">Forgot password?</button>
      <p role="status">{msg}</p>
    </form>
  );

  const today = doses(meds, events, 0, grace);
  const past = Array.from({ length: 30 }, (_, i) => doses(meds, events, i, grace).reverse()).flat().filter((d) => ["Taken", "Skipped", "Unconfirmed"].includes(d.status));
  const card = "card mb-3";

  const myName = profile?.username ?? session.user.email!;
  const avatar = <Avatar name={myName} url={profile?.avatarUrl} />;

  return (
    <>
      <header className="mb-4 flex items-center gap-3">
        <b className="mr-auto text-xl md:invisible">Reminder</b>
        <button aria-label={`Notifications, ${unread} unread`} onClick={() => { setEdit(null); setTab("Notifications"); }} className="relative grid size-14 place-items-center rounded-full! p-0!">
          <svg viewBox="0 0 24 24" className="size-6 fill-none stroke-slate-700 stroke-2"><path d="M6 17V10a6 6 0 0112 0v7l2 2H4zM10 22h4" /></svg>
          {unread > 0 && <span className="absolute -right-1 -top-1 min-w-6 rounded-full bg-red-600 px-1 text-sm text-white">{unread}</span>}
        </button>
        <button aria-label="My Profile" onClick={() => { setEdit(null); setTab("Profile"); }} className="rounded-full! border-0! bg-transparent! p-0! md:hidden">{avatar}</button>
      </header>
      <p role="status" className="font-bold text-teal-800">{msg}</p>

      {edit ? (
        <form onSubmit={saveMed} className="grid gap-3">
          <label>Medication name<input name="name" required defaultValue={edit === "new" ? "" : edit.name} /></label>
          <label>Type<select name="type" defaultValue={edit === "new" ? "Pills" : edit.type}>{[...new Set(["Pills", "Tablets", "Capsules", "Syrup", edit === "new" ? "Pills" : edit.type])].map((t) => <option key={t}>{t}</option>)}</select></label>
          <p>Medication times</p>
          {times.map((t, i) => (
            <div key={i} className="flex gap-2">
              <input type="time" required value={t} onChange={(e) => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))} />
              {times.length > 1 && <button type="button" onClick={() => setTimes(times.filter((_, j) => j !== i))}>Remove</button>}
            </div>
          ))}
          <button type="button" onClick={() => setTimes([...times, ""])}>Add another time</button>
          <label>Pills per dose<input name="per" type="number" min="1" step="any" required defaultValue={edit === "new" ? 1 : edit.per_dose} /></label>
          <label>Pills per box<input name="box" type="number" min="1" required defaultValue={edit === "new" ? 30 : edit.pills_per_box} /></label>
          <label>Pills you have now<input name="stock" type="number" min="0" step="any" required defaultValue={edit === "new" ? "" : edit.stock} /></label>
          <button className="primary">Save</button>
          <button type="button" onClick={() => setEdit(null)}>Cancel</button>
          {edit !== "new" && <button type="button" onClick={async () => {
            if (!confirm("Delete this medication?")) return;
            const { error } = await supabase.from("medications").update({ deleted_at: new Date().toISOString() }).eq("id", edit.id);
            setEdit(null); done(error, "Deleted");
          }}>Delete medication</button>}
        </form>
      ) : tab === "Medicines" ? (
        <>
          <h1 className="mb-3 text-3xl font-bold">Medicines</h1>
          {<><button className="primary mb-3 w-full" onClick={() => open("new")}>Add Medication</button></>}
          {meds.filter((m) => !m.deleted_at).map((m) => (
            <section key={m.id} className={card}>
              <h2 className="text-2xl font-bold">{m.name}</h2>
              <p>Times: {m.times.join(", ")}</p>
              <p>Pills per dose: {m.per_dose}</p>
              <p><b>{m.stock} pills left</b>, about {daysLeft(m)} days</p>
              {daysLeft(m) <= 5 && <p className="rounded-xl bg-amber-100 p-3 font-bold">Your medication is almost finished. You should buy a new box.</p>}
              {today.filter((d) => d.med.id === m.id).map((d) => {
                const args = { p_med: m.id, p_day: d.day, p_time: d.time };
                const logged = d.status === "Taken" || d.status === "Skipped";
                const log = async (s: string) => done((await supabase.rpc("log_dose", { ...args, p_status: s })).error, `${m.name}: ${s}`);
                return (
                  <div key={d.time} className="mt-3 border-t pt-3">
                    <p className="font-bold">{d.time}: {d.status}</p>
                    {(logged
                      ? <button onClick={async () => done((await supabase.rpc("undo_dose", args)).error, "Undone")}>Undo</button>
                      : <div className="grid grid-cols-2 gap-2"><button className="primary" onClick={() => log("taken")}>Taken ✓</button><button onClick={() => log("skipped")}>Skip</button></div>)}
                  </div>
                );
              })}
              {<div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={async () => done((await supabase.rpc("add_box", { p_med: m.id })).error, "New box added")}>+ Add New Box</button>
                <button onClick={() => open(m)}>Edit</button>
              </div>}
            </section>
          ))}
        </>
      ) : tab === "Profile" ? (
        <ProfileScreen key={me} id={me!} email={session.user.email!} grace={grace} onLogOut={signOut} onChange={() => { setVersion((v) => v + 1); load(); }} />
      ) : tab === "History" ? (
        <>
          <h1 className="mb-3 text-3xl font-bold">History</h1>
          {past.map((d) => <p key={d.med.id + d.day + d.time} className={card}><b>{d.med.name}</b><br />{d.day} at {d.time}<br /><b>{d.status}</b></p>)}
        </>
      ) : tab === "Notifications" ? <Notifications me={me!} /> : <FamilyScreen me={me!} />}

      {!edit && <nav className="fixed inset-x-0 bottom-0 grid grid-cols-3 gap-2 border-t border-slate-200 bg-white p-2 md:right-auto md:top-0 md:flex md:w-56 md:flex-col md:border-r md:p-4">
        <b className="mb-4 hidden px-2 text-xl md:block">Reminder</b>
        {["Medicines", "Family", "History"].map((t) => <button key={t} className={tab === t ? "primary px-1!" : "px-1!"} onClick={() => setTab(t)}>{t}</button>)}
        <div className="mt-auto hidden border-t border-slate-200 pt-4 md:block">
          <button onClick={() => setTab("Profile")} className={`flex w-full items-center gap-3 px-2! text-left ${tab === "Profile" ? "border-blue-700! bg-blue-50!" : "border-0!"}`}>{avatar}<span>My Profile</span></button>
        </div>
      </nav>}
    </>
  );
}
