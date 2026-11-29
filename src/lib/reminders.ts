import type { SupabaseClient } from "@supabase/supabase-js";

type Ev = {
  id: string;
  status: string;
  starts_at: string | null;
  ends_at?: string | null;
  registration_deadline: string | null;
};

const H = 3600_000;

/**
 * Перестворює ще не надіслані нагадування заходу.
 * Викликати з service-role клієнтом після створення/зміни заходу.
 */
export async function scheduleReminders(admin: SupabaseClient, ev: Ev) {
  await admin.from("reminders").delete().eq("event_id", ev.id).is("sent_at", null);
  if (ev.status === "cancelled" || ev.status === "missed") return;

  const now = Date.now();
  const rows: { event_id: string; kind: string; remind_at: string }[] = [];
  const push = (kind: string, ts: number | null) => {
    if (ts && ts > now) rows.push({ event_id: ev.id, kind, remind_at: new Date(ts).toISOString() });
  };

  const start = ev.starts_at ? Date.parse(ev.starts_at) : null;
  const end = ev.ends_at ? Date.parse(ev.ends_at) : start;

  if (start && (ev.status === "registered" || ev.status === "idea")) {
    push("day_before", start - 24 * H);
    push("hour_before", start - H);
  }
  if (ev.registration_deadline && ev.status === "idea") {
    push("deadline", Date.parse(ev.registration_deadline) - 24 * H);
  }
  // «після заходу»: нагадати додати сертифікат / результат
  if (end && (ev.status === "registered" || ev.status === "attended")) {
    push("followup", end + 24 * H);
  }

  if (rows.length) {
    await admin.from("reminders").upsert(rows, { onConflict: "event_id,kind,remind_at", ignoreDuplicates: true });
  }
}
