import { createAdmin } from "./supabase/admin";
import { sendMessage, esc } from "./telegram";

// Прибираємо з тексту помилок можливі секрети, перш ніж зберегти
const redact = (s: string) =>
  s
    .replace(/sb_(secret|publishable)_[\w-]+/g, "sb_$1_***")
    .replace(/eyJ[\w-]{20,}\.[\w-]{10,}\.[\w-]{10,}/g, "***jwt***")
    .replace(/\b\d{6,}:[\w-]{30,}\b/g, "***bot-token***")
    .replace(/([?&](?:key|token|secret|apikey)=)[^&\s"']+/gi, "$1***")
    .replace(/(bearer\s+)[\w.-]{16,}/gi, "$1***");

const alerted = new Map<string, number>();

/** Записує помилку в app_errors і (не частіше ніж раз на 15 хв на однакову помилку) пише адміну в Telegram. Сама ніколи не кидає. */
export async function logError(source: "web" | "bot" | "cron" | "api", err: unknown, ctx: { path?: string; meta?: Record<string, unknown> } = {}) {
  try {
    const e: any = err;
    const message = redact(String(e?.message ?? e)).slice(0, 500);
    const stack = e?.stack ? redact(String(e.stack)).slice(0, 3000) : null;
    console.error(`[${source}]`, message);
    try {
      await createAdmin().from("app_errors").insert({ source, message, stack, path: ctx.path?.slice(0, 200) ?? null, meta: ctx.meta ?? null });
    } catch { /* таблиці може ще не бути */ }

    const chat = Number(process.env.ADMIN_TELEGRAM_CHAT_ID);
    if (chat && process.env.TELEGRAM_BOT_TOKEN) {
      const k = `${source}:${message.slice(0, 80)}`;
      const last = alerted.get(k) ?? 0;
      if (Date.now() - last > 15 * 60_000) {
        alerted.set(k, Date.now());
        if (alerted.size > 200) alerted.clear();
        await sendMessage(chat, `🚨 <b>Помилка (${source})</b>${ctx.path ? ` <code>${esc(ctx.path)}</code>` : ""}\n<code>${esc(message.slice(0, 300))}</code>`);
      }
    }
  } catch { /* моніторинг не повинен ламати застосунок */ }
}

export const isAdminEmail = (email?: string | null) =>
  !!email && (process.env.ADMIN_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());
