// Підписки на теми: раз на тиждень бот шукає нові заходи й надсилає добірку (без повторів).
import type { createAdmin } from "../supabase/admin";
import { searchEventsAi } from "../ai";
import { ymd, TZ } from "../time";
import { esc, sendMessage } from "../telegram";
import { deliverResults } from "./results";

type DB = ReturnType<typeof createAdmin>;
export type Sub = {
  id: string;
  profile_id: string;
  workspace_id: string;
  query: string;
  seen_urls: string[] | null;
  last_sent_at: string | null;
  profiles?: { telegram_chat_id: number | null } | null;
};

const WEEK = 7 * 24 * 3600_000;
const urlsOf = (f: { url: string | null; registration_url: string | null }) => [f.url, f.registration_url].filter(Boolean) as string[];

/** Шукає й надсилає добірку для однієї підписки. Повертає кількість надісланих заходів. */
export async function sendDigestFor(admin: DB, sub: Sub, chatId: number, opts: { manual: boolean; messageId?: number }): Promise<number> {
  const today = ymd(new Date());
  const items = (await searchEventsAi(sub.query, today)).filter((f) => !f.starts_at || f.starts_at.slice(0, 10) >= today);

  const seen = new Set(sub.seen_urls ?? []);
  const fresh = items.filter((f) => !urlsOf(f).some((u) => seen.has(u))).slice(0, 5);
  const newSeen = [...(sub.seen_urls ?? []), ...fresh.flatMap(urlsOf)].slice(-300);
  await admin.from("search_subscriptions").update({ seen_urls: newSeen, last_sent_at: new Date().toISOString() }).eq("id", sub.id);

  if (!fresh.length) {
    if (opts.manual) {
      const t = "🔕 Нових заходів за цією підпискою поки не знайшла. Я перевірю знову наступного тижня.";
      await sendMessage(chatId, t);
    }
    return 0;
  }
  await deliverResults(admin, {
    chatId, profileId: sub.profile_id, ws: sub.workspace_id, query: sub.query, items: fresh,
    header: `🔔 <b>Добірка за підпискою «${esc(sub.query.slice(0, 60))}»:</b>`,
    messageId: opts.messageId,
  });
  return fresh.length;
}

const hourNow = () => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: TZ }).format(new Date())) % 24;

/** Розсилає добірки за підписками, яким минув тиждень. Не турбує вночі (до 8:00 і з 21:00). */
export async function runDigests(admin: DB, o: { max?: number } = {}): Promise<{ sent: number; checked: number }> {
  const h = hourNow();
  if (h < 8 || h >= 21) return { sent: 0, checked: 0 };

  const weekAgo = new Date(Date.now() - WEEK).toISOString();
  const { data: subs, error } = await admin
    .from("search_subscriptions")
    .select("*, profiles(telegram_chat_id)")
    .or(`last_sent_at.is.null,last_sent_at.lt.${weekAgo}`)
    .order("last_sent_at", { ascending: true, nullsFirst: true })
    .limit(o.max ?? 2);
  if (error) {
    // таблиці ще немає (не виконано supabase/subscriptions.sql) — тихо пропускаємо
    if (!/search_subscriptions/.test(error.message)) console.error("[digest]", error.message);
    return { sent: 0, checked: 0 };
  }

  let sent = 0;
  for (const sub of (subs ?? []) as Sub[]) {
    const chat = sub.profiles?.telegram_chat_id;
    if (!chat) continue;
    // «забираємо» підписку, щоб паралельні запуски не дублювали
    const { data: claimed } = await admin
      .from("search_subscriptions")
      .update({ last_sent_at: new Date().toISOString() })
      .eq("id", sub.id)
      .or(`last_sent_at.is.null,last_sent_at.lt.${weekAgo}`)
      .select("id");
    if (!claimed?.length) continue;
    try {
      sent += await sendDigestFor(admin, sub, chat, { manual: false });
    } catch (e: any) {
      console.error("[digest] не вдалося:", sub.query, String(e?.message ?? e).slice(0, 160));
      // повернемо стару мітку — спробуємо наступного разу
      await admin.from("search_subscriptions").update({ last_sent_at: sub.last_sent_at }).eq("id", sub.id);
    }
  }
  return { sent, checked: subs?.length ?? 0 };
}
