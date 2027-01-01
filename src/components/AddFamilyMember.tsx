"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import type { Family } from "@/lib/family";
import { Profile, withAvatar } from "@/lib/profiles";
import { supabase } from "@/lib/supabase";
import { PersonRow } from "./PersonRow";

type Props = { me: string; family: Family; onSent: () => Promise<void>; onClose: () => void };

export function AddFamilyMember({ me, family, onSent, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [found, setFound] = useState<Profile | null>(null);
  const [busy, setBusy] = useState<"search" | "send" | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // showModal keeps keyboard focus inside the dialog and closes it on Escape.
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  async function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const username = String(new FormData(e.currentTarget).get("q")).trim().replace(/^@+/, "");
    if (!username) return;
    setBusy("search"); setFound(null); setMsg(null);
    const { data, error } = await supabase.rpc("search_user", { p_username: username });
    if (error) setMsg({ text: "Search failed. Check your connection and try again.", error: true });
    else if (data.length) setFound(await withAvatar(data[0]));
    else {
      // The search never returns the signed-in user, so check whether they typed their own name.
      const own = await supabase.from("profiles").select("username").eq("id", me).maybeSingle();
      const self = own.data?.username.toLowerCase() === username.toLowerCase();
      setMsg({ text: self ? "That is your own username. You cannot add yourself." : `No account has the username @${username}.`, error: true });
    }
    setBusy(null);
  }

  async function send(person: Profile) {
    setBusy("send"); setMsg(null);
    const { error } = await supabase.rpc("send_request", { p_to: person.id });
    await onSent();
    setMsg(error ? { text: error.message, error: true } : { text: `Request sent to @${person.username}.` });
    setBusy(null);
  }

  const state = !found ? null
    : family.members.includes(found.id) ? "Already connected"
    : family.sent.some((r) => r.recipient_id === found.id) ? "Request pending"
    : family.incoming.some((r) => r.sender_id === found.id) ? "They sent you a request. Close this window to answer it."
    : "";

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="add-family-title" className="m-auto max-h-[90vh] w-[min(32rem,calc(100%-2rem))] rounded-2xl bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
      <div className="grid gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 id="add-family-title" className="text-xl font-bold">Add Family Member</h2>
          <button type="button" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <form onSubmit={search} className="grid gap-3">
          <label>Search by username<input name="q" required autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="@username" /></label>
          <p className="text-base text-slate-600">Type their exact username. Capital letters do not matter.</p>
          <button className="primary" disabled={busy !== null}>{busy === "search" ? "Searching…" : "Search"}</button>
        </form>
        {msg && <p role={msg.error ? "alert" : "status"} className={`rounded-xl px-4 py-3 font-semibold ${msg.error ? "bg-red-50 text-red-800" : "bg-blue-50 text-blue-800"}`}>{msg.text}</p>}
        {found && (
          <section className="card grid gap-3">
            <PersonRow person={found} />
            {state
              ? <p className="font-semibold text-slate-600">{state}</p>
              : <button type="button" className="primary" disabled={busy !== null} onClick={() => send(found)}>{busy === "send" ? "Sending…" : "Send Request"}</button>}
          </section>
        )}
      </div>
    </dialog>
  );
}
