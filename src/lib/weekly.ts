// Щопонеділка (з 8:00) надсилає в Telegram огляд тижня: заходи, дедлайни реєстрації, що чекає на відмітку.
import type { SupabaseClient } from "@supabase/supabase-js";
import { esc, sendMessage } from "./telegram";
import { fmtDateTime, TZ } from "./time";

const DAY = 86400_000;
const wd = () => new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: TZ }).format(new Date());
const hr = () => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: TZ }).format(new Date())) % 24;

export async function sendWeeklyDigests(admin: SupabaseClient, o: { max?: number } = {}): Promise<{ sent: number }> {
  // понеділок або вівторок (якщо понеділок пропустили), день, не раніше 8:00
  if (!["Mon", "Tue"].includes(wd()) || hr() < 8 || hr() >= 21) return { sent: 0 };
  const cutoff = new Date(Date.now() - 5 * DAY).toISOString();
  const { data: ps, error } = await admin.from("profiles").select("id, telegram_chat_id, default_workspace_id, last_weekly_at")
    .not("telegram_chat_id", "is", null).eq("weekly_digest", true)
    .or(`last_weekly_at.is.null,last_weekly_at.lt.${cutoff}`).limit(o.max ?? 20);
  if (error) return { sent: 0 }; // колонок ще нема (не виконано supabase/v8.sql)

  let sent = 0;
  for (const p of ps ?? []) {
    if (!p.default_workspace_id) continue;
    const { data: claimed } = await admin.from("profiles").update({ last_weekly_at: new Date().toISOString() })
      .eq("id", p.id).or(`last_weekly_at.is.null,last_weekly_at.lt.${cutoff}`).select("id");
    if (!claimed?.length) continue;
    const now = new Date(), end = new Date(now.getTime() + 7 * DAY);
    const ws = p.default_workspace_id;
    const [{ data: soon }, { data: dl }, { count: stale }] = await Promise.all([
      admin.from("events").select("title,starts_at,status").eq("workspace_id", ws).gte("starts_at", now.toISOString()).lte("starts_at", end.toISOString())
        .not("status", "in", "(cancelled,missed)").order("starts_at").limit(10),
      admin.from("events").select("title,registration_deadline").eq("workspace_id", ws).eq("status", "idea")
        .gte("registration_deadline", now.toISOString()).lte("registration_deadline", end.toISOString()).order("registration_deadline").limit(5),
      admin.from("events").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("status", "registered").lt("starts_at", now.toISOString()),
    ]);
    if (!soon?.length && !dl?.length && !stale) continue;
    let t = "🗓 <b>Твій тиждень</b>\n";
    if (soon?.length) t += "\n<b>Заходи:</b>\n" + soon.map((e: any) => `• ${esc(e.title)} — ${fmtDateTime(e.starts_at, true)}`).join("\n") + "\n";
    if (dl?.length) t += "\n⏰ <b>Дедлайни реєстрації:</b>\n" + dl.map((e: any) => `• ${esc(e.title)} — до ${fmtDateTime(e.registration_deadline, true)}`).join("\n") + "\n";
    if (stale) t += `\n⏳ Чекають відмітки результату: <b>${stale}</b> (меню → 🗂 Заходи)\n`;
    t += "\n<i>Вимкнути: сайт → Налаштування → Цілі та дайджест.</i>";
    try { await sendMessage(p.telegram_chat_id, t); sent++; } catch (e) { console.error("[weekly]", e); }
  }
  return { sent };
}
