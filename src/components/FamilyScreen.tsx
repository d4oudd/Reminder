"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { adherence, DoseEvent, doses, Med } from "@/lib/domain";
import { Connection, Permission, PERMISSIONS, togglePermission, watchNotifications } from "@/lib/family";
import { getProfiles, Profile, saveNickname, withAvatar } from "@/lib/profiles";
import { supabase } from "@/lib/supabase";
import { Avatar } from "./Avatar";
import { PermissionList } from "./PermissionList";

type Shared = { meds: Med[]; events: DoseEvent[] };

export function FamilyScreen({ me }: { me: string }) {
  const [links, setLinks] = useState<Connection[]>([]);
  const [sent, setSent] = useState<string[]>([]);
  const [people, setPeople] = useState<Profile[]>([]);
  const [found, setFound] = useState<Profile | null>(null);
  const [preview, setPreview] = useState(false);
  const [open, setOpen] = useState<{ id: string; data: Shared } | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const [c, r] = await Promise.all([
      supabase.from("family_connections").select("*"),
      supabase.from("family_requests").select("recipient_id").eq("sender_id", me).eq("status", "pending"),
    ]);
    if (c.error || r.error) return setMsg("Could not load your family.");
    const waiting = r.data.map((x) => x.recipient_id as string);
    setPeople(await getProfiles([...new Set([...(c.data as Connection[]).map((x) => (x.owner_id === me ? x.viewer_id : x.owner_id)), ...waiting])]));
    setLinks(c.data); setSent(waiting);
  }, [me]);
  useEffect(() => watchNotifications(me, load), [me, load]);

  async function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFound(null); setPreview(false);
    const { data, error } = await supabase.rpc("search_user", { p_username: String(new FormData(e.currentTarget).get("q")) });
    if (error) return setMsg("Search failed. Try again.");
    if (!data.length) return setMsg("No user found");
    setFound(await withAvatar(data[0])); setMsg("");
  }
  async function run(name: string, args: object, done: string) {
    const { error } = await supabase.rpc(name, args);
    setMsg(error ? error.message : done); setOpen(null); load();
  }
  async function view(id: string) {
    const { data, error } = await supabase.rpc("shared_data", { p_owner: id });
    if (error) { setOpen(null); return setMsg(error.message); }
    setOpen({ id, data });
  }

  const who = (id: string) => people.find((p) => p.id === id);
  const person = (p: Profile | undefined) => (
    <div className="flex items-center gap-3">
      <Avatar name={p?.username ?? "?"} url={p?.avatarUrl} />
      <div><p className="text-xl font-bold">{p?.nickname ?? p?.username ?? "…"}</p><p className="text-slate-600">@{p?.username}</p></div>
    </div>
  );
  const ids = [...new Set(links.map((c) => (c.owner_id === me ? c.viewer_id : c.owner_id)))];

  const details = (link: Connection, data: Shared) => {
    const meds = data.meds.map((m, i) => ({ ...m, name: m.name ?? `Medicine ${i + 1}` }));
    const days = link.view_history ? 30 : 2;
    const list = link.view_status || link.view_history ? Array.from({ length: days }, (_, i) => doses(meds, data.events, i, 30)).flat() : [];
    return (
      <div className="grid gap-2 border-t border-slate-200 pt-3">
        {link.view_status && <p className="font-bold">{adherence(meds.length, list.slice(0, 2 * meds.reduce((a, m) => a + m.times.length, 0)))}</p>}
        {meds.map((m) => <p key={m.id}><b>{m.name}</b>{link.view_schedule && `, ${m.times.join(", ")}`}{link.view_stock && `, ${m.stock} left`}</p>)}
        {list.filter((d) => d.status !== "Upcoming").map((d) => <p key={d.med.id + d.day + d.time} className="text-base">{d.day} {d.time} {d.med.name}: <b>{d.status}</b></p>)}
        {!meds.length && <p>No medication to show.</p>}
      </div>
    );
  };

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <h1 className="text-3xl font-bold">Family</h1>
      <form onSubmit={search} className="card grid gap-3">
        <h2 className="text-xl font-bold">Add Family Member</h2>
        <label>Search by username<input name="q" required placeholder="@mohamed" autoCapitalize="none" /></label>
        <button className="primary">Search</button>
      </form>
      <p role="status" className="font-semibold text-blue-800">{msg}</p>
      {found && (
        <section className="card grid gap-3">
          {person(found)}
          {preview && <div className="grid justify-items-center gap-2"><Avatar name={found.username} url={found.avatarUrl} large /><p>Only the username and picture are public.</p></div>}
          <button onClick={() => setPreview(!preview)}>{preview ? "Close preview" : "View profile"}</button>
          <button className="primary" disabled={sent.includes(found.id)} onClick={() => run("send_request", { p_to: found.id }, "Request sent")}>{sent.includes(found.id) ? "Request pending" : "Send Request"}</button>
        </section>
      )}
      {sent.map((id) => <section key={id} className="card flex flex-wrap items-center justify-between gap-3">{person(who(id))}<span className="rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-900">Waiting for approval</span></section>)}
      {!ids.length && !sent.length && <p className="card text-slate-600">No family members yet. Search for a username to send a request.</p>}
      {ids.map((id) => {
        const theirs = links.find((c) => c.owner_id === id);
        const mine = links.find((c) => c.viewer_id === id);
        const shared = new Set<Permission>(PERMISSIONS.map(([k]) => k).filter((k) => mine?.[`view_${k}`]));
        return (
          <section key={id} className="card grid gap-3">
            {person(who(id))}
            <form className="flex gap-2" onSubmit={async (e) => {
              e.preventDefault();
              const error = await saveNickname(id, String(new FormData(e.currentTarget).get("nick")).trim());
              setMsg(error ? error.message : "Nickname saved"); load();
            }}>
              <input key={who(id)?.nickname} name="nick" maxLength={30} defaultValue={who(id)?.nickname} aria-label="My nickname for this person" placeholder="My nickname (private)" />
              <button>Save</button>
            </form>
            {theirs && <button className="primary" onClick={() => (open?.id === id ? setOpen(null) : view(id))}>{open?.id === id ? "Close" : "View what they share"}</button>}
            {theirs && open?.id === id && details(theirs, open.data)}
            {mine && <PermissionList value={shared} onToggle={async (k) => {
              const next = togglePermission(shared, k);
              const { error } = await supabase.from("family_connections").update(Object.fromEntries(PERMISSIONS.map(([p]) => [`view_${p}`, next.has(p)]))).eq("owner_id", me).eq("viewer_id", id);
              setMsg(error ? error.message : "Permissions updated"); load();
            }} />}
            <button className="text-red-700" onClick={() => confirm("Remove this connection and all access?") && run("end_connection", { p_other: id }, "Connection removed")}>Remove connection</button>
          </section>
        );
      })}
    </div>
  );
}
