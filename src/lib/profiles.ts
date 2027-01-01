// Data access for profiles and private nicknames. No UI code, so other clients can reuse the same rules.
import { supabase } from "./supabase";

export type Profile = { id: string; username: string; display_name?: string | null; avatar_path: string | null; avatarUrl?: string; nickname?: string };

/** What to call someone: my private nickname, else their display name, else their username. */
export const nameOf = (p: Profile) => p.nickname ?? p.display_name ?? p.username;

export async function getProfiles(ids: string[]): Promise<Profile[]> {
  if (!ids.length) return [];
  const [p, n] = await Promise.all([
    supabase.from("profiles").select("*").in("id", ids),
    supabase.from("nicknames").select("person_id, nickname"),
  ]);
  if (p.error || n.error) throw new Error("Could not load profiles.");
  return Promise.all((p.data as Profile[]).map((x) => withAvatar({ ...x, nickname: n.data.find((y) => y.person_id === x.id)?.nickname })));
}

export const withAvatar = async (x: Profile): Promise<Profile> => ({
  ...x,
  avatarUrl: x.avatar_path ? (await supabase.storage.from("avatars").createSignedUrl(x.avatar_path, 3600)).data?.signedUrl : undefined,
});

/** A neutral starting name that reveals nothing about the email address. */
export const defaultUsername = (id: string) => `user_${id.replaceAll("-", "").slice(0, 12)}`;

/** The display name is only written when it is passed in. */
export const saveProfile = async (id: string, username: string, avatar_path: string | null, display_name?: string | null) =>
  (await supabase.from("profiles").upsert({ id, username, avatar_path, ...(display_name !== undefined && { display_name }) })).error;

export const uploadAvatar = async (id: string, picture: Blob) => {
  const path = `${id}/avatar.jpg`;
  const { error } = await supabase.storage.from("avatars").upload(path, picture, { upsert: true, contentType: "image/jpeg" });
  return { path, error };
};

export const removeAvatar = async (path: string) => (await supabase.storage.from("avatars").remove([path])).error;

export const saveNickname = async (personId: string, nickname: string) =>
  nickname
    ? (await supabase.from("nicknames").upsert({ person_id: personId, nickname })).error
    : (await supabase.from("nicknames").delete().eq("person_id", personId)).error;
