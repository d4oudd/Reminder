// Family and notification service. Permissions are enforced in the database, not here.
import { getProfiles } from "./profiles";
import { supabase } from "./supabase";

export const PERMISSIONS = [["names", "Medication names"], ["schedule", "Medication schedules"], ["status", "Dose confirmation status"], ["history", "Medication history"], ["stock", "Remaining stock"]] as const;
export type Permission = (typeof PERMISSIONS)[number][0];
export type Connection = { owner_id: string; viewer_id: string } & Record<`view_${Permission}`, boolean>;
export type Notice = { id: string; actor_id: string | null; type: string; request_id: string | null; body: string; created_at: string; read_at: string | null };

/** Status and history cannot be read without the schedule. */
export function togglePermission(set: Set<Permission>, key: Permission) {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  if (key === "schedule" && !next.has("schedule")) { next.delete("status"); next.delete("history"); }
  if (next.has("status") || next.has("history")) next.add("schedule");
  return next;
}

export type Request = { id: string; sender_id: string; recipient_id: string };

/** Everything the Family screen shows. Row Level Security limits each query to the signed-in user. */
export async function loadFamily(me: string) {
  const [c, r] = await Promise.all([
    supabase.from("family_connections").select("*"),
    supabase.from("family_requests").select("id, sender_id, recipient_id").eq("status", "pending").order("created_at"),
  ]);
  if (c.error || r.error) throw new Error("Could not load your family.");
  const links = c.data as Connection[];
  const requests = r.data as Request[];
  const members = [...new Set(links.map((x) => (x.owner_id === me ? x.viewer_id : x.owner_id)))];
  const incoming = requests.filter((x) => x.recipient_id === me);
  const sent = requests.filter((x) => x.sender_id === me);
  const people = await getProfiles([...new Set([...members, ...incoming.map((x) => x.sender_id), ...sent.map((x) => x.recipient_id)])]);
  return { links, members, incoming, sent, people };
}
export type Family = Awaited<ReturnType<typeof loadFamily>>;

export function watchNotifications(userId: string, changed: () => void) {
  const first = setTimeout(changed, 0);
  const timer = setInterval(changed, 30000);
  // Each listener needs its own channel: the bell and the open page both subscribe.
  const channel = supabase.channel(`notices-${userId}-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, changed).subscribe((status) => { if (status === "SUBSCRIBED") changed(); });
  return () => { clearTimeout(first); clearInterval(timer); supabase.removeChannel(channel); };
}
