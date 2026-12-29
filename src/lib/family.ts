// Family and notification service. Permissions are enforced in the database, not here.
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

export function watchNotifications(userId: string, changed: () => void) {
  const first = setTimeout(changed, 0);
  const timer = setInterval(changed, 30000);
  // Each listener needs its own channel: the bell and the open page both subscribe.
  const channel = supabase.channel(`notices-${userId}-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, changed).subscribe((status) => { if (status === "SUBSCRIBED") changed(); });
  return () => { clearTimeout(first); clearInterval(timer); supabase.removeChannel(channel); };
}
