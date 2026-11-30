const api = () => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}`;

export async function tg<T = any>(method: string, body: Record<string, unknown>): Promise<T | null> {
  const res = await fetch(`${api()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25_000),
  });
  const json = await res.json().catch(() => null);
  if (!json?.ok) {
    console.error(`telegram ${method} failed`, json?.description);
    return null;
  }
  return json.result as T;
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export type Keyboard = { text: string; callback_data?: string; url?: string }[][];

/** keyboard — inline-кнопки під повідомленням; replyMarkup — постійна клавіатура внизу чату. */
export const sendMessage = (chat_id: number, text: string, keyboard?: Keyboard, replyMarkup?: Record<string, unknown>) =>
  tg("sendMessage", {
    chat_id,
    text: text.slice(0, 4000),
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : replyMarkup ? { reply_markup: replyMarkup } : {}),
  });

export const editMessage = (chat_id: number, message_id: number, text: string, keyboard?: Keyboard) =>
  tg("editMessageText", {
    chat_id,
    message_id,
    text: text.slice(0, 4000),
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: keyboard ?? [] },
  });

export const deleteMessage = (chat_id: number, message_id: number) => tg("deleteMessage", { chat_id, message_id });

export const answerCallback = (id: string, text?: string) =>
  tg("answerCallbackQuery", { callback_query_id: id, ...(text ? { text } : {}) });

export const typing = (chat_id: number) => tg("sendChatAction", { chat_id, action: "typing" });

/** Завантажує файл, надісланий боту (ліміт Bot API — 20 МБ). */
export async function downloadFile(file_id: string): Promise<Buffer> {
  const info = await tg<{ file_path: string }>("getFile", { file_id });
  if (!info?.file_path) throw new Error("Telegram не віддав файл");
  const res = await fetch(`https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${info.file_path}`, { signal: AbortSignal.timeout(40_000) });
  if (!res.ok) throw new Error(`Не вдалося завантажити файл (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}
