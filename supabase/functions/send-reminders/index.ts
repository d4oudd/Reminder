// Creates in-app alerts for approved family members when a dose stays unconfirmed. No browser push.
import { createClient } from "npm:@supabase/supabase-js@2";
const env = (k: string) => Deno.env.get(k)!;

Deno.serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) return new Response("no", { status: 401 });
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  // Pagination is needed beyond the API row limit.
  const { data: meds, error } = await db.from("medications").select("*").is("deleted_at", null);
  if (error) return new Response(error.message, { status: 500 });
  let created = 0;

  for (const m of meds) {
    const wall = (d: Date) => Date.parse(d.toLocaleString("sv-SE", { timeZone: m.timezone }).replace(" ", "T") + "Z");
    const now = wall(new Date());
    const { data: set } = await db.from("settings").select("grace").eq("user_id", m.user_id).maybeSingle();
    const grace = set?.grace ?? 30;
    // Yesterday is included so a late-evening dose is still followed up after midnight.
    for (const back of [0, 1]) {
      const day = new Date(now - back * 864e5).toISOString().slice(0, 10);
      for (const time of m.times) {
        const due = Date.parse(`${day}T${time}Z`), mins = (now - due) / 60000;
        if (mins < grace || mins >= grace + 10 || due < wall(new Date(m.created_at))) continue;
        const { data: event } = await db.from("dose_events").select("status").match({ medication_id: m.id, day, time }).maybeSingle();
        if (event) continue;
        const { data: family } = await db.from("family_connections").select("viewer_id, view_names").eq("owner_id", m.user_id).eq("view_status", true);
        for (const f of family ?? []) {
          const body = `has an unconfirmed dose${f.view_names ? ` of ${m.name}` : ""}, scheduled ${day} ${time}.`;
          // The unique index rejects a repeat of the same alert.
          const added = await db.from("notifications").insert({ user_id: f.viewer_id, actor_id: m.user_id, type: "dose_alert", body });
          if (!added.error) created++;
        }
      }
    }
  }
  return Response.json({ created });
});
