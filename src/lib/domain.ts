export type Med = { id: string; user_id: string; name: string; type: string; per_dose: number; pills_per_box: number; stock: number; times: string[]; timezone: string; created_at: string; deleted_at: string | null };
export type DoseEvent = { medication_id: string; day: string; time: string; status: "taken" | "skipped" };

const wall = (d: Date, timeZone: string) => d.toLocaleString("sv-SE", { timeZone }).slice(0, 16);
export const daysLeft = (m: Med) => Math.floor(m.stock / (m.per_dose * m.times.length));

/** Doses for one day, counted in the medication owner's time zone. */
export function doses(meds: Med[], events: DoseEvent[], offset: number, grace: number) {
  return meds.flatMap((med) => {
    const now = wall(new Date(), med.timezone);
    const d = new Date(now.slice(0, 10) + "T12:00Z");
    d.setUTCDate(d.getUTCDate() - offset);
    const day = d.toISOString().slice(0, 10);
    return med.times.flatMap((time) => {
      const due = `${day} ${time}`;
      const event = events.find((e) => e.medication_id === med.id && e.day === day && e.time === time);
      if (!event && (due < wall(new Date(med.created_at), med.timezone) || (med.deleted_at && due > wall(new Date(med.deleted_at), med.timezone)))) return [];
      const late = now >= due && Date.parse(now.replace(" ", "T") + "Z") - Date.parse(due.replace(" ", "T") + "Z") >= grace * 60000;
      const status = event ? (event.status === "taken" ? "Taken" : "Skipped") : late ? "Unconfirmed" : now >= due ? "Due now" : "Upcoming";
      return [{ med, day, time, status }];
    });
  }).sort((a, b) => a.time.localeCompare(b.time));
}

/** Summary of recent doses. An unconfirmed dose asks for attention; it is not proof of a missed dose. */
export function adherence(medicationCount: number, recent: { status: string }[]) {
  if (!medicationCount) return "No medication configured";
  return recent.some((d) => d.status === "Unconfirmed" || d.status === "Skipped") ? "Needs attention" : "Following schedule";
}
