"use client";
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { defaultUsername, getProfiles, Profile, removeAvatar, saveProfile, uploadAvatar } from "@/lib/profiles";
import { supabase } from "@/lib/supabase";
import { homeUrl } from "@/lib/site";
import { Avatar } from "./Avatar";

async function squareJpeg(file: File) {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 320;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 320, 320);
  ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 320, 320);
  return new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail()), "image/jpeg", 0.85));
}

type Props = { id: string; email: string; grace: number; onChange: () => void; onLogOut: () => void };

export function ProfileScreen({ id, email, grace, onChange, onLogOut }: Props) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [display, setDisplay] = useState("");
  const [msg, setMsg] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    getProfiles([id]).then(([p]) => {
      if (!active) return;
      const loaded = p ?? { id, username: defaultUsername(id), avatar_path: null };
      setProfile(loaded);
      setName(loaded.username);
      setDisplay(loaded.display_name ?? "");
    }).catch((e) => active && setMsg(e.message));
    return () => { active = false; };
  }, [id, email]);

  if (!profile) return <p role="status">{msg || "Loading…"}</p>;

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !profile) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return setMsg("Choose a JPG, PNG or WebP picture.");
    try {
      const picture = await squareJpeg(file);
      const { path, error } = await uploadAvatar(id, picture);
      const failed = error ?? (await saveProfile(id, profile.username, path));
      if (failed) return setMsg(failed.message);
      setProfile({ ...profile, avatar_path: path, avatarUrl: URL.createObjectURL(picture) });
      setMsg("Picture saved");
      onChange();
    } catch { setMsg("That picture could not be read."); }
  }

  async function remove() {
    if (!profile?.avatar_path) return;
    const failed = (await removeAvatar(profile.avatar_path)) ?? (await saveProfile(id, profile.username, null));
    if (failed) return setMsg(failed.message);
    setProfile({ ...profile, avatar_path: null, avatarUrl: undefined });
    setMsg("Picture removed");
    onChange();
  }

  async function savePersonal(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next = String(new FormData(e.currentTarget).get("email")).trim().toLowerCase();
    const shown = display.trim() || null;
    const changed = shown !== (profile!.display_name ?? null);
    const failed = await saveProfile(id, name.trim(), profile!.avatar_path, changed ? shown : undefined);
    if (failed) return setMsg(failed.message.includes("profiles_username") ? "That username is taken." : failed.message);
    setProfile({ ...profile!, username: name.trim(), display_name: shown });
    onChange();
    if (next === email.toLowerCase()) return setMsg("Profile saved");
    const { error } = await supabase.auth.updateUser({ email: next }, { emailRedirectTo: homeUrl() });
    setMsg(error ? error.message : "Check your email to confirm the new address.");
  }

  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (f.get("next") !== f.get("repeat")) return setMsg("The new passwords do not match.");
    const check = await supabase.auth.signInWithPassword({ email, password: String(f.get("current")) });
    if (check.error) return setMsg("The current password is not correct.");
    const { error } = await supabase.auth.updateUser({ password: String(f.get("next")) });
    if (!error) form.reset();
    setMsg(error ? error.message : "Password updated");
  }

  const password = (label: string, field: string, auto: string) => (
    <label>{label}<input name={field} type="password" required minLength={field === "current" ? undefined : 8} autoComplete={auto} /></label>
  );

  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <h1 className="text-3xl font-bold tracking-tight">My Profile</h1>
      {msg && <p role="status" className="rounded-xl bg-blue-50 px-4 py-3 font-semibold text-blue-800">{msg}</p>}

      <header className="card flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
        <div className="relative">
          <Avatar name={profile.username} url={profile.avatarUrl} large />
          <button type="button" aria-label="Change profile picture" onClick={() => input.current?.click()} className="absolute bottom-0 right-0 grid size-12 min-h-0! place-items-center rounded-full! p-0! shadow-md">
            <svg viewBox="0 0 24 24" className="size-5 fill-none stroke-blue-700 stroke-2"><path d="M17 3a2.83 2.83 0 114 4L7.5 20.5 2 22l1.5-5.5z" /></svg>
          </button>
        </div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} hidden />
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-2xl font-bold">{profile.username}</h2>
          <p className="break-all text-slate-600">{email}</p>
          {profile.avatar_path && <button type="button" onClick={remove} className="min-h-11! border-0! px-0! text-red-700">Remove picture</button>}
        </div>
        <button type="button" onClick={() => nameInput.current?.focus()}>Edit Profile</button>
      </header>

      <form onSubmit={savePersonal} className="card grid gap-4">
        <h2 className="text-xl font-bold">Personal Information</h2>
        <label>Username<input ref={nameInput} required minLength={3} maxLength={30} pattern="[A-Za-z0-9_.]+" title="Letters, numbers, dots and underscores" autoCapitalize="none" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Display name (optional)<input maxLength={50} autoComplete="name" value={display} onChange={(e) => setDisplay(e.target.value)} /></label>
        <label>Email address<input key={email} name="email" type="email" required defaultValue={email} /></label>
        <p className="text-base text-slate-600">If you change your email, family members who share with you must add the new address.</p>
        <button className="primary sm:justify-self-end">Save changes</button>
      </form>

      <form onSubmit={changePassword} className="card grid gap-4">
        <h2 className="text-xl font-bold">Password &amp; Security</h2>
        {password("Current password", "current", "current-password")}
        {password("New password (8 characters or more)", "next", "new-password")}
        {password("Repeat new password", "repeat", "new-password")}
        <button className="sm:justify-self-end">Update password</button>
      </form>

      <section className="card grid gap-4">
        <h2 className="text-xl font-bold">Notification Preferences</h2>
        <label>Second reminder and family alert after
          <select value={grace} onChange={async (e) => {
            const { error } = await supabase.from("settings").upsert({ grace: Number(e.target.value) });
            setMsg(error ? error.message : "Saved");
            onChange();
          }}>
            {[15, 30, 60, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}
          </select>
        </label>
      </section>

      <button type="button" onClick={onLogOut} className="border-red-200! text-red-700">Log Out</button>
    </div>
  );
}
