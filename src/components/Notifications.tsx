"use client";
import { DoseEvent, doses, Med } from "@/lib/domain";
import { useCallback, useEffect, useState } from "react";
import { Notice, Permission, togglePermission, watchNotifications } from "@/lib/family";
import { getProfiles, Profile } from "@/lib/profiles";
import { supabase } from "@/lib/supabase";
import { Avatar } from "./Avatar";
import { PermissionList } from "./PermissionList";

export function Notifications({ me }: { me: string }) {
  const [items, setItems] = useState<Notice[]>([]);
  const [pending, setPending] = useState<string[]>([]);
  const [people, setPeople] = useState<Profile[]>([]);
  const [chosen, setChosen] = useState<Record<string, Set<Permission>>>({});
  const [msg, setMsg] = useState("");
  const [due, setDue] = useState<ReturnType<typeof doses>>([]);

  const load = useCallback(async () => {
    const [n, r] = await Promise.all([
      supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(50),
      supabase.from("family_requests").select("id").eq("recipient_id", me).eq("status", "pending"),
    ]);
    const [m, e, s] = await Promise.all([
      supabase.from("medications").select("*").eq("user_id", me).is("deleted_at", null),
      supabase.from("dose_events").select("*").eq("user_id", me).gte("day", new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10)),
      supabase.from("settings").select("grace").eq("user_id", me),
    ]);
    if (!m.error && !e.error) setDue(doses(m.data as Med[], e.data as DoseEvent[], 0, s.data?.[0]?.grace ?? 30).filter((d) => d.status === "Due now" || d.status === "Unconfirmed"));
    if (n.error || r.error) return setMsg("Could not load notifications.");
    setPeople(await getProfiles([...new Set((n.data as Notice[]).flatMap((x) => (x.actor_id ? [x.actor_id] : [])))]));
    setItems(n.data); setPending(r.data.map((x) => x.id));
  }, [me]);
  useEffect(() => watchNotifications(me, load), [me, load]);

  async function respond(id: string, accept: boolean) {
    const set = chosen[id] ?? new Set<Permission>();
    if (accept && !set.size) return setMsg("Choose at least one thing to share, or decline.");
    const { error } = await supabase.rpc("respond_request", { p_id: id, p_accept: accept, p_names: set.has("names"), p_schedule: set.has("schedule"), p_status: set.has("status"), p_history: set.has("history"), p_stock: set.has("stock") });
    setMsg(error ? error.message : accept ? "Request accepted" : "Request declined");
    load();
  }

  const isRequest = (n: Notice) => n.type === "request" && pending.includes(n.request_id!);
  const card = (n: Notice) => {
    const who = people.find((p) => p.id === n.actor_id);
    return (
      <article key={n.id} className={`card grid gap-3 ${n.read_at ? "" : "border-blue-300! bg-blue-50!"}`}>
        <div className="flex gap-3">
          <Avatar name={who?.username ?? "R"} url={who?.avatarUrl} />
          <div><p>{who && <b>{who.nickname ?? `@${who.username}`} </b>}{n.body}</p><p className="text-base text-slate-500">{new Date(n.created_at).toLocaleString()}</p></div>
        </div>
        {isRequest(n) && (
          <>
            <p className="text-base text-slate-600">Purpose: family medication monitoring. Nothing is shared unless you accept. You can change or remove access at any time.</p>
            <PermissionList value={chosen[n.request_id!] ?? new Set()} onToggle={(k) => setChosen((c) => ({ ...c, [n.request_id!]: togglePermission(c[n.request_id!] ?? new Set(), k) }))} />
            <div className="grid grid-cols-2 gap-3">
              <button className="primary" onClick={() => respond(n.request_id!, true)}>Accept</button>
              <button onClick={() => respond(n.request_id!, false)}>Decline</button>
            </div>
          </>
        )}
        {!n.read_at && <button onClick={async () => { await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id); load(); }}>Mark as read</button>}
      </article>
    );
  };
  const requests = items.filter(isRequest), others = items.filter((n) => !isRequest(n));

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <h1 className="text-3xl font-bold">Notifications</h1>
      <p role="status" className="font-semibold text-blue-800">{msg}</p>
      {items.some((n) => !n.read_at) && <button className="justify-self-end" onClick={async () => {
        const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", me).is("read_at", null);
        if (error) setMsg("Could not mark them as read.");
        load();
      }}>Mark all as read</button>}
      <h2 className="text-xl font-bold">Pending requests ({requests.length})</h2>
      {requests.length ? requests.map(card) : <p className="card text-slate-600">No requests are waiting.</p>}
      <h2 className="text-xl font-bold">My medication reminders</h2>
      {due.map((d) => (
        <article key={d.med.id + d.time} className="card grid gap-3">
          <p><b>{d.med.name}</b>, {d.time}: {d.status}</p>
          <div className="grid grid-cols-2 gap-3">
            {(["taken", "skipped"] as const).map((s) => (
              <button key={s} className={s === "taken" ? "primary" : ""} onClick={async () => {
                const { error } = await supabase.rpc("log_dose", { p_med: d.med.id, p_day: d.day, p_time: d.time, p_status: s });
                setMsg(error ? error.message : `${d.med.name}: ${s}`); load();
              }}>{s === "taken" ? "Taken ✓" : "Skip"}</button>
            ))}
          </div>
        </article>
      ))}
      {!due.length && <p className="card text-slate-600">No doses need attention right now.</p>}
      <h2 className="text-xl font-bold">Activity and family alerts</h2>
      {others.length ? others.map(card) : <p className="card text-slate-600">You’re all caught up.</p>}
    </div>
  );
}
