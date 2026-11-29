// Показ результатів пошуку заходів (і для «🔎 Знайти захід», і для тижневих добірок за підписками).
import type { createAdmin } from "../supabase/admin";
import type { Found } from "../ai";
import { editMessage, esc, sendMessage, type Keyboard } from "../telegram";

type DB = ReturnType<typeof createAdmin>;

const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const MENU_BTN = [{ text: "🏠 Меню", callback_data: "m:menu" }];

export function renderFound(items: Found[], header: string): string {
  const L = [header, ""];
  items.forEach((f, i) => {
    L.push(`<b>${i + 1}. ${esc(trunc(f.title, 90))}</b>`);
    const meta = [
      f.starts_at ? `📅 ${esc(f.starts_at.replace("T", " "))}` : null,
      f.is_online ? "💻 онлайн" : f.location ? `📍 ${esc(f.location)}` : null,
      f.price ? `💰 ${esc(trunc(f.price, 30))}` : null,
    ].filter(Boolean);
    if (meta.length) L.push(meta.join(" · "));
    if (f.description) L.push(esc(trunc(f.description, 220)));
    if (f.url) L.push(`🌐 ${esc(f.url)}`);
    if (f.registration_url && f.registration_url !== f.url) L.push(`📝 ${esc(f.registration_url)}`);
    L.push("");
  });
  L.push("<i>Перевір дату й умови на сторінці заходу перед реєстрацією. Натисни номер, щоб додати на сайт.</i>");
  return L.join("\n");
}

/** Зберігає результати (3 год) і надсилає їх із кнопками «➕ N». Якщо є messageId — редагує це повідомлення. */
export async function deliverResults(
  admin: DB,
  o: { chatId: number; profileId: string; ws: string; query: string; items: Found[]; header: string; messageId?: number; extraRow?: (rowId: string) => Keyboard[number] },
) {
  const { data: row, error } = await admin
    .from("tg_drafts")
    .insert({ profile_id: o.profileId, workspace_id: o.ws, payload: { _results: o.items, query: o.query }, expires_at: new Date(Date.now() + 3 * 3600_000).toISOString() })
    .select("id")
    .single();
  const send = (t: string, kb?: Keyboard) => (o.messageId ? editMessage(o.chatId, o.messageId, t, kb) : sendMessage(o.chatId, t, kb));
  if (error || !row) return send(`Не вдалося зберегти результати: ${esc(error?.message ?? "невідома помилка")}`);
  const kb: Keyboard = [
    o.items.map((_, i) => ({ text: `➕ ${i + 1}`, callback_data: `fa:${row.id}:${i}` })),
    ...(o.extraRow ? [o.extraRow(row.id)] : []),
    MENU_BTN,
  ];
  return send(renderFound(o.items, o.header), kb);
}
