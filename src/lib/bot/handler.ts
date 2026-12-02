import { createAdmin } from "../supabase/admin";
import { parseMessage, diagnoseAi, searchEventsAi, reviseDraftAi, transcribeAudio, chatReply, DraftSchema, type Draft, type Found } from "../ai";
import { applyDraft } from "./apply";
import { deliverResults } from "./results";
import { sendDigestFor, type Sub } from "./digest";
import { fmtDateTime, currentYm, monthBounds, addDays, ymd, zonedToIso } from "../time";
import { EVENT_TYPES, STATUSES, MY_ROLES, FILE_KINDS, LINK_KINDS, safeUrl } from "../types";
import { extractUrls, fetchPage } from "../web";
import { summarize } from "../queries";
import { trashEvent, restoreEvent, TRASH_SQL_HINT, TRASH_DAYS, daysLeft } from "../trash";
import { findDuplicates, dupWarning, rankSimilar } from "../dups";
import { logError } from "../errors";
import { statsView, setGoal, deadlinesView, noCertView, doneView, portfolioView } from "./extra";
import { applyEditText, EDIT_HELP } from "./draftEdit";
import { TZ } from "../time";
import { googleCalendarUrl } from "../ics";
import { answerCallback, deleteMessage, downloadFile, editMessage, esc, sendMessage, typing, type Keyboard } from "../telegram";

type DB = ReturnType<typeof createAdmin>;
type Profile = { id: string; default_workspace_id: string | null };
type View = { text: string; keyboard: Keyboard };

const MAX_FILE = 20 * 1024 * 1024;

/** Жорсткий ліміт часу: користувач завжди отримає відповідь, а не тишу. */
function withDeadline<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })]).finally(() => clearTimeout(t));
}
const APP = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
// Telegram приймає url-кнопки лише з https (localhost відхиляється)
const siteBtn = (text: string, path: string) => (APP().startsWith("https://") ? [{ text, url: `${APP()}${path}` }] : []);
const rows = (...r: any[][]) => r.filter((x) => x.length) as Keyboard;
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const MENU_BTN = [{ text: "🏠 Меню", callback_data: "m:menu" }];
const ICON: Record<string, string> = { idea: "💡", registered: "📝", attended: "✅", completed: "🎓", cancelled: "❌", missed: "⏭" };

// ---------- постійна клавіатура внизу чату ----------
const BTN = {
  add: "➕ Додати захід",
  find: "🔎 Знайти захід",
  week: "📅 Найближчі",
  list: "🗂 Мої заходи",
  report: "📊 Звіт",
  site: "🌐 Сайт",
  help: "❓ Допомога",
  space: "👥 Простір",
  trash: "🗑 Кошик",
};
const BTN_TO_CMD: Record<string, string> = {
  [BTN.add]: "/add", [BTN.find]: "/search", [BTN.week]: "/week", [BTN.list]: "/list",
  [BTN.report]: "/report", [BTN.site]: "/site", [BTN.help]: "/help", [BTN.space]: "/space", [BTN.trash]: "/trash",
};
const MAIN_KEYBOARD = {
  keyboard: [[{ text: BTN.add }, { text: BTN.find }], [{ text: BTN.week }, { text: BTN.list }], [{ text: BTN.space }, { text: BTN.trash }], [{ text: BTN.report }, { text: BTN.site }, { text: BTN.help }]],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: "Надішли захід, посилання чи файл…",
};

const HELP_ADD =
  "➕ <b>Як додати захід</b>\n\nПросто надішли мені будь-що:\n" +
  "• текст: «Зареєструвалась на BSides Kyiv 14 грудня о 18:00»\n" +
  "• посилання на курс чи подію\n" +
  "• фото афіші або скріншот\n" +
  "• PDF чи фото сертифіката\n\n" +
  "Я покажу чернетку, ти натискаєш ✅ — і захід з'являється на сайті.\n\n" +
  "<b>Дописати до наявного заходу:</b> 🗂 Мої заходи → обери захід → «✏️ Дописати інформацію».";

async function trashView(admin: DB, p: Profile): Promise<View> {
  const ws = p.default_workspace_id ?? (await memberships(admin, p))[0]?.workspace_id;
  if (!ws) return { text: "Простір не знайдено.", keyboard: rows(MENU_BTN) };
  const { data, error } = await admin.from("event_trash").select("id,title,deleted_at").eq("workspace_id", ws).order("deleted_at", { ascending: false }).limit(10);
  if (error) return { text: /event_trash|does not exist|schema cache/i.test(error.message) ? esc(TRASH_SQL_HINT) : `Не вдалося: ${esc(error.message)}`, keyboard: rows(MENU_BTN) };
  if (!data?.length) return { text: "🗑 <b>Кошик порожній.</b>", keyboard: rows(MENU_BTN) };
  const L = ["🗑 <b>Кошик</b> — обери захід, щоб відновити:", ""];
  data.forEach((t: any, i: number) => L.push(`${i + 1}. ${esc(t.title)} <i>(лишилось днів: ${daysLeft(t.deleted_at)})</i>`));
  return { text: L.join("\n"), keyboard: rows(...data.map((t: any, i: number) => [{ text: `↩ ${i + 1}. ${trunc(t.title, 40)}`, callback_data: `tr:${t.id}` }]), MENU_BTN) };
}

const menuView = (wsName?: string): View => ({
  text: `🏠 <b>Головне меню</b>${wsName ? `\n👥 Простір: <b>${esc(wsName)}</b>` : ""}\nОбери розділ або просто надішли мені захід.`,
  keyboard: rows(
    [{ text: "📅 Найближчі", callback_data: "m:week" }, { text: "🗂 Мої заходи", callback_data: "l:0" }],
    [{ text: "🏷 За темами", callback_data: "m:topics" }, { text: "📊 Звіти", callback_data: "m:report" }],
    [{ text: "🔎 Знайти захід", callback_data: "m:find" }, { text: "🔔 Підписки", callback_data: "m:subs" }],
    [{ text: "➕ Як додати", callback_data: "m:add" }, { text: "👥 Простір", callback_data: "m:space" }],
    [{ text: "📈 Статистика", callback_data: "m:stats" }, { text: "⏰ Дедлайни", callback_data: "m:deadlines" }],
    [{ text: "⏳ Що з минулими", callback_data: "m:done" }, { text: "🎓 Без сертифіката", callback_data: "m:nocert" }],
    [{ text: "🎓 Портфоліо", callback_data: "m:portfolio" }, { text: "🗑 Кошик", callback_data: "m:trash" }],
    [{ text: "❓ Допомога", callback_data: "m:help" }],
    siteBtn("🌐 Відкрити сайт", "/"),
  ),
});

// ---------- профіль і простір ----------
async function getProfile(admin: DB, chatId: number): Promise<Profile | null> {
  const { data } = await admin.from("profiles").select("id, default_workspace_id").eq("telegram_chat_id", chatId).maybeSingle();
  return data;
}

async function memberships(admin: DB, p: Profile) {
  const { data } = await admin.from("workspace_members").select("workspace_id, role").eq("user_id", p.id);
  return data ?? [];
}

/** Простір для перегляду (будь-яка роль). */
async function getWorkspace(admin: DB, p: Profile): Promise<string | null> {
  const rows_ = await memberships(admin, p);
  return rows_.find((m: any) => m.workspace_id === p.default_workspace_id)?.workspace_id ?? rows_[0]?.workspace_id ?? null;
}

/** Простір, де можна редагувати. */
async function getEditableWorkspace(admin: DB, p: Profile): Promise<string | null> {
  const rows_ = (await memberships(admin, p)).filter((m: any) => m.role !== "viewer");
  return rows_.find((m: any) => m.workspace_id === p.default_workspace_id)?.workspace_id ?? rows_[0]?.workspace_id ?? null;
}

async function wsName(admin: DB, id: string | null): Promise<string | undefined> {
  if (!id) return undefined;
  const { data } = await admin.from("workspaces").select("name").eq("id", id).maybeSingle();
  return data?.name;
}

/** Вибір простору, в якому працює бот (зберігається в профілі). */
async function spaceView(admin: DB, p: Profile): Promise<View> {
  const ms = await memberships(admin, p);
  const cur = await getWorkspace(admin, p);
  const { data: ws } = await admin.from("workspaces").select("id,name").in("id", ms.map((m: any) => m.workspace_id));
  const role = (id: string) => ms.find((m: any) => m.workspace_id === id)?.role;
  const RL: Record<string, string> = { owner: "власник", editor: "редактор", viewer: "перегляд" };
  const list = (ws ?? []).map((w: any) => [{
    text: `${w.id === cur ? "✅ " : ""}${trunc(w.name, 30)} · ${RL[role(w.id)] ?? role(w.id)}`,
    callback_data: `w:${w.id}`,
  }]);
  return {
    text: "👥 <b>Простір</b>\nЗаходи додаються й показуються в обраному просторі (✅ — поточний). Натисни на простір, щоб переключитись, або створи новий. Інші користувачі бачать лише ті простори, до яких їх запросили.",
    keyboard: rows(...list, [{ text: "➕ Новий простір", callback_data: "wn" }], MENU_BTN),
  };
}

const MAX_OWN_SPACES = 5;

/** Створює новий простір із Telegram (автор — власник) і одразу переключає на нього. */
async function createSpaceFromBot(admin: DB, chatId: number, p: Profile, raw: string) {
  const name = raw.replace(/\s+/g, " ").trim().slice(0, 60);
  if (name.length < 2) return sendMessage(chatId, "Назва надто коротка. Спробуй ще раз: 👥 Простір → ➕ Новий простір.", rows([{ text: "👥 Простір", callback_data: "m:space" }], MENU_BTN));
  const { count } = await admin.from("workspaces").select("id", { count: "exact", head: true }).eq("created_by", p.id);
  if ((count ?? 0) >= MAX_OWN_SPACES) return sendMessage(chatId, `Можна створити до ${MAX_OWN_SPACES} просторів. Видали непотрібний на сайті.`, rows(MENU_BTN));
  const { data: w, error } = await admin.from("workspaces").insert({ name, created_by: p.id }).select("id").single();
  if (error || !w) return sendMessage(chatId, `Не вдалося створити простір: ${esc(error?.message ?? "")}`, rows(MENU_BTN));
  const { error: e2 } = await admin.from("workspace_members").insert({ workspace_id: w.id, user_id: p.id, role: "owner" });
  if (e2) {
    await admin.from("workspaces").delete().eq("id", w.id);
    return sendMessage(chatId, `Не вдалося створити простір: ${esc(e2.message)}`, rows(MENU_BTN));
  }
  await admin.from("profiles").update({ default_workspace_id: w.id }).eq("id", p.id);
  return sendMessage(chatId, `✅ Створено простір <b>${esc(name)}</b> і вибрано його.\nТепер усі нові заходи додаватимуться сюди. Запросити людей можна на сайті: Налаштування → Учасники простору.`, rows([{ text: "👥 Простори", callback_data: "m:space" }], MENU_BTN));
}

const notLinked = (chatId: number) =>
  sendMessage(
    chatId,
    "👋 Привіт! Щоб почати, зв'яжи мене з сайтом:\n\n" +
      "1. Відкрий сайт → <b>Налаштування → Telegram</b> → «Підключити Telegram»\n" +
      "2. Натисни «Відкрити бота» <i>або</i> надішли мені код командою <code>/link КОД</code>",
  );

// ---------- точка входу ----------
export async function handleUpdate(update: any) {
  const admin = createAdmin();

  // захист від повторів
  if (typeof update.update_id === "number") {
    const { error } = await admin.from("tg_seen").insert({ update_id: update.update_id });
    // 23505 — це повтор (вже оброблено). Інші помилки не повинні мовчки "ковтати" повідомлення
    if (error?.code === "23505") return;
    if (error) console.error("tg_seen insert failed:", error.message);
    if (update.update_id % 50 === 0) {
      await admin.from("tg_seen").delete().lt("seen_at", new Date(Date.now() - 7 * 86400_000).toISOString());
    }
  }

  try {
    if (update.callback_query) return await handleCallback(admin, update.callback_query);
    if (update.message) return await handleMessage(admin, update.message);
  } catch (e: any) {
    // користувач має побачити помилку в чаті, а не мовчання
    console.error("handler error:", e);
    await logError("bot", e);
    const chatId = update.message?.chat?.id ?? update.callback_query?.message?.chat?.id;
    if (chatId) await sendMessage(chatId, `⚠️ Щось пішло не так:\n<code>${esc(String(e?.message ?? e).slice(0, 300))}</code>\nСпробуй ще раз.`);
  }
}

async function handleMessage(admin: DB, m: any) {
  if (m.chat?.type !== "private") return;
  const chatId: number = m.chat.id;
  const text: string = (m.text ?? m.caption ?? "").trim();

  // прив'язка акаунта: /start КОД, /link КОД або просто код
  const code =
    text.match(/^\/start\s+([a-f0-9]{16})$/i)?.[1] ?? text.match(/^\/link\s+([a-f0-9]{16})$/i)?.[1] ?? text.match(/^([a-f0-9]{16})$/i)?.[1];
  if (code) return linkAccount(admin, chatId, code.toLowerCase());

  // /id — показує chat id (потрібен для ADMIN_TELEGRAM_CHAT_ID), працює й до підключення акаунта
  if (/^\/id(@\w+)?$/i.test(text)) return sendMessage(chatId, `Твій chat id: <code>${chatId}</code>`);

  const profile = await getProfile(admin, chatId);
  if (!profile) return notLinked(chatId);

  // повідомлення без тексту й без файлів, які ми вміємо читати (стікер, локація, відео…) — ввічлива відповідь замість мовчання
  if (!text && !m.photo && !m.document && !m.voice && !m.audio) return unsupportedMessage(chatId, m);

  const cmd = BTN_TO_CMD[text];
  if (cmd) return handleCommand(admin, chatId, profile, cmd);
  if (text.startsWith("/")) return handleCommand(admin, chatId, profile, text);

  // голосове → текст → пошук / команда / звичайний розбір
  if (m.voice || m.audio) {
    const f = m.voice ?? m.audio;
    if ((f.duration ?? 0) > 180 || (f.file_size ?? 0) > 10_000_000) return sendMessage(chatId, "🎙 Голосове задовге (ліміт — 3 хв). Надішли коротше або текстом.");
    return processVoice(admin, chatId, profile, { file_id: f.file_id, mime_type: f.mime_type });
  }

  return handleContent(admin, chatId, profile, m, text);
}

// ---------- нестандартні повідомлення ----------
function unsupportedMessage(chatId: number, m: any) {
  const kb = rows([{ text: "➕ Як додати захід", callback_data: "m:add" }], MENU_BTN);
  if (m.sticker) return sendMessage(chatId, "😄 Гарний стікер! Але заходи я розумію з тексту, посилань, фото афіші, PDF і голосових. Що додамо?", kb);
  if (m.location || m.venue) return sendMessage(chatId, "📍 Геопозицію я не зберігаю. Напиши назву й дату заходу текстом — місце допишеш у чернетці (✏️ Змінити).", kb);
  if (m.contact) return sendMessage(chatId, "👤 Контакти я не зберігаю. Якщо це організатор заходу — напиши його ім'я та назву заходу текстом, я додам у нотатку.", kb);
  if (m.video || m.video_note || m.animation) return sendMessage(chatId, "🎬 Відео я не обробляю. Залий його на Диск і надішли мені посилання разом із назвою заходу — я прикріплю до картки.", kb);
  if (m.poll || m.dice || m.game) return sendMessage(chatId, "🙂 Це я не вмію опрацювати. Надішли захід текстом, посиланням, фото афіші чи голосовим.", kb);
  return sendMessage(chatId, "🤔 Цей тип повідомлення я поки не розумію. Надішли текст, посилання, фото афіші, PDF сертифіката або голосове.", kb);
}

/** Швидкі відповіді на вітання, подяку й «що ти вмієш» — без ШІ. */
function smallTalk(text: string): "hi" | "thanks" | "help" | "bye" | null {
  const t = text.trim().toLowerCase().replace(/[!.?,…)(🙂😊👋❤️🙏]+/gu, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 40) return null;
  if (/^(привіт|вітаю|доброго ранку|добрий день|добрий вечір|доброго вечора|доброї ночі|хай|хей|hello|hi|hey|йо|здоров|слава україні)( .*)?$/u.test(t)) return "hi";
  if (/^(дякую|дяка|дякуємо|спасибі|дуже дякую|thanks|thank you|thx|супер|класно|круто|ок|окей|ok|добре|ясно|зрозуміло|чудово|гарно)( .*)?$/u.test(t)) return "thanks";
  if (/^(допомога|допоможи|help|що ти вмієш|що ти можеш|що вмієш|як тобою користуватись|як користуватись|як це працює|інструкція|команди)( .*)?$/u.test(t)) return "help";
  if (/^(па|бувай|до побачення|на добраніч|па-па|bye)( .*)?$/u.test(t)) return "bye";
  return null;
}

const KNOWN_CMDS = ["/start", "/menu", "/help", "/add", "/search", "/subs", "/trash", "/week", "/list", "/report", "/find", "/stats", "/goal", "/deadlines", "/done", "/nocert", "/portfolio", "/space", "/site", "/ai", "/id", "/link"];

function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Невідома команда → найближча відома («/weeek» → /week») і кнопки замість глухого «Невідома команда». */
function unknownCommand(chatId: number, cmd: string) {
  const best = KNOWN_CMDS.map((c) => ({ c, d: lev(cmd, c) })).sort((x, y) => x.d - y.d)[0];
  const near = best && best.d <= 2 ? best.c : null;
  const kb = rows(near ? [{ text: `▶️ ${near}`, callback_data: `cmd:${near.slice(1)}` }] : [], MENU_BTN);
  return sendMessage(chatId, near ? `🤔 Такої команди нема. Може, ${near}?` : "🤔 Такої команди нема. Відкрий меню — там усе, що я вмію. А ще можна просто написати мені своїми словами.", kb);
}

/** Контекст для відповідей ШІ на питання про власні заходи (лише найпотрібніше, щоб вкластись у ліміти). */
async function chatContext(admin: DB, ws: string): Promise<string> {
  const { data } = await admin.from("events").select("title,starts_at,ends_at,status,hours,registration_deadline,type").eq("workspace_id", ws).order("starts_at", { ascending: false, nullsFirst: false }).limit(150);
  const list: any[] = data ?? [];
  const now = Date.now();
  const when = (v: string | null) => (v ? v.slice(0, 16).replace("T", " ") : "без дати");
  const upcoming = list.filter((e) => e.starts_at && Date.parse(e.starts_at) >= now && !["cancelled", "missed"].includes(e.status)).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)).slice(0, 10);
  const recent = list.filter((e) => e.starts_at && Date.parse(e.starts_at) < now).slice(0, 8);
  const by: Record<string, number> = {};
  let hours = 0;
  for (const e of list) { by[e.status] = (by[e.status] ?? 0) + 1; if (e.status === "completed" || e.status === "attended") hours += Number(e.hours ?? 0); }
  const L = [
    `Сьогодні: ${todayLocal()} (часовий пояс ${TZ}). Усього заходів: ${list.length}. За статусами: ${Object.entries(by).map(([k, v]) => `${STATUSES[k] ?? k}: ${v}`).join(", ") || "немає"}. Годин у завершених/відвіданих: ${hours}.`,
    "Найближчі: " + (upcoming.length ? upcoming.map((e) => `${e.title} — ${when(e.starts_at)} [${STATUSES[e.status] ?? e.status}]${e.registration_deadline ? `, дедлайн реєстрації ${when(e.registration_deadline)}` : ""}`).join("; ") : "немає"),
    "Нещодавні: " + (recent.length ? recent.map((e) => `${e.title} — ${when(e.starts_at)} [${STATUSES[e.status] ?? e.status}]`).join("; ") : "немає"),
  ];
  return L.join("\n");
}

/** Відповідь на повідомлення, що не схоже на захід: ШІ відповідає за даними користувачки, а якщо він недоступний — дружня підказка з кнопками. */
async function answerChat(admin: DB, chatId: number, p: Profile, text: string, hint?: string) {
  const kb = rows(
    [{ text: "➕ Як додати захід", callback_data: "m:add" }, { text: "🔎 Знайти захід", callback_data: "m:find" }],
    [{ text: "🗓 Тиждень", callback_data: "m:week" }, { text: "⏰ Дедлайни", callback_data: "m:deadlines" }],
    MENU_BTN,
  );
  const ws = await getWorkspace(admin, p);
  if (ws) {
    const typingTimer = setInterval(() => void typing(chatId), 4000);
    try {
      const ans = await withDeadline(chatContext(admin, ws).then((ctx) => chatReply(text, ctx)), 30_000, "ШІ не відповів");
      if (ans) return sendMessage(chatId, esc(ans.slice(0, 1500)), kb);
    } catch (e: any) {
      console.error("chatReply failed:", String(e?.message ?? e).slice(0, 200));
    } finally {
      clearInterval(typingTimer);
    }
  }
  return sendMessage(chatId,
    "🤔 Не зрозуміла, що з цим зробити" + (hint ? ` (${esc(hint.slice(0, 120))})` : "") + ".\n\n" +
    "Я вмію: додати захід із тексту, посилання, фото афіші чи PDF, знайти захід в інтернеті, показати тиждень і дедлайни. " +
    "Спробуй, наприклад: «Зареєструвалась на BSides Kyiv 14 грудня о 18:00» або «знайди хакатон з AI».", kb);
}

// ---------- голосові повідомлення ----------
type VoiceFile = { file_id: string; mime_type?: string };

/** Голосові команди без створення чернетки: «що на цьому тижні», «дедлайни», «статистика»… */
const VOICE_CMDS: Array<[RegExp, string]> = [
  [/^(?:а |ну )?(?:що|шо|покажи|які)(?![\p{L}]).*тижн/iu, "/week"],
  [/^(?:а |ну )?(?:які |покажи |що там з |скажи )?(?:мої )?дедлайн/iu, "/deadlines"],
  [/^(?:покажи |яка |скажи )?(?:мою )?статистик|^скільки.*годин/iu, "/stats"],
  [/^(?:де |у яких |які |покажи ).*(?:без сертифікат|нема сертифікат)/iu, "/nocert"],
  [/^(?:які |покажи |що ).*минул/iu, "/done"],
  [/^(?:покажи |дай )?(?:мої |всі )(?:заходи|курси)$|^список заходів$/iu, "/list"],
  [/^(?:покажи |дай )?(?:моє |посилання на )?портфоліо$/iu, "/portfolio"],
];
const SEARCH_VERB = /^(?:будь ласка[,\s]+)?(?:привіт[,\s]+)?(?:то |а |ну |слухай[,\s]+|так[,\s]+)?(?:(?:мені )?(?:(?:можеш|можете|допоможи|допоможіть|хочу|хочеш|треба|потрібно|мені треба) )*(?:знайди|знайдіть|знайти|знайдеш|відшукай|відшукати|пошукай|пошукайте|пошукати|шукай|шукати|підбери|підібрати|порадь|порадити|є якісь|чи є|де знайти|де є))(?![\p{L}])[\s,:-]*/iu;
const FILLER = /(?<![\p{L}])(?:мені|якийсь|якісь|якусь|якесь|такий|такі|такого|цей|ці|будь-який|будь|який|яка|які|мої|нам|ще|щось|десь|будь ласка|пожалуйста)(?![\p{L}])/giu;
const EVENT_WORD = /(?<![\p{L}])(?:захід|заходи|заходів|заходу|курс\p{L}*|[хгh]\p{L}{0,3}катон\p{L}*|hackathon\p{L}*|hackaton\p{L}*|hack|конференці\p{L}*|conference\p{L}*|вебінар\p{L}*|webinar\p{L}*|олімпіад\p{L}*|olympiad\p{L}*|воркшоп\p{L}*|workshop\p{L}*|мітап\p{L}*|мітінг\p{L}*|meetup\p{L}*|event\p{L}*|bootcamp\p{L}*|буткемп\p{L}*|summit\p{L}*|саміт\p{L}*|форум\p{L}*|forum|змагання|конкурс\p{L}*|contest|competition|інтенсив\p{L}*|стажуван\p{L}*|інтернатур\p{L}*|internship\p{L}*|школ\p{L}*|лекці\p{L}*|тренінг\p{L}*|ctf)(?![\p{L}])/iu;

/** Прибирає лапки, емодзі й крапки з розпізнаного голосу та виправляє типові помилки розпізнавання («no AI» → «по AI»). */
function cleanSpoken(text: string): string {
  return text
    .replace(/^[\s«»"“”„'`*_\-–—.…,:;!?🎙🔎]+/u, "")
    .replace(/[\s«»"“”„'`*_]+$/u, "")
    .replace(/(?<![\p{L}])no(?![\p{L}])(?=\s+(?:AI|ai|ШІ|шi|python|Python|кібер\p{L}*|IT|ІТ))/gu, "по");
}

/** Якщо повідомлення — прохання знайти захід, повертає тему (рядок) або "" (тема не названа). Інакше null. */
function searchIntent(raw: string): string | null {
  const t = cleanSpoken(raw.trim());
  if (!SEARCH_VERB.test(t) || !EVENT_WORD.test(t)) return null;
  const topic = t.replace(SEARCH_VERB, "").replace(FILLER, " ").replace(/\s+/g, " ").replace(/[\s.,!?…]+$/u, "").trim();
  const rest = topic.replace(new RegExp(EVENT_WORD.source, "giu"), "").replace(/(?<![\p{L}])(?:на|по|з|із|про|для|в|у|і|та|з|about|on|in|for|of|the|a)(?![\p{L}])/giu, "").replace(/[\s.,!?]+/g, "");
  return rest.length >= 2 ? topic : ""; // тільки «знайди захід» без теми → перепитаємо
}

function voiceErrorText(msg: string): string {
  if (/GEMINI_API_KEY/.test(msg)) return "🔑 Для голосових потрібен <code>GEMINI_API_KEY</code>.";
  if (/\b429\b|quota|RESOURCE_EXHAUSTED/i.test(msg)) return "⏳ Ліміт безкоштовного Gemini на зараз вичерпано (він оновлюється щохвилини й щодоби). Натисни «Спробувати знову» за хвилину-дві — голосове я збережу.";
  if (/таймаут|не завершилось/i.test(msg)) return "⌛ Розпізнавання тривало надто довго. Спробуй ще раз — або надішли коротше голосове.";
  return `😕 Не вдалося розпізнати голосове (${esc(msg.slice(0, 100))}).`;
}

async function processVoice(admin: DB, chatId: number, profile: Profile, f: VoiceFile, retryRowId?: string) {
  const note: any = await sendMessage(chatId, "🎙 Слухаю…");
  const typingTimer = setInterval(() => void typing(chatId), 4000);
  const show = (t: string, kb?: Keyboard) => (note?.message_id ? editMessage(chatId, note.message_id, t, kb) : sendMessage(chatId, t, kb));
  let said = "";
  try {
    said = await withDeadline(transcribeAudio(await downloadFile(f.file_id), f.mime_type ?? "audio/ogg"), 55_000, "розпізнавання не завершилось");
  } catch (e: any) {
    clearInterval(typingTimer);
    // зберігаємо посилання на голосове, щоб «Спробувати знову» не просило надсилати його ще раз
    let rowId = retryRowId;
    if (!rowId) {
      const { data: row } = await admin.from("tg_drafts").insert({
        profile_id: profile.id, workspace_id: profile.default_workspace_id, payload: { _voice: f },
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
      }).select("id").single();
      rowId = row?.id;
    }
    return show(voiceErrorText(String(e?.message ?? e)) + "\n\nАбо напиши текстом.", rowId ? rows([{ text: "🔄 Спробувати знову", callback_data: `vr:${rowId}` }], MENU_BTN) : rows(MENU_BTN));
  } finally {
    clearInterval(typingTimer);
  }
  if (retryRowId) await admin.from("tg_drafts").delete().eq("id", retryRowId).eq("profile_id", profile.id);
  said = said.trim();
  if (!said) return show("🤷 Не розібрала слів у голосовому. Говори трохи ближче до мікрофона й спробуй ще раз.", rows(MENU_BTN));
  await show(`🎙 <i>«${esc(said.slice(0, 500))}»</i>`);
  return handleContent(admin, chatId, profile, {}, said.slice(0, 4000), { fromVoice: true });
}

// ---------- «🔎 Знайти захід»: ШІ шукає в інтернеті, користувачка обирає й додає ----------
const SEARCH_HELP =
  "🔎 <b>Знайти захід</b>\n\nНапиши, який захід шукаєш — я пошукаю в інтернеті й запропоную варіанти з описом і посиланнями на реєстрацію. Обереш — і я додам його на сайт.\n\n" +
  "<i>Приклади:</i>\n• безкоштовна конференція з кібербезпеки в Україні\n• онлайн-курс Python для початківців з сертифікатом\n• хакатон зі штучного інтелекту у грудні";

// Стан «чекаю текст від користувача» (kind: search | sub): у БД (для webhook) + у пам'яті процесу (запасний варіант для локального бота)
type AwaitKind = "search" | "sub" | "ws" | `edit:${string}`;
const awaitingMem = new Map<string, { kind: AwaitKind; until: number }>();

async function setAwaiting(admin: DB, p: Profile, ws: string, kind: AwaitKind = "search") {
  await clearAwaiting(admin, p);
  awaitingMem.set(p.id, { kind, until: Date.now() + 10 * 60_000 });
  const { error } = await admin.from("tg_drafts").insert({
    profile_id: p.id, workspace_id: ws, payload: { _awaiting: kind },
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
  if (error) console.error("setAwaiting:", error.message);
}

async function clearAwaiting(admin: DB, p: Profile) {
  awaitingMem.delete(p.id);
  const { data } = await admin.from("tg_drafts").select("id, payload").eq("profile_id", p.id).order("created_at", { ascending: false }).limit(30);
  const ids = (data ?? []).filter((r: any) => r.payload?._awaiting).map((r: any) => r.id);
  if (ids.length) await admin.from("tg_drafts").delete().in("id", ids);
}

async function getAwaiting(admin: DB, p: Profile): Promise<AwaitKind | null> {
  const m = awaitingMem.get(p.id);
  if (m && m.until > Date.now()) return m.kind;
  const { data } = await admin.from("tg_drafts").select("payload").eq("profile_id", p.id)
    .gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(30);
  const hit = (data ?? []).find((r: any) => r.payload?._awaiting);
  return (hit?.payload?._awaiting as AwaitKind) ?? null;
}

// ---------- підписки на теми (тижневі добірки) ----------
const MAX_SUBS = 5;
const SUBS_SQL_HINT = "🔔 Підписки ще не налаштовані: виконай у Supabase → SQL Editor файл <code>supabase/subscriptions.sql</code> (є в проєкті), потім спробуй знову.";

async function subsView(admin: DB, p: Profile): Promise<View> {
  const { data, error } = await admin.from("search_subscriptions").select("id, query").eq("profile_id", p.id).order("created_at");
  if (error) return { text: SUBS_SQL_HINT, keyboard: rows(MENU_BTN) };
  const subs = data ?? [];
  const L = ["🔔 <b>Підписки на теми</b>", "Раз на тиждень я шукаю нові заходи за твоїми темами й надсилаю добірку з кнопкою «➕ Додати».", ""];
  if (subs.length) subs.forEach((s: any, i: number) => L.push(`${i + 1}. ${esc(trunc(s.query, 70))}`));
  else L.push("Поки підписок немає. Додай тему — і перша добірка прийде одразу.");
  return {
    text: L.join("\n"),
    keyboard: rows(
      ...subs.map((s: any, i: number) => [{ text: `🔎 ${i + 1} зараз`, callback_data: `sn:${s.id}` }, { text: `🗑 ${i + 1}`, callback_data: `sd:${s.id}` }]),
      [{ text: "➕ За темою", callback_data: "sb:t" }, { text: "✍️ Свій запит", callback_data: "sb:q" }],
      MENU_BTN,
    ),
  };
}

async function addSubscription(admin: DB, chatId: number, p: Profile, ws: string, query: string) {
  query = query.replace(/\s+/g, " ").trim();
  if (query.length < 3) return sendMessage(chatId, "Запит закороткий. Напиши тему, наприклад: <i>кібербезпека хакатони Україна</i>.", rows(MENU_BTN));
  const { count, error: cErr } = await admin.from("search_subscriptions").select("id", { count: "exact", head: true }).eq("profile_id", p.id);
  if (cErr) return sendMessage(chatId, SUBS_SQL_HINT, rows(MENU_BTN));
  if ((count ?? 0) >= MAX_SUBS) return sendMessage(chatId, `Можна мати до ${MAX_SUBS} підписок. Видали одну в 🔔 Підписки.`, rows([{ text: "🔔 Підписки", callback_data: "m:subs" }], MENU_BTN));

  const { data: sub, error } = await admin.from("search_subscriptions").insert({ profile_id: p.id, workspace_id: ws, query }).select("*").single();
  if (error || !sub) {
    if (/duplicate|unique/i.test(error?.message ?? "")) return sendMessage(chatId, "Така підписка вже є.", rows([{ text: "🔔 Підписки", callback_data: "m:subs" }], MENU_BTN));
    return sendMessage(chatId, `Не вдалося створити підписку: ${esc(error?.message ?? "")}`);
  }
  const wait: any = await sendMessage(chatId, `✅ Підписала на «${esc(trunc(query, 60))}». Шукаю першу добірку… (до хвилини)`);
  try {
    await withDeadline(sendDigestFor(admin, { ...sub, seen_urls: [] } as Sub, chatId, { manual: true, messageId: wait?.message_id }), 80_000, "пошук не завершився");
  } catch (e: any) {
    const quota = /\b429\b|quota/i.test(String(e?.message));
    await admin.from("search_subscriptions").update({ last_sent_at: null }).eq("id", sub.id); // спробуємо пізніше автоматично
    await sendMessage(chatId, quota
      ? "⏳ Підписку збережено, але зараз ліміт ШІ вичерпано — першу добірку надішлю трохи пізніше."
      : `Підписку збережено. Першу добірку зараз отримати не вдалося (${esc(String(e?.message ?? e).slice(0, 100))}) — спробую пізніше.`, rows(MENU_BTN));
  }
}

async function askSearch(admin: DB, chatId: number, p: Profile, ws: string | null) {
  if (!ws) return sendMessage(chatId, "У тебе лише перегляд — додавати заходи не можна.");
  await setAwaiting(admin, p, ws);
  return sendMessage(chatId, SEARCH_HELP + "\n\n✍️ <b>Напиши запит одним повідомленням.</b>", rows([{ text: "❌ Скасувати", callback_data: "fc" }], MENU_BTN));
}

async function askSub(admin: DB, chatId: number, p: Profile, ws: string | null) {
  if (!ws) return sendMessage(chatId, "У тебе лише перегляд — підписки недоступні.");
  await setAwaiting(admin, p, ws, "sub");
  return sendMessage(chatId, "🔔 <b>Нова підписка</b>\nНапиши тему або запит одним повідомленням, наприклад:\n• кібербезпека хакатони Україна\n• безкоштовні курси Python\n• AI конференції онлайн", rows([{ text: "❌ Скасувати", callback_data: "fc" }], MENU_BTN));
}

async function runSearch(admin: DB, chatId: number, p: Profile, ws: string, query: string) {
  const wait: any = await sendMessage(chatId, "🔎 Шукаю в інтернеті… (до хвилини)");
  const typingTimer = setInterval(() => void typing(chatId), 4000);
  setTimeout(() => clearInterval(typingTimer), 90_000);
  const reply = (t: string, kb?: Keyboard) => (wait?.message_id ? editMessage(chatId, wait.message_id, t, kb) : sendMessage(chatId, t, kb));
  try {
    const today = ymd(new Date());
    let items = await withDeadline(searchEventsAi(query, today), 75_000, "пошук не завершився за 75 с");
    // відкидаємо заходи, що вже минули
    items = items.filter((f) => !f.starts_at || f.starts_at.slice(0, 10) >= today).slice(0, 5);
    if (!items.length) {
      return reply("🤷 Не знайшла відповідних заходів. Спробуй переформулювати (тема, місто, формат, місяць).", rows([{ text: "🔄 Шукати інше", callback_data: "fn" }], MENU_BTN));
    }
    return deliverResults(admin, {
      chatId, profileId: p.id, ws, query, items, messageId: wait?.message_id,
      header: `🔎 <b>Знайшла для «${esc(trunc(query, 60))}»:</b>`,
      extraRow: (rowId) => [{ text: "🔄 Шукати інше", callback_data: "fn" }, { text: "🔔 Підписатись", callback_data: `sr:${rowId}` }],
    });
  } catch (e: any) {
    console.error("search failed", e);
    const msg = String(e?.message ?? e);
    if (/GEMINI_API_KEY|ANTHROPIC_API_KEY/.test(msg)) return reply("🔑 Не налаштований ШІ-ключ. Додай <code>GEMINI_API_KEY</code> у <code>.env.local</code> і перезапусти бота.");
    if (/\b429\b|quota|RESOURCE_EXHAUSTED/i.test(msg)) {
      return reply("⏳ Безкоштовний ліміт ШІ на зараз вичерпано. Зачекай кілька хвилин і спробуй ще раз (ліміти Gemini оновлюються щохвилини й щодоби).", rows([{ text: "🔄 Спробувати знову", callback_data: "fn" }], MENU_BTN));
    }
    if (/пошукова система/.test(msg)) {
      return reply("🌐 Не вдалося отримати результати пошуку з інтернету. Спробуй ще раз трохи пізніше або додай безкоштовний ключ <code>TAVILY_API_KEY</code> у <code>.env.local</code> (tavily.com).", rows([{ text: "🔄 Спробувати знову", callback_data: "fn" }], MENU_BTN));
    }
    return reply(`😕 Пошук зараз не вдався (${esc(msg.slice(0, 120))}). Спробуй ще раз за хвилину.`, rows([{ text: "🔄 Спробувати знову", callback_data: "fn" }], MENU_BTN));
  } finally {
    clearInterval(typingTimer);
  }
}

/** Єдина клавіатура чернетки: зберегти/скасувати, змінити, схожі, «до існуючого», «це новий». */
function draftKeyboard(id: string, d: Draft, o: { dups?: { id: string }[]; cands?: { id: string; title: string }[]; showNew?: boolean; save?: string } = {}): Keyboard {
  const rowsK: Keyboard = [
    [{ text: o.save ?? "✅ Зберегти", callback_data: `ok:${id}` }, { text: "❌ Скасувати", callback_data: `no:${id}` }],
    [{ text: "✏️ Змінити", callback_data: `ed:${id}` }],
  ];
  if (o.dups?.length) rowsK.push([{ text: "👁 Подивитись схожий", callback_data: `e:${o.dups[0].id}` }]);
  (o.cands ?? []).slice(0, 3).forEach((c, i) => rowsK.push([{ text: `📎 До: ${trunc(c.title, 40)}`, callback_data: `at:${id}:${i}` }]));
  if (o.showNew) rowsK.push([{ text: "➕ Це новий захід", callback_data: `new:${id}` }]);
  return rowsK;
}

const todayLocal = () => new Date().toLocaleDateString("en-CA", { timeZone: TZ });

async function applyEditFromBot(admin: DB, chatId: number, profile: Profile, draftId: string, text: string) {
  const { data: row } = await admin.from("tg_drafts").select("*").eq("id", draftId).eq("profile_id", profile.id).maybeSingle();
  if (!row || new Date(row.expires_at) < new Date()) return sendMessage(chatId, "⌛ Чернетка застаріла. Надішли захід ще раз.");
  const cur = DraftSchema.parse(row.payload);
  const today = todayLocal();
  let { draft, changes, unknown } = applyEditText(cur, text, today);
  let note = "";
  if (unknown.length) {
    try {
      const ai = await withDeadline(reviseDraftAi(draft, unknown.join("\n"), today), 40_000, "ШІ не відповів");
      draft = ai; changes.push("Змінено за твоїм описом (ШІ)"); unknown = [];
    } catch (e: any) {
      note = `\n\n🤔 Не зрозуміла: <i>${esc(unknown.join("; ").slice(0, 120))}</i>. Спробуй формат «дата 15.12 18:00».`;
    }
  }
  if (!changes.length) {
    await setAwaiting(admin, profile, row.workspace_id, `edit:${draftId}`);
    return sendMessage(chatId, "Нічого не змінилось." + note + "\n\n" + EDIT_HELP, [[{ text: "↩ Назад до чернетки", callback_data: `edb:${draftId}` }]]);
  }
  await admin.from("tg_drafts").update({ payload: draft, expires_at: new Date(Date.now() + 3600_000).toISOString() }).eq("id", draftId);
  const dups = draft.action === "create" ? await draftDups(admin, row.workspace_id, draft) : [];
  return sendMessage(chatId, `✏️ Змінено:\n• ${changes.map(esc).join("\n• ")}${note}\n\n` + renderDraft(draft, undefined, row.attachment?.name) + (dups.length ? "\n\n" + dupWarning(dups) : ""),
    draftKeyboard(draftId, draft, { dups, cands: row.attachment?.cands, showNew: draft.action === "update" }));
}

/** Знайдений варіант → стандартна чернетка «створити захід» з підтвердженням. */
async function foundToDraft(admin: DB, chatId: number, p: Profile, rowId: string, idx: number) {
  const { data: row } = await admin.from("tg_drafts").select("payload, workspace_id, expires_at").eq("id", rowId).eq("profile_id", p.id).maybeSingle();
  const f: Found | undefined = row?.payload?._results?.[idx];
  if (!row || !f || new Date(row.expires_at) < new Date()) return sendMessage(chatId, "⌛ Результати застаріли. Зроби новий пошук: /search");
  const editWs = await getEditableWorkspace(admin, p);
  if (!editWs) return sendMessage(chatId, "У тебе лише перегляд — додавати заходи не можна.");

  const toLocal = (v: string | null) => (v ? (v.length === 10 ? `${v}T00:00` : v.slice(0, 16)) : null);
  const draft = DraftSchema.parse({
    action: "create",
    confidence: 0.9,
    summary: "Знайдено через пошук. Перевір дату й умови на сторінці заходу.",
    fields: {
      title: f.title, description: f.description, type: f.type, status: "idea",
      starts_at: toLocal(f.starts_at), ends_at: toLocal(f.ends_at),
      is_online: f.is_online, location: f.location,
      url: f.url, registration_url: f.registration_url,
      notes: f.price ? `Вартість: ${f.price}` : null,
    },
  });
  const { data: d, error } = await admin.from("tg_drafts").insert({ profile_id: p.id, workspace_id: editWs, payload: draft }).select("id").single();
  if (error || !d) return sendMessage(chatId, `Не вдалося створити чернетку: ${esc(error?.message ?? "")}`);
  const dups = await draftDups(admin, editWs, draft);
  return sendMessage(chatId, renderDraft(draft) + (dups.length ? "\n\n" + dupWarning(dups) : ""), draftKeyboard(d.id, draft, { dups, save: "✅ Додати на сайт" }));
}

// ---------- розбір повідомлення ШІ ----------
async function handleContent(admin: DB, chatId: number, profile: Profile, m: any, text: string, opts: { fromVoice?: boolean } = {}) {
  // очікуємо запит для пошуку заходів (після «🔎 Знайти захід»)
  if (text && !m.photo && !m.document) {
    const kind = await getAwaiting(admin, profile);
    if (kind) {
      await clearAwaiting(admin, profile);
      if (kind.startsWith("edit:")) return applyEditFromBot(admin, chatId, profile, kind.slice(5), text);
      if (kind === "ws") return createSpaceFromBot(admin, chatId, profile, text);
      const wsId = await getEditableWorkspace(admin, profile);
      if (!wsId) return sendMessage(chatId, "У тебе лише перегляд — додавати заходи не можна.");
      if (kind === "sub") return addSubscription(admin, chatId, profile, wsId, text.slice(0, 200));
      return runSearch(admin, chatId, profile, wsId, text.slice(0, 300));
    }
  }
  // «знайди хакатон з ШІ» / «що на цьому тижні» — і голосом, і текстом, без кнопок
  if (text && !m.photo && !m.document) {
    const q = searchIntent(text);
    if (q !== null) {
      const wsId = await getEditableWorkspace(admin, profile);
      if (!wsId) return sendMessage(chatId, "У тебе лише перегляд — додавати заходи не можна.");
      return q ? runSearch(admin, chatId, profile, wsId, q.slice(0, 300)) : askSearch(admin, chatId, profile, wsId);
    }
    if (text.length < 80) {
      const hit = VOICE_CMDS.find(([re]) => re.test(text));
      if (hit) return handleCommand(admin, chatId, profile, hit[1]);
    }
  }
  if (text && !m.photo && !m.document) {
    const talk = smallTalk(text);
    if (talk === "hi") return sendMessage(chatId, "Привіт! 👋 Надішли мені захід (текстом, посиланням, фото афіші чи голосовим) — або обери розділ:", menuView().keyboard);
    if (talk === "thanks") return sendMessage(chatId, "Будь ласка! 🙂 Якщо треба щось додати чи знайти — я на місці.", rows(MENU_BTN));
    if (talk === "bye") return sendMessage(chatId, "До зустрічі! 👋 Нагадування про заходи я надішлю сам.");
    if (talk === "help") return sendMessage(chatId, HELP_ADD, rows(MENU_BTN));
  }
  const workspaceId = await getEditableWorkspace(admin, profile);
  if (!workspaceId) return sendMessage(chatId, "У тебе лише перегляд у всіх просторах — додавати заходи не можна.");

  let image: { mime: any; data: Buffer } | undefined;
  let pdf: Buffer | undefined;
  let attachment: { buffer: Buffer; name: string; mime: string } | null = null;

  try {
    if (m.photo?.length) {
      const buf = await downloadFile(m.photo[m.photo.length - 1].file_id);
      image = { mime: "image/jpeg", data: buf };
      attachment = { buffer: buf, name: `photo-${Date.now()}.jpg`, mime: "image/jpeg" };
    } else if (m.document) {
      const d = m.document;
      if ((d.file_size ?? 0) > MAX_FILE) return sendMessage(chatId, "Файл завеликий (ліміт Telegram для ботів — 20 МБ). Завантаж його на сайті.");
      const buf = await downloadFile(d.file_id);
      const mime: string = d.mime_type ?? "application/octet-stream";
      attachment = { buffer: buf, name: d.file_name ?? "file", mime };
      if (mime === "application/pdf") pdf = buf;
      else if (/^image\/(jpeg|png|webp|gif)$/.test(mime)) image = { mime: mime as any, data: buf };
    }
  } catch (e: any) {
    return sendMessage(chatId, `Не вдалося отримати файл: ${esc(e.message)}`);
  }

  if (!text && !attachment) return sendMessage(chatId, "Надішли текст, посилання, фото афіші чи файл — я розберу. Підказка: ➕ Додати захід.");

  // одразу даємо відгук: ШІ може думати до хвилини
  const multi = (await memberships(admin, profile)).length > 1;
  const where = multi ? ` Простір: ${esc((await wsName(admin, workspaceId)) ?? "")}.` : "";
  const wait: any = await sendMessage(chatId, `⏳ Розбираю повідомлення… (зазвичай до 20 с)${where}`);
  const typingTimer = setInterval(() => void typing(chatId), 4000);
  setTimeout(() => clearInterval(typingTimer), 90_000);
  const reply = (t: string, kb?: Keyboard) => (wait?.message_id ? editMessage(chatId, wait.message_id, t, kb) : sendMessage(chatId, t, kb));

  // чи користувач щойно натиснув «Дописати інформацію» до конкретного заходу
  const { data: recent } = await admin
    .from("tg_drafts").select("id, payload")
    .eq("profile_id", profile.id).eq("workspace_id", workspaceId)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false }).limit(30);
  const pend = (recent ?? []).find((r: any) => r.payload?._pending === true || r.payload?._pending === "true");
  const focus = pend ? { id: pend.payload.event_id as string, title: pend.payload.title as string } : undefined;

  const urls = extractUrls(text).slice(0, 3);
  const pages = (await Promise.all(urls.map(fetchPage))).filter((p): p is NonNullable<typeof p> => !!p);

  const [{ data: events }, { data: topics }] = await Promise.all([
    admin.from("events").select("id,title,starts_at,status,type").eq("workspace_id", workspaceId).order("starts_at", { ascending: false, nullsFirst: false }).limit(150),
    admin.from("topics").select("name").eq("workspace_id", workspaceId),
  ]);
  const known = [...(events ?? [])];
  if (focus && !known.some((e: any) => e.id === focus.id)) known.unshift({ id: focus.id, title: focus.title, starts_at: null, status: "registered", type: "other" });

  let draft: Draft;
  let aiNote = "";
  try {
    draft = await withDeadline(
      parseMessage({
        text, pages, image, pdf, focus,
        fileName: attachment?.name,
        events: known,
        topics: (topics ?? []).map((t: any) => t.name),
      }),
      55_000,
      "ШІ не відповів за 55 с",
    );
  } catch (e: any) {
    clearInterval(typingTimer);
    console.error("ai parse failed", e);
    const msg = String(e?.message ?? e);
    if (/GEMINI_API_KEY|ANTHROPIC_API_KEY/.test(msg)) {
      return reply("🔑 Не налаштований ШІ-ключ. Додай <code>GEMINI_API_KEY</code> у файл <code>.env.local</code> і перезапусти бота.");
    }
    // ШІ тимчасово недоступний — не блокуємо користувача: робимо просту чернетку без нього
    draft = fallbackDraft(text, pages, urls, focus);
    aiNote = `⚠️ <i>ШІ не відповів (${esc(msg.slice(0, 90))}), тому це проста чернетка без нього: назва й посилання зі сторінки. Збережи — решту дозаповниш на сайті.</i>`;
  }

  clearInterval(typingTimer);
  if (draft.action === "ignore") {
    if (!text && (image || pdf)) {
      return reply(`🤔 На цьому файлі я не побачила заходу чи сертифіката. ${esc(draft.summary)}\n\nНапиши назву й дату заходу текстом — і створимо його разом.`, rows(MENU_BTN));
    }
    if (wait?.message_id) await deleteMessage(chatId, wait.message_id).catch(() => {});
    return answerChat(admin, chatId, profile, text || "(без тексту)", draft.summary);
  }

  if (focus) {
    draft.action = "update";
    draft.target_event_id = focus.id;
    await admin.from("tg_drafts").delete().eq("id", pend!.id);
  } else if (draft.action === "create" && !draft.fields.url && urls[0] && pages[0]) {
    draft.fields.url = urls[0];
  }

  // вкладення тимчасово кладемо в Storage, щоб не тримати в пам'яті
  let att: any = null;
  if (attachment) {
    const tmp = `_tmp/${profile.id}/${crypto.randomUUID()}`;
    const { error } = await admin.storage.from("event-files").upload(tmp, attachment.buffer, { contentType: attachment.mime });
    if (!error) att = { tmp, name: attachment.name, mime: attachment.mime };
  }
  // сертифікат/файл без явного заходу → пропонуємо схожі наявні заходи
  if (att && !focus && draft.action === "create") {
    const cands = rankSimilar(known as any, { title: draft.fields.title, starts_at: draft.fields.starts_at }, 3);
    if (cands.length) att.cands = cands.map((c) => ({ id: c.id, title: c.title }));
  }

  const { data: row, error } = await admin
    .from("tg_drafts")
    .insert({ profile_id: profile.id, workspace_id: workspaceId, payload: draft, attachment: att })
    .select("id").single();
  if (error || !row) return reply(`Не вдалося зберегти чернетку: ${esc(error?.message ?? "невідома помилка")}`);

  const target = draft.action === "update" ? known.find((e: any) => e.id === draft.target_event_id) : null;
  const dups = draft.action === "create" ? await draftDups(admin, workspaceId, draft) : [];
  const candHint = att?.cands?.length ? "\n\n📎 <i>Схоже на файл до наявного заходу — можна прикріпити замість створення нового.</i>" : "";
  await reply((aiNote ? aiNote + "\n\n" : "") + renderDraft(draft, target?.title, att?.name) + (dups.length ? "\n\n" + dupWarning(dups) : "") + candHint,
    draftKeyboard(row.id, draft, { dups, cands: att?.cands, showNew: draft.action === "update" && !focus }));
}

function fallbackDraft(text: string, pages: { url: string; title: string; text: string }[], urls: string[], focus?: { id: string; title: string }): Draft {
  const page = pages[0];
  const firstLine = text.replace(/https?:\/\/\S+/g, "").split("\n").map((x) => x.trim()).find(Boolean) ?? "";
  if (focus) {
    return DraftSchema.parse({
      action: "update", target_event_id: focus.id, confidence: 0.3, summary: "Доповнення без ШІ",
      fields: { notes: text.replace(/https?:\/\/\S+/g, "").trim().slice(0, 500) || null },
      links: urls.map((u) => ({ kind: "other", url: u })),
    });
  }
  return DraftSchema.parse({
    action: "create", confidence: 0.3, summary: "Чернетка без ШІ",
    fields: {
      title: (page?.title || firstLine || "Без назви").slice(0, 150),
      url: page?.url ?? urls[0] ?? null,
      description: page?.text ? page.text.split("\n")[0].slice(0, 400) : null,
      status: "registered",
      type: "other",
    },
  });
}

/** Схожі заходи для чернетки; помилки перевірки ніколи не ламають додавання. */
async function draftDups(admin: DB, ws: string, d: Draft) {
  try {
    const f = d.fields;
    let starts: string | null = null;
    try { starts = f.starts_at ? zonedToIso(f.starts_at) : null; } catch { /* без дати */ }
    return await findDuplicates(admin, ws, { title: f.title, url: f.url, registration_url: f.registration_url, starts_at: starts });
  } catch {
    return [];
  }
}

function renderDraft(d: Draft, targetTitle?: string, fileName?: string): string {
  const f = d.fields;
  const L: string[] = [];
  L.push(d.action === "update" ? `🔄 <b>Доповнити:</b> ${esc(targetTitle ?? "")}` : "🆕 <b>Новий захід</b>");
  if (d.action === "update" && d.confidence < 0.6) L.push("⚠️ <i>Не певен, що це той самий захід — перевір.</i>");
  if (d.summary) L.push(`<i>${esc(d.summary)}</i>`);
  L.push("");
  const row = (k: string, v?: string | null) => v && L.push(`<b>${k}:</b> ${esc(v)}`);
  row("Назва", f.title);
  row("Тип", f.type && EVENT_TYPES[f.type]);
  row("Статус", f.status && STATUSES[f.status]);
  row("Роль", f.my_role && MY_ROLES[f.my_role]);
  row("Початок", f.starts_at?.replace("T", " "));
  row("Завершення", f.ends_at?.replace("T", " "));
  row("Дедлайн реєстрації", f.registration_deadline?.replace("T", " "));
  row("Місце", f.is_online ? "Онлайн" : f.location);
  row("Години", f.hours != null ? String(f.hours) : null);
  row("Результат", f.result);
  row("Теми", d.topics.join(", "));
  row("Посилання", f.url);
  row("Реєстрація", f.registration_url);
  row("Опубліковано", f.published_url);
  row("Диск", f.drive_url);
  d.links.forEach((l) => L.push(`<b>🔗 ${esc(l.title ?? LINK_KINDS[l.kind] ?? l.kind)}:</b> ${esc(l.url)}`));
  row("Нотатка", f.notes);
  if (fileName) L.push(`<b>📎 Файл:</b> ${esc(fileName)}${d.attachment_kind ? ` (${FILE_KINDS[d.attachment_kind]})` : ""}`);
  return L.join("\n");
}

// ---------- екрани (списки, картки, звіти) ----------
async function renderList(admin: DB, ws: string, page: number, topicId?: string): Promise<View> {
  const PAGE = 6;
  let q: any = admin
    .from("events")
    .select(`id,title,starts_at,status${topicId ? ",tf:event_topics!inner(topic_id)" : ""}`, { count: "exact" })
    .eq("workspace_id", ws);
  if (topicId) q = q.eq("tf.topic_id", topicId);
  const { data, count } = await q.order("starts_at", { ascending: false, nullsFirst: false }).range(page * PAGE, page * PAGE + PAGE - 1);

  let title = "🗂 <b>Мої заходи</b>";
  if (topicId) {
    const { data: t } = await admin.from("topics").select("name").eq("id", topicId).maybeSingle();
    title = `🏷 <b>${esc(t?.name ?? "Тема")}</b>`;
  }
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  if (!data?.length) return { text: `${title}\n\nПоки порожньо.`, keyboard: rows(MENU_BTN) };

  const prefix = topicId ? `t:${topicId}:` : "l:";
  const nav = [
    ...(page > 0 ? [{ text: "◀", callback_data: `${prefix}${page - 1}` }] : []),
    { text: `${page + 1}/${pages}`, callback_data: "noop" },
    ...(page + 1 < pages ? [{ text: "▶", callback_data: `${prefix}${page + 1}` }] : []),
  ];
  return {
    text: `${title} · ${total}\n\n` + data.map((e: any) => `${ICON[e.status] ?? "•"} <b>${esc(e.title)}</b>\n      ${fmtDateTime(e.starts_at, true)}`).join("\n\n"),
    keyboard: rows(
      ...data.map((e: any) => [{ text: `${ICON[e.status] ?? "•"} ${trunc(e.title, 40)}`, callback_data: `e:${e.id}` }]),
      pages > 1 ? nav : [],
      topicId ? [{ text: "🏷 Теми", callback_data: "m:topics" }, ...MENU_BTN] : MENU_BTN,
    ),
  };
}

async function renderWeek(admin: DB, ws: string): Promise<View> {
  const { data } = await admin
    .from("events").select("id,title,starts_at,status").eq("workspace_id", ws).neq("status", "cancelled")
    .gte("starts_at", new Date().toISOString())
    .lte("starts_at", new Date(`${addDays(ymd(new Date()), 8)}T00:00:00Z`).toISOString())
    .order("starts_at").limit(12);
  if (!data?.length) return { text: "📅 <b>Найближчі 7 днів</b>\n\nНічого не заплановано 🎉", keyboard: rows(MENU_BTN) };
  return {
    text: "📅 <b>Найближчі 7 днів</b>\n\n" + data.map((e: any) => `${ICON[e.status] ?? "•"} <b>${esc(e.title)}</b>\n      ${fmtDateTime(e.starts_at, true)}`).join("\n\n"),
    keyboard: rows(...data.map((e: any) => [{ text: `📌 ${trunc(e.title, 40)}`, callback_data: `e:${e.id}` }]), MENU_BTN),
  };
}

async function renderTopics(admin: DB, ws: string): Promise<View> {
  const { data } = await admin.from("topics").select("id,name").eq("workspace_id", ws).order("name");
  if (!data?.length) return { text: "🏷 Тем ще немає. Їх можна додати на сайті в Налаштуваннях.", keyboard: rows(MENU_BTN) };
  const btns = data.map((t: any) => ({ text: `🏷 ${trunc(t.name, 24)}`, callback_data: `t:${t.id}:0` }));
  const grid: any[][] = [];
  for (let i = 0; i < btns.length; i += 2) grid.push(btns.slice(i, i + 2));
  return { text: "🏷 <b>Заходи за темами</b>\nОбери тему:", keyboard: rows(...grid, MENU_BTN) };
}

const reportMenu = (): View => {
  const ym = currentYm();
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  const prev = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return {
    text: "📊 <b>Звіти</b>\nЗа який період?",
    keyboard: rows(
      [{ text: "📆 Цей місяць", callback_data: `r:${ym}` }, { text: "⏮ Минулий місяць", callback_data: `r:${prev}` }],
      [{ text: `🗓 ${y} рік`, callback_data: `r:y${y}` }],
      MENU_BTN,
    ),
  };
};

async function renderReport(admin: DB, ws: string, key: string): Promise<View> {
  const isYear = key.startsWith("y");
  const from = isYear ? `${key.slice(1)}-01-01` : monthBounds(key).from;
  const to = isYear ? `${key.slice(1)}-12-31` : monthBounds(key).to;
  const label = isYear ? `${key.slice(1)} рік` : key;

  const { data } = await admin
    .from("events").select("*, event_topics(topics(id,name,color)), event_files(id,kind)").eq("workspace_id", ws)
    .gte("starts_at", zonedToIso(`${from}T00:00`)).lte("starts_at", zonedToIso(`${to}T23:59`)).order("starts_at");
  const back = [{ text: "◀ Звіти", callback_data: "m:report" }, ...MENU_BTN];
  if (!data?.length) return { text: `📊 <b>Звіт ${label}</b>\n\nЗаходів за цей період немає.`, keyboard: rows(back) };

  const s = summarize(data as any);
  const lines = data.slice(0, 12).map((e: any) => `${ICON[e.status] ?? "•"} ${esc(trunc(e.title, 50))} — ${fmtDateTime(e.starts_at, true)}`);
  return {
    text: [
      `📊 <b>Звіт ${label}</b>`,
      `Заходів: <b>${s.total}</b> · годин: <b>${s.hours}</b> · сертифікатів: <b>${s.withCertificate}</b>`,
      "",
      "<b>За темами</b>",
      ...s.byTopic.map(([n, c]) => `• ${esc(n)}: ${c}`),
      "",
      "<b>Заходи</b>",
      ...lines,
      data.length > 12 ? `…і ще ${data.length - 12}` : "",
    ].filter((x) => x !== "").join("\n"),
    keyboard: rows(siteBtn("🌐 Повний звіт на сайті", `/reports?from=${from}&to=${to}`), back),
  };
}

async function renderEvent(admin: DB, ws: string, id: string): Promise<View | null> {
  const { data: e } = await admin
    .from("events").select("*, event_topics(topics(name)), event_files(id,kind), event_links(kind,title,url)")
    .eq("id", id).eq("workspace_id", ws).maybeSingle();
  if (!e) return null;

  const topics = (e.event_topics ?? []).map((x: any) => x.topics?.name).filter(Boolean);
  const files = e.event_files ?? [];
  const L: string[] = [`${ICON[e.status] ?? "📌"} <b>${esc(e.title)}</b>`];
  L.push(`<i>${STATUSES[e.status]} · ${EVENT_TYPES[e.type]} · ${MY_ROLES[e.my_role]}</i>`, "");
  if (e.starts_at) L.push(`📅 ${fmtDateTime(e.starts_at)}${e.ends_at ? ` — ${fmtDateTime(e.ends_at, true)}` : ""}`);
  if (e.registration_deadline) L.push(`⏰ Дедлайн реєстрації: ${fmtDateTime(e.registration_deadline)}`);
  if (e.is_online || e.location) L.push(`📍 ${e.is_online ? "Онлайн" : esc(e.location)}`);
  if (topics.length) L.push(`🏷 ${esc(topics.join(", "))}`);
  if (e.hours) L.push(`⏱ ${e.hours} год`);
  if (e.result) L.push(`🏆 ${esc(e.result)}`);
  L.push(`🎓 Сертифікатів: ${files.filter((f: any) => f.kind === "certificate").length} · 📂 Файлів: ${files.filter((f: any) => f.kind !== "certificate").length}`);
  if (e.description) L.push("", esc(trunc(e.description, 500)));
  const links = [
    e.url && ["🌐 Сторінка", e.url], e.registration_url && ["📝 Реєстрація", e.registration_url],
    e.drive_url && ["📁 Диск", e.drive_url], e.published_url && ["🏛 Опубліковано", e.published_url],
    ...(e.event_links ?? []).map((l: any) => [`🔗 ${l.title ?? LINK_KINDS[l.kind]}`, l.url]),
  ].filter(Boolean) as string[][];
  if (links.length) L.push("", ...links.map(([k, u]) => `${k}: ${esc(u)}`));

  const gcal = googleCalendarUrl(e);
  return {
    text: L.join("\n"),
    keyboard: rows(
      e.status === "completed"
        ? [{ text: "↩ Ще не завершено", callback_data: `s:${id}:registered` }]
        : [
            { text: "✅ Завершено", callback_data: `s:${id}:completed` },
            ...(["idea", "registered"].includes(e.status) ? [{ text: "🎟 Відвідано", callback_data: `s:${id}:attended` }] : []),
          ],
      [{ text: "✏️ Дописати інформацію", callback_data: `a:${id}` }, { text: "🗑 Видалити", callback_data: `x:${id}` }],
      gcal && safeUrl(gcal) ? [{ text: "📆 В Google Календар", url: gcal }] : [],
      siteBtn("🌐 Відкрити на сайті", `/events/${id}`),
      [{ text: "◀ До списку", callback_data: "l:0" }, ...MENU_BTN],
    ),
  };
}

// ---------- команди ----------
async function handleCommand(admin: DB, chatId: number, p: Profile, text: string) {
  const [cmdRaw, ...rest] = text.split(/\s+/);
  const cmd = cmdRaw.split("@")[0].toLowerCase();
  const arg = rest.join(" ").trim();
  const ws = await getWorkspace(admin, p);
  const show = async (v: View) => sendMessage(chatId, v.text, v.keyboard);

  if (cmd === "/start") {
    await sendMessage(
      chatId,
      "👋 <b>Привіт! Я EventLog-бот.</b>\nНадсилай мені заходи, курси, афіші й сертифікати — я додам усе на сайт. Кнопки внизу — швидкі розділи.",
      undefined,
      MAIN_KEYBOARD,
    );
    return show(menuView());
  }
  if (cmd === "/menu") return show(menuView(await wsName(admin, ws)));
  if (cmd === "/space") return show(await spaceView(admin, p));
  if (cmd === "/add") return sendMessage(chatId, HELP_ADD);
  if (cmd === "/subs") return show(await subsView(admin, p));
  if (cmd === "/trash") return show(await trashView(admin, p));
  if (cmd === "/search") {
    if (arg) {
      const wsId = await getEditableWorkspace(admin, p);
      if (!wsId) return sendMessage(chatId, "У тебе лише перегляд — додавати заходи не можна.");
      return runSearch(admin, chatId, p, wsId, arg.slice(0, 300));
    }
    return askSearch(admin, chatId, p, await getEditableWorkspace(admin, p));
  }
  if (cmd === "/help") {
    return sendMessage(chatId, HELP_ADD + "\n\n<b>Команди</b>\n/menu · /search (знайти захід) · /subs (підписки) · /trash (кошик) · /week · /list · /report · /find слово · /stats · /goal 100 · /deadlines · /done · /nocert · /portfolio · /space · /site · /ai (перевірка ШІ)");
  }
  if (cmd === "/site") {
    const u = APP() || "http://localhost:3000";
    return sendMessage(chatId, `🌐 Сайт: ${esc(u)}`, rows(siteBtn("🌐 Відкрити сайт", "/")));
  }
  if (cmd === "/ai") {
    await sendMessage(chatId, "🔧 Перевіряю ШІ (до 20 с)…");
    const lines = await diagnoseAi();
    return sendMessage(chatId, "<b>Діагностика ШІ</b>\n" + lines.map((l) => esc(l)).join("\n"));
  }
  if (!ws) return sendMessage(chatId, "Простір не знайдено.");

  if (cmd === "/stats") return show(await statsView(admin, ws, p.id));
  if (cmd === "/goal") return sendMessage(chatId, await setGoal(admin, p.id, arg));
  if (cmd === "/deadlines") return show(await deadlinesView(admin, ws));
  if (cmd === "/nocert") return show(await noCertView(admin, ws));
  if (cmd === "/done") return show(await doneView(admin, ws));
  if (cmd === "/portfolio") return show(await portfolioView(admin, p.id, APP()));
  if (cmd === "/week") return show(await renderWeek(admin, ws));
  if (cmd === "/list") return show(await renderList(admin, ws, 0));
  if (cmd === "/report") {
    if (/^\d{4}-\d{2}$/.test(arg)) return show(await renderReport(admin, ws, arg));
    return show(reportMenu());
  }
  if (cmd === "/find") {
    if (!arg) return sendMessage(chatId, "Напиши, що шукати: <code>/find python</code>");
    const s = arg.replace(/[,()%*\\]/g, " ");
    const { data } = await admin.from("events").select("id,title,starts_at,status").eq("workspace_id", ws)
      .or(`title.ilike.%${s}%,description.ilike.%${s}%,notes.ilike.%${s}%`).order("starts_at", { ascending: false }).limit(8);
    if (!data?.length) return sendMessage(chatId, "🔎 Нічого не знайдено.");
    return sendMessage(chatId, `🔎 <b>Знайдено: ${data.length}</b>`, rows(
      ...data.map((e: any) => [{ text: `${ICON[e.status] ?? "📌"} ${trunc(e.title, 40)}`, callback_data: `e:${e.id}` }]), MENU_BTN,
    ));
  }
  return unknownCommand(chatId, cmd);
}

// ---------- кнопки ----------
async function handleCallback(admin: DB, cb: any) {
  const chatId: number | undefined = cb.message?.chat?.id;
  const messageId: number | undefined = cb.message?.message_id;
  if (!chatId || !messageId) return answerCallback(cb.id);

  const data = String(cb.data ?? "");
  if (data === "noop") return answerCallback(cb.id);

  const profile = await getProfile(admin, chatId);
  if (!profile) {
    await answerCallback(cb.id, "Спершу підключи акаунт");
    return;
  }
  const [kind, a, b] = data.split(":");

  if (kind === "ok" || kind === "no" || kind === "new" || kind === "ed" || kind === "edb" || kind === "at") return draftCallback(admin, cb, profile, chatId, messageId, kind, a, b);

  const ws = await getWorkspace(admin, profile);
  if (!ws) return answerCallback(cb.id, "Простір не знайдено");
  await answerCallback(cb.id);
  const edit = (v: View) => editMessage(chatId, messageId, v.text, v.keyboard);

  if (kind === "m") {
    if (a === "menu") return edit(menuView(await wsName(admin, ws)));
    if (a === "space") return edit(await spaceView(admin, profile));
    if (a === "week") return edit(await renderWeek(admin, ws));
    if (a === "topics") return edit(await renderTopics(admin, ws));
    if (a === "report") return edit(reportMenu());
    if (a === "add") return edit({ text: HELP_ADD, keyboard: rows(MENU_BTN) });
    if (a === "subs") return edit(await subsView(admin, profile));
    if (a === "trash") return edit(await trashView(admin, profile));
    if (a === "stats") return edit(await statsView(admin, ws, profile.id));
    if (a === "deadlines") return edit(await deadlinesView(admin, ws));
    if (a === "nocert") return edit(await noCertView(admin, ws));
    if (a === "done") return edit(await doneView(admin, ws));
    if (a === "portfolio") return edit(await portfolioView(admin, profile.id, APP()));
    if (a === "find") return askSearch(admin, chatId, profile, await getEditableWorkspace(admin, profile));
    if (a === "help") return edit({ text: HELP_ADD + "\n\n<b>Команди</b>\n/menu · /search (знайти захід) · /subs (підписки) · /trash (кошик) · /week · /list · /report · /find слово · /stats · /goal 100 · /deadlines · /done · /nocert · /portfolio · /space · /site · /ai (перевірка ШІ)", keyboard: rows(MENU_BTN) });
  }
  if (kind === "w") {
    const target = data.slice(2);
    if (!(await memberships(admin, profile)).some((m: any) => m.workspace_id === target)) return;
    await admin.from("profiles").update({ default_workspace_id: target }).eq("id", profile.id);
    return edit(menuView(await wsName(admin, target)));
  }
  if (kind === "wn") {
    await setAwaiting(admin, profile, ws, "ws");
    return edit({ text: "➕ <b>Новий простір</b>\nНапиши назву (наприклад: «Команда хакатону»). До 60 символів.", keyboard: rows([{ text: "❌ Скасувати", callback_data: "m:space" }]) });
  }
  if (kind === "l") return edit(await renderList(admin, ws, Number(a) || 0));
  if (kind === "t") return edit(await renderList(admin, ws, Number(b) || 0, a));
  if (kind === "r") return edit(await renderReport(admin, ws, a));
  if (kind === "e") {
    const v = await renderEvent(admin, ws, a);
    return edit(v ?? { text: "Захід не знайдено (можливо, видалений).", keyboard: rows(MENU_BTN) });
  }
  if (kind === "sb") {
    if (a === "q") return askSub(admin, chatId, profile, await getEditableWorkspace(admin, profile));
    const wsId = await getEditableWorkspace(admin, profile);
    if (!wsId) return edit({ text: "У тебе лише перегляд.", keyboard: rows(MENU_BTN) });
    const { data: tps } = await admin.from("topics").select("id, name").eq("workspace_id", wsId).order("name");
    if (!tps?.length) return edit({ text: "Тем ще немає. Напиши свій запит.", keyboard: rows([{ text: "✍️ Свій запит", callback_data: "sb:q" }], MENU_BTN) });
    const btns = tps.map((t: any) => ({ text: trunc(t.name, 24), callback_data: `st:${t.id}` }));
    const grid: any[][] = [];
    for (let i = 0; i < btns.length; i += 2) grid.push(btns.slice(i, i + 2));
    return edit({ text: "🏷 <b>Обери тему для підписки</b>", keyboard: rows(...grid, [{ text: "✍️ Свій запит", callback_data: "sb:q" }], MENU_BTN) });
  }
  if (kind === "st") {
    const wsId = await getEditableWorkspace(admin, profile);
    const { data: t } = await admin.from("topics").select("name").eq("id", a).maybeSingle();
    if (!wsId || !t) return edit({ text: "Тему не знайдено.", keyboard: rows(MENU_BTN) });
    return addSubscription(admin, chatId, profile, wsId, `${t.name}: заходи, конференції, курси, хакатони в Україні та онлайн`);
  }
  if (kind === "sr") {
    const wsId = await getEditableWorkspace(admin, profile);
    const { data: r } = await admin.from("tg_drafts").select("payload").eq("id", a).eq("profile_id", profile.id).maybeSingle();
    const q = r?.payload?.query as string | undefined;
    if (!wsId || !q) return sendMessage(chatId, "⌛ Результати застаріли. Зроби новий пошук: /search");
    return addSubscription(admin, chatId, profile, wsId, q);
  }
  if (kind === "sn") {
    const { data: sub } = await admin.from("search_subscriptions").select("*").eq("id", a).eq("profile_id", profile.id).maybeSingle();
    if (!sub) return edit({ text: "Підписку не знайдено.", keyboard: rows(MENU_BTN) });
    const wait: any = await sendMessage(chatId, `🔎 Шукаю нове за «${esc(trunc(sub.query, 50))}»… (до хвилини)`);
    try {
      await withDeadline(sendDigestFor(admin, sub as Sub, chatId, { manual: true, messageId: wait?.message_id }), 80_000, "пошук не завершився");
    } catch (e: any) {
      const quota = /\b429\b|quota/i.test(String(e?.message));
      return editMessage(chatId, wait.message_id, quota ? "⏳ Ліміт ШІ на зараз вичерпано. Спробуй трохи пізніше." : `😕 Пошук не вдався (${esc(String(e?.message ?? e).slice(0, 100))}).`, rows(MENU_BTN));
    }
    return;
  }
  if (kind === "sd") {
    await admin.from("search_subscriptions").delete().eq("id", a).eq("profile_id", profile.id);
    return edit(await subsView(admin, profile));
  }
  if (kind === "cmd") return handleCommand(admin, chatId, profile, `/${a}`);
  if (kind === "vr") {
    const { data: r } = await admin.from("tg_drafts").select("payload, expires_at").eq("id", a).eq("profile_id", profile.id).maybeSingle();
    const f = r?.payload?._voice as VoiceFile | undefined;
    if (!r || !f || new Date(r.expires_at) < new Date()) return sendMessage(chatId, "⌛ Голосове застаріло. Надішли його ще раз.");
    return processVoice(admin, chatId, profile, f, a);
  }
  if (kind === "fn") return askSearch(admin, chatId, profile, await getEditableWorkspace(admin, profile));
  if (kind === "fc") {
    await clearAwaiting(admin, profile);
    return edit(menuView(await wsName(admin, ws)));
  }
  if (kind === "fa") return foundToDraft(admin, chatId, profile, a, Number(b));
  if (kind === "x") {
    return edit({
      text: `🗑 <b>Перенести захід у кошик?</b>\nЙого можна відновити протягом ${TRASH_DAYS} днів (🗑 Кошик у меню).`,
      keyboard: rows([{ text: "✅ Так, у кошик", callback_data: `xy:${a}` }, { text: "❌ Ні", callback_data: `e:${a}` }]),
    });
  }
  if (kind === "xy") {
    const editWs = await getEditableWorkspace(admin, profile);
    if (!editWs) return edit({ text: "Немає прав видаляти.", keyboard: rows(MENU_BTN) });
    try {
      const r = await trashEvent(admin, editWs, a, profile.id);
      return edit({ text: `🗑 У кошику: <b>${esc(r.title)}</b>\nВідновити можна протягом ${TRASH_DAYS} днів.`, keyboard: rows([{ text: "↩ Відновити", callback_data: `trr:${a}` }, { text: "🗑 Кошик", callback_data: "m:trash" }], [{ text: "🗂 До списку", callback_data: "l:0" }, ...MENU_BTN]) });
    } catch (e: any) {
      const msg = e?.message === TRASH_SQL_HINT ? esc(TRASH_SQL_HINT) : e?.message === "Захід не знайдено" ? "Захід уже видалено." : `Не вдалося: ${esc(e?.message ?? "")}`;
      return edit({ text: msg, keyboard: rows(MENU_BTN) });
    }
  }
  if (kind === "tr" || kind === "trr") {
    const editWs = await getEditableWorkspace(admin, profile);
    if (!editWs) return edit({ text: "Немає прав відновлювати.", keyboard: rows(MENU_BTN) });
    let trashId = a;
    if (kind === "trr") {
      const { data: t } = await admin.from("event_trash").select("id").eq("event_id", a).eq("workspace_id", editWs).maybeSingle();
      if (!t) return edit({ text: "Цього заходу вже нема в кошику.", keyboard: rows([{ text: "🗑 Кошик", callback_data: "m:trash" }], MENU_BTN) });
      trashId = t.id;
    }
    try {
      const r = await restoreEvent(admin, editWs, trashId, profile.id, admin);
      const v = await renderEvent(admin, editWs, r.eventId);
      return edit(v ?? { text: `↩ Відновлено: <b>${esc(r.title)}</b>`, keyboard: rows(MENU_BTN) });
    } catch (e: any) {
      return edit({ text: `Не вдалося відновити: ${esc(e?.message ?? "")}`, keyboard: rows([{ text: "🗑 Кошик", callback_data: "m:trash" }], MENU_BTN) });
    }
  }
  if (kind === "s") {
    const editWs = await getEditableWorkspace(admin, profile);
    if (!editWs || !["idea", "registered", "attended", "completed", "missed"].includes(b)) return edit({ text: "Немає прав змінювати.", keyboard: rows(MENU_BTN) });
    const { data: upd } = await admin.from("events").update({ status: b }).eq("id", a).eq("workspace_id", editWs).select("id");
    if (upd?.length) {
      await admin.from("event_updates").insert({ event_id: a, user_id: profile.id, source: "telegram", summary: `Статус: ${STATUSES[b]}` });
    }
    const v = await renderEvent(admin, editWs, a);
    return edit(v ?? { text: "Захід не знайдено.", keyboard: rows(MENU_BTN) });
  }
  if (kind === "a") {
    const editWs = await getEditableWorkspace(admin, profile);
    if (!editWs) return edit({ text: "У тебе лише перегляд — дописувати не можна.", keyboard: rows(MENU_BTN) });
    const { data: ev } = await admin.from("events").select("id,title").eq("id", a).eq("workspace_id", editWs).maybeSingle();
    if (!ev) return edit({ text: "Захід не знайдено.", keyboard: rows(MENU_BTN) });
    const { data: olds } = await admin.from("tg_drafts").select("id, payload").eq("profile_id", profile.id).order("created_at", { ascending: false }).limit(30);
    const oldIds = (olds ?? []).filter((r: any) => r.payload?._pending === true).map((r: any) => r.id);
    if (oldIds.length) await admin.from("tg_drafts").delete().in("id", oldIds);
    const { data: row } = await admin.from("tg_drafts").insert({
      profile_id: profile.id, workspace_id: editWs,
      payload: { _pending: true, event_id: ev.id, title: ev.title },
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    }).select("id").single();
    return edit({
      text: `✏️ Надішли текст, посилання чи файл — я допишу до заходу\n<b>${esc(ev.title)}</b>\n\n<i>Наприклад: сертифікат (PDF/фото), посилання на папку з фото, результат, нотатку.</i>`,
      keyboard: row ? [[{ text: "❌ Скасувати", callback_data: `no:${row.id}` }]] : rows(MENU_BTN),
    });
  }
}

async function draftCallback(admin: DB, cb: any, profile: Profile, chatId: number, messageId: number, action: string, id: string, arg?: string) {
  const { data: row } = await admin.from("tg_drafts").select("*").eq("id", id).eq("profile_id", profile.id).maybeSingle();
  if (!row || new Date(row.expires_at) < new Date()) {
    await answerCallback(cb.id, "Чернетка застаріла");
    return editMessage(chatId, messageId, "⌛ Чернетка застаріла. Надішли ще раз.");
  }
  const cleanupTmp = () => (row.attachment?.tmp ? admin.storage.from("event-files").remove([row.attachment.tmp]) : null);

  if (action === "no") {
    await cleanupTmp();
    await admin.from("tg_drafts").delete().eq("id", id);
    await answerCallback(cb.id, "Скасовано");
    return editMessage(chatId, messageId, "❌ Скасовано", rows(MENU_BTN));
  }

  const draft = DraftSchema.parse(row.payload);

  if (action === "new") {
    draft.action = "create";
    draft.target_event_id = null;
    await admin.from("tg_drafts").update({ payload: draft }).eq("id", id);
    await answerCallback(cb.id, "Буде створено як новий");
    return editMessage(chatId, messageId, renderDraft(draft, undefined, row.attachment?.name), draftKeyboard(id, draft, { cands: row.attachment?.cands }));
  }

  if (action === "ed") {
    await setAwaiting(admin, profile, row.workspace_id, `edit:${id}`);
    await answerCallback(cb.id);
    return sendMessage(chatId, EDIT_HELP, [[{ text: "↩ Назад до чернетки", callback_data: `edb:${id}` }]]);
  }
  if (action === "edb") {
    await clearAwaiting(admin, profile);
    await answerCallback(cb.id);
    return editMessage(chatId, messageId, renderDraft(draft, undefined, row.attachment?.name), draftKeyboard(id, draft, { cands: row.attachment?.cands, showNew: draft.action === "update" }));
  }
  if (action === "at") {
    const c = row.attachment?.cands?.[Number(arg)];
    if (!c) { await answerCallback(cb.id, "Варіант застарів"); return; }
    // до наявного заходу додаємо лише файл (+ години), щоб не перезаписати його назву й дати даними з сертифіката
    const upd = DraftSchema.parse({
      action: "update", target_event_id: c.id, confidence: 0.8, summary: "Файл до наявного заходу",
      fields: { hours: draft.fields.hours }, attachment_kind: draft.attachment_kind ?? "certificate",
    });
    await admin.from("tg_drafts").update({ payload: upd }).eq("id", id);
    await answerCallback(cb.id, "Прикріпимо до заходу");
    return editMessage(chatId, messageId, renderDraft(upd, c.title, row.attachment?.name), draftKeyboard(id, upd, { cands: row.attachment?.cands }).filter((r) => !r.some((b) => b.callback_data?.startsWith("ed:"))).concat([[{ text: "➕ Це новий захід", callback_data: `new:${id}` }]]));
  }

  // ok — повторна перевірка прав: роль могла змінитись
  const { data: mem } = await admin.from("workspace_members").select("role").eq("workspace_id", row.workspace_id).eq("user_id", profile.id).maybeSingle();
  if (!mem || mem.role === "viewer") {
    await answerCallback(cb.id, "Немає прав");
    return editMessage(chatId, messageId, "⛔ У тебе немає прав редагувати цей простір.");
  }

  // «забираємо» чернетку атомарно, щоб подвійний клік не створив дубль
  const { data: claimed } = await admin.from("tg_drafts").delete().eq("id", id).select("id");
  if (!claimed?.length) return answerCallback(cb.id);

  try {
    let attachment: { buffer: Buffer; name: string; mime: string } | null = null;
    if (row.attachment?.tmp) {
      const { data: blob } = await admin.storage.from("event-files").download(row.attachment.tmp);
      if (blob) attachment = { buffer: Buffer.from(await blob.arrayBuffer()), name: row.attachment.name, mime: row.attachment.mime };
    }
    const res = await applyDraft(admin, { userId: profile.id, workspaceId: row.workspace_id }, draft, attachment);
    await cleanupTmp();
    await answerCallback(cb.id, "Збережено");
    return editMessage(
      chatId, messageId,
      `✅ ${res.created ? "Створено" : "Оновлено"}: <b>${esc(res.title)}</b>\n\nПодивись на сайті у розділі «Заходи».`,
      rows([{ text: "📌 Відкрити тут", callback_data: `e:${res.eventId}` }], siteBtn("🌐 На сайті", `/events/${res.eventId}`), MENU_BTN),
    );
  } catch (e: any) {
    console.error("apply failed", e);
    await answerCallback(cb.id, "Помилка");
    return editMessage(chatId, messageId, `⚠️ Не вдалося зберегти: ${esc(e.message)}`);
  }
}

async function linkAccount(admin: DB, chatId: number, code: string) {
  const { data: p } = await admin.from("profiles").select("id").eq("telegram_link_code", code).gt("telegram_link_expires", new Date().toISOString()).maybeSingle();
  if (!p) {
    // чат може бути вже підключений — тоді код повторно вводити не треба
    if (await getProfile(admin, chatId)) {
      await sendMessage(chatId, "✅ Цей чат уже підключений до твого акаунта — повторно вводити код не потрібно. Просто надішли мені захід.", undefined, MAIN_KEYBOARD);
      return sendMessage(chatId, menuView().text, menuView().keyboard);
    }
  }
  if (!p) return sendMessage(chatId, "⏳ Цей код уже недійсний (діє 1 годину, використовується один раз).\n\nЗгенеруй новий: сайт → Налаштування → Telegram → «Підключити Telegram», потім одразу відкрий бота з цієї сторінки або надішли <code>/link КОД</code>.");
  await admin.from("profiles").update({ telegram_chat_id: null }).eq("telegram_chat_id", chatId);
  await admin.from("profiles").update({ telegram_chat_id: chatId, telegram_link_code: null, telegram_link_expires: null }).eq("id", p.id);
  await sendMessage(
    chatId,
    "✅ <b>Готово, акаунт підключено!</b>\nТепер надсилай мені заходи: текст, посилання, афішу чи сертифікат. Кнопки внизу — швидкі розділи.",
    undefined,
    MAIN_KEYBOARD,
  );
  return sendMessage(chatId, menuView().text, menuView().keyboard);
}
