import type { SupabaseClient } from "@supabase/supabase-js";
import { esc, sendMessage } from "./telegram";
import { fmtDateTime } from "./time";
import { sendEmail } from "./email";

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
    push("deadline_soon", Date.parse(ev.registration_deadline) - 3 * H);
  }
  // «після заходу»: нагадати додати сертифікат / результат
  if (end && (ev.status === "registered" || ev.status === "attended")) {
    push("followup", end + 24 * H);
  }

  if (rows.length) {
    await admin.from("reminders").upsert(rows, { onConflict: "event_id,kind,remind_at", ignoreDuplicates: true });
  }
}

const TEXT: Record<string, (t: string, when: string) => string> = {
  day_before: (t, w) => `📅 Завтра: <b>${t}</b>\n${w}`,
  hour_before: (t, w) => `⏰ Через годину: <b>${t}</b>\n${w}`,
  deadline: (t) => `⚠️ Завтра дедлайн реєстрації: <b>${t}</b>`,
  deadline_soon: (t) => `🔥 Через ~3 години закінчується реєстрація: <b>${t}</b>`,
  followup: (t) => `📎 Як минув захід «<b>${t}</b>»? Додай сертифікат, результат чи матеріали.`,
};

/**
 * Надсилає нагадування, час яких настав. Викликається і з cron (прод), і з локального бота (polling) —
 * «забирання» запису (sent_at) гарантує, що двічі нічого не піде.
 */
export async function sendDueReminders(admin: SupabaseClient): Promise<{ processed: number; sent: number }> {
  const { data: due } = await admin
    .from("reminders")
    .select("id, kind, event_id, events(id, title, starts_at, status, workspace_id)")
    .is("sent_at", null)
    .lte("remind_at", new Date().toISOString())
    .limit(100);

  let sent = 0;
  for (const r of (due ?? []) as any[]) {
    const { data: claimed } = await admin.from("reminders").update({ sent_at: new Date().toISOString() }).eq("id", r.id).is("sent_at", null).select("id");
    if (!claimed?.length) continue;

    const ev = r.events;
    if (!ev || ev.status === "cancelled" || ev.status === "missed") continue;

    const { data: members } = await admin.from("workspace_members").select("profiles(telegram_chat_id)").eq("workspace_id", ev.workspace_id);
    const chats = [...new Set((members ?? []).map((m: any) => m.profiles?.telegram_chat_id).filter(Boolean))] as number[];
    const text = TEXT[r.kind]?.(esc(ev.title), fmtDateTime(ev.starts_at)) ?? esc(ev.title);
    const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
    // посилання на сайт додаємо лише для https (Telegram не відкриває localhost)
    const link = /^https:\/\//.test(base) ? `\n${base}/events/${ev.id}` : "";
    // після заходу — одразу кнопки відмітки результату
    const kb = r.kind === "followup"
      ? [[{ text: "✅ Завершено", callback_data: `s:${ev.id}:completed` }, { text: "⏭ Пропустила", callback_data: `s:${ev.id}:missed` }], [{ text: "📄 Відкрити", callback_data: `e:${ev.id}` }]]
      : [[{ text: "📄 Відкрити", callback_data: `e:${ev.id}` }]];

    // копія на пошту — лише тим, хто ввімкнув у Налаштуваннях (потрібні RESEND_API_KEY і supabase/v9.sql)
    if (process.env.RESEND_API_KEY) {
      const { data: em, error: emErr } = await admin.from("workspace_members").select("profiles(email, email_reminders)").eq("workspace_id", ev.workspace_id);
      if (!emErr) {
        const mails = [...new Set((em ?? []).map((m: any) => (m.profiles?.email_reminders ? m.profiles.email : null)).filter(Boolean))] as string[];
        const subject = text.replace(/<[^>]+>/g, "").split("\n")[0].slice(0, 120);
        for (const to of mails) await sendEmail(to, subject, `<p>${text.replace(/\n/g, "<br>")}</p>${link ? `<p><a href="${link.trim()}">Відкрити в EventLog</a></p>` : ""}`);
      }
    }

    for (const chat of chats) {
      try {
        await sendMessage(chat, `${text}${link}`, kb as any);
        sent++;
      } catch (e: any) {
        console.error("[reminders] не вдалося надіслати", chat, e?.message);
      }
    }
  }
  return { processed: due?.length ?? 0, sent };
}
