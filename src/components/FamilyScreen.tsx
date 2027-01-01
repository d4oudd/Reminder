"use client";
import { useCallback, useEffect, useState } from "react";
import { adherence, DoseEvent, doses, Med } from "@/lib/domain";
import { Connection, Family, loadFamily, Permission, PERMISSIONS, togglePermission, watchNotifications } from "@/lib/family";
import { saveNickname } from "@/lib/profiles";
import { supabase } from "@/lib/supabase";
import { AddFamilyMember } from "./AddFamilyMember";
import { PermissionList } from "./PermissionList";
import { PersonRow } from "./PersonRow";

type Shared = { meds: Med[]; events: DoseEvent[] };

export function FamilyScreen({ me }: { me: string }) {
  const [family, setFamily] = useState<Family | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<{ id: string; data: Shared } | null>(null);
  const [chosen, setChosen] = useState<Record<string, Set<Permission>>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [failed, setFailed] = useState("");

  const load = useCallback(async () => {
    try {
      setFamily(await loadFamily(me)); setFailed("");
    } catch (e) {
      setFailed((e as Error).message);
    }
  }, [me]);
  // Loads now, on every new notification, and every 30 seconds.
  useEffect(() => watchNotifications(me, load), [me, load]);

  async function run(name: string, args: object, done: string) {
    setBusy(true);
    const { error } = await supabase.rpc(name, args);
    setMsg(error ? error.message : done); setOpen(null);
    await load();
    setBusy(false);
  }
  const respond = (id: string, accept: boolean) => {
    const set = chosen[id] ?? new Set<Permission>();
    return run("respond_request", { p_id: id, p_accept: accept, ...Object.fromEntries(PERMISSIONS.map(([k]) => [`p_${k}`, set.has(k)])) }, accept ? "Request accepted" : "Request rejected");
  };
  async function view(id: string) {
    const { data, error } = await supabase.rpc("shared_data", { p_owner: id });
    if (error) { setOpen(null); return setMsg(error.message); }
    setOpen({ id, data });
  }

  const who = (id: string) => family?.people.find((p) => p.id === id);
  const addButton = <button type="button" className="primary" onClick={() => { setMsg(""); setAdding(true); }}>+ Add Family Member</button>;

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Family</h1>
        {family && family.members.length > 0 && addButton}
      </div>
      {msg && <p role="status" className="rounded-xl bg-blue-50 px-4 py-3 font-semibold text-blue-800">{msg}</p>}
      {failed && <div role="alert" className="card grid gap-3"><p className="font-semibold text-red-800">{failed}</p><button type="button" onClick={load}>Try again</button></div>}
      {!family && !failed && <p role="status">Loading…</p>}

      {family && <>
        {family.incoming.length > 0 && <>
          <h2 className="text-xl font-bold">Incoming Requests ({family.incoming.length})</h2>
          {family.incoming.map((r) => (
            <section key={r.id} className="card grid gap-3 border-blue-300!">
              <PersonRow person={who(r.sender_id)} />
              <p className="text-base text-slate-600">Accepting connects your accounts. Your medication information stays private unless you tick it below.</p>
              <details>
                <summary className="min-h-11 cursor-pointer font-semibold">Choose what to share (optional)</summary>
                <PermissionList value={chosen[r.id] ?? new Set()} onToggle={(k) => setChosen((c) => ({ ...c, [r.id]: togglePermission(c[r.id] ?? new Set(), k) }))} />
              </details>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" className="primary" disabled={busy} onClick={() => respond(r.id, true)}>Accept</button>
                <button type="button" disabled={busy} onClick={() => respond(r.id, false)}>Reject</button>
              </div>
            </section>
          ))}
        </>}

        <h2 className="text-xl font-bold">Family Members</h2>
        {!family.members.length && (
          <section className="card grid justify-items-center gap-3 py-8! text-center">
            <h3 className="text-xl font-bold">No family members yet</h3>
            <p className="text-slate-600">Connect with your family members to support each other with medication tracking.</p>
            {addButton}
          </section>
        )}
        {family.members.map((id) => {
          const theirs = family.links.find((c) => c.owner_id === id);
          const mine = family.links.find((c) => c.viewer_id === id);
          const theyShare = theirs && PERMISSIONS.some(([k]) => theirs[`view_${k}`]);
          const shared = new Set<Permission>(PERMISSIONS.map(([k]) => k).filter((k) => mine?.[`view_${k}`]));
          return (
            <section key={id} className="card grid gap-3">
              <PersonRow person={who(id)}><span className="rounded-full bg-green-100 px-3 py-1 text-base font-semibold text-green-900">Connected</span></PersonRow>
              <form className="flex gap-2" onSubmit={async (e) => {
                e.preventDefault();
                const error = await saveNickname(id, String(new FormData(e.currentTarget).get("nick")).trim());
                setMsg(error ? error.message : "Nickname saved"); load();
              }}>
                <input key={who(id)?.nickname} name="nick" maxLength={30} defaultValue={who(id)?.nickname} aria-label="My nickname for this person" placeholder="My nickname (private)" />
                <button>Save</button>
              </form>
              {theyShare
                ? <button type="button" className="primary" onClick={() => (open?.id === id ? setOpen(null) : view(id))}>{open?.id === id ? "Close" : "View what they share"}</button>
                : <p className="text-base text-slate-600">They are not sharing medication information with you.</p>}
              {theyShare && open?.id === id && details(theirs, open.data)}
              {mine && <PermissionList value={shared} onToggle={async (k) => {
                const next = togglePermission(shared, k);
                const { error } = await supabase.from("family_connections").update(Object.fromEntries(PERMISSIONS.map(([p]) => [`view_${p}`, next.has(p)]))).eq("owner_id", me).eq("viewer_id", id);
                setMsg(error ? error.message : "Permissions updated"); load();
              }} />}
              <button type="button" className="text-red-700" disabled={busy} onClick={() => confirm("Remove this connection and all access?") && run("end_connection", { p_other: id }, "Connection removed")}>Remove connection</button>
            </section>
          );
        })}

        {family.sent.length > 0 && <>
          <h2 className="text-xl font-bold">Sent Requests</h2>
          {family.sent.map((r) => (
            <section key={r.id} className="card">
              <PersonRow person={who(r.recipient_id)}><span className="rounded-full bg-amber-100 px-3 py-1 text-base font-semibold text-amber-900">Pending</span></PersonRow>
            </section>
          ))}
        </>}
      </>}

      {adding && family && <AddFamilyMember me={me} family={family} onSent={load} onClose={() => setAdding(false)} />}
    </div>
  );
}
