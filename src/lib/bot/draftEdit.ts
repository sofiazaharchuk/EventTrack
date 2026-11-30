// Ручне виправлення чернетки в боті: «дата 15.12 18:00», «назва: …», «посилання https://…».
// Чиста функція без мережі — безпечно тестується. Статуси «Завершено/Відвідано» тут задати не можна (лише кнопкою).
import { DraftSchema, type Draft } from "../ai";
import { EVENT_TYPES, STATUSES, safeUrl } from "../types";

const MONTHS: Record<string, number> = {
  січня: 1, лютого: 2, березня: 3, квітня: 4, травня: 5, червня: 6, липня: 7, серпня: 8, вересня: 9, жовтня: 10, листопада: 11, грудня: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");
const validDate = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/** «2026-12-15T18:00» або null. today — "YYYY-MM-DD" у часовому поясі застосунку. */
export function parseLocalDateTime(raw: string, today: string): string | null {
  const s = raw.toLowerCase().replace(/\s+/g, " ").trim();
  const [ty, tm, td] = today.split("-").map(Number);
  let y: number | undefined, m: number | undefined, d: number | undefined, rest = s;

  let mt = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (mt) { y = +mt[1]; m = +mt[2]; d = +mt[3]; rest = s.replace(mt[0], " "); }
  else if ((mt = s.match(/(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?(?!\d)/)) && !/\d[:]\d/.test(mt[0])) {
    d = +mt[1]; m = +mt[2]; if (mt[3]) y = mt[3].length === 2 ? 2000 + +mt[3] : +mt[3];
    rest = s.replace(mt[0], " ");
  } else if ((mt = s.match(/(\d{1,2})\s+([а-яіїєґ]+)(?:\s+(\d{4}))?/)) && MONTHS[mt[2]]) {
    d = +mt[1]; m = MONTHS[mt[2]]; if (mt[3]) y = +mt[3];
    rest = s.replace(mt[0], " ");
  }
  if (!d || !m) return null;
  let hh = 0, mi = 0;
  const tmx = rest.match(/(?:^|\s|о\s?|t)(\d{1,2})[:.](\d{2})(?!\d)/) ?? rest.match(/\bо\s?(\d{1,2})\b/);
  if (tmx) { hh = +tmx[1]; mi = tmx[2] !== undefined && /^\d{2}$/.test(tmx[2]) ? +tmx[2] : 0; }
  if (hh > 23 || mi > 59) return null;

  if (y === undefined) {
    y = ty;
    // без року: якщо дата давно минула — мається на увазі наступний рік
    if (validDate(y, m, d) && Date.UTC(y, m - 1, d) < Date.UTC(ty, tm - 1, td) - 30 * 86400_000) y += 1;
  }
  if (!validDate(y, m, d)) return null;
  return `${y}-${pad(m)}-${pad(d)}T${pad(hh)}:${pad(mi)}`;
}

type Setter = (d: Draft, v: string, today: string) => string | null; // повертає опис зміни або null, якщо значення некоректне

const FIELDS: { keys: string[]; label: string; set: Setter }[] = [
  { keys: ["реєстрація до", "дедлайн реєстрації", "дедлайн", "deadline"], label: "Дедлайн реєстрації", set: (d, v, t) => { const x = parseLocalDateTime(v, t); if (!x) return null; d.fields.registration_deadline = x; return x.replace("T", " "); } },
  { keys: ["початок", "старт", "дата", "start", "date"], label: "Початок", set: (d, v, t) => { const x = parseLocalDateTime(v, t); if (!x) return null; d.fields.starts_at = x; return x.replace("T", " "); } },
  { keys: ["кінець", "завершення", "закінчення", "end"], label: "Завершення", set: (d, v, t) => { const x = parseLocalDateTime(v, t); if (!x) return null; d.fields.ends_at = x; return x.replace("T", " "); } },
  { keys: ["назва", "title", "name"], label: "Назва", set: (d, v) => { const x = v.trim().slice(0, 200); if (x.length < 2) return null; d.fields.title = x; return x; } },
  { keys: ["посилання на реєстрацію", "реєстрація", "registration"], label: "Реєстрація", set: (d, v) => { const u = safeUrl(v); if (!u) return null; d.fields.registration_url = u; return u; } },
  { keys: ["посилання", "сайт", "лінк", "url", "link"], label: "Посилання", set: (d, v) => { const u = safeUrl(v); if (!u) return null; d.fields.url = u; return u; } },
  { keys: ["місце", "локація", "адреса", "location"], label: "Місце", set: (d, v) => {
      const x = v.trim().slice(0, 200); if (!x) return null;
      if (/^онлайн$|^online$/i.test(x)) { d.fields.is_online = true; d.fields.location = null; return "Онлайн"; }
      d.fields.is_online = false; d.fields.location = x; return x;
    } },
  { keys: ["формат"], label: "Формат", set: (d, v) => {
      if (/онлайн|online/i.test(v)) { d.fields.is_online = true; return "Онлайн"; }
      if (/офлайн|offline|очно/i.test(v)) { d.fields.is_online = false; return "Офлайн"; }
      return null;
    } },
  { keys: ["опис", "description"], label: "Опис", set: (d, v) => { const x = v.trim().slice(0, 2000); if (!x) return null; d.fields.description = x; return x.slice(0, 60); } },
  { keys: ["нотатка", "нотатки", "примітка", "notes", "note"], label: "Нотатка", set: (d, v) => { const x = v.trim().slice(0, 2000); if (!x) return null; d.fields.notes = x; return x.slice(0, 60); } },
  { keys: ["теми", "тема", "topics", "topic"], label: "Теми", set: (d, v) => {
      const x = v.split(/[,;]/).map((s) => s.trim()).filter(Boolean).slice(0, 8);
      if (!x.length) return null; d.topics = x; return x.join(", ");
    } },
  { keys: ["тип", "type"], label: "Тип", set: (d, v) => {
      const q = v.trim().toLowerCase();
      const hit = Object.entries(EVENT_TYPES).find(([k, l]) => k === q || l.toLowerCase() === q || l.toLowerCase().startsWith(q.slice(0, 5)) && q.length >= 3);
      if (!hit) return null; d.fields.type = hit[0] as any; return hit[1];
    } },
  { keys: ["статус", "status"], label: "Статус", set: (d, v) => {
      const q = v.trim().toLowerCase();
      const hit = Object.entries(STATUSES).find(([k, l]) => k === q || l.toLowerCase() === q);
      // «Відвідано»/«Завершено» ставить лише користувачка кнопкою після заходу
      if (!hit || hit[0] === "attended" || hit[0] === "completed") return null;
      d.fields.status = hit[0] as any; return hit[1];
    } },
  { keys: ["години", "годин", "hours"], label: "Години", set: (d, v) => { const n = Number(v.replace(",", ".").match(/\d+(?:\.\d+)?/)?.[0]); if (!isFinite(n) || n <= 0 || n > 2000) return null; d.fields.hours = n; return String(n); } },
];

// довші ключі перевіряємо першими («реєстрація до» раніше за «реєстрація»)
const KEY_INDEX = FIELDS.flatMap((f) => f.keys.map((k) => ({ k, f }))).sort((a, b) => b.k.length - a.k.length);

export type EditResult = { draft: Draft; changes: string[]; unknown: string[] };

export function applyEditText(draft: Draft, text: string, today: string): EditResult {
  const d: Draft = DraftSchema.parse(JSON.parse(JSON.stringify(draft)));
  const changes: string[] = [], unknown: string[] = [];
  for (const raw of text.split(/\n|;/).map((x) => x.trim()).filter(Boolean)) {
    const low = raw.toLowerCase();
    const hit = KEY_INDEX.find(({ k }) => low.startsWith(k) && !/[а-яіїєґa-z0-9]/i.test(low.charAt(k.length)));
    if (hit) {
      const value = raw.slice(hit.k.length).replace(/^[\s:=\-–—]+/, "");
      const res = value ? hit.f.set(d, value, today) : null;
      if (res) changes.push(`${hit.f.label}: ${res}`); else unknown.push(raw);
      continue;
    }
    // рядок лише з датою — це початок
    const asDate = parseLocalDateTime(raw, today);
    if (asDate && raw.length <= 30) { d.fields.starts_at = asDate; changes.push(`Початок: ${asDate.replace("T", " ")}`); continue; }
    unknown.push(raw);
  }
  return { draft: DraftSchema.parse(d), changes, unknown };
}

export const EDIT_HELP =
  "✏️ <b>Що змінити?</b> Напиши одним повідомленням (можна кілька рядків):\n" +
  "• <code>дата 15.12 18:00</code> або <code>початок 15 грудня о 18:00</code>\n" +
  "• <code>кінець 16.12 20:00</code>\n" +
  "• <code>назва: Новий заголовок</code>\n" +
  "• <code>посилання: https://…</code> · <code>реєстрація: https://…</code>\n" +
  "• <code>місце: Київ</code> або <code>місце: онлайн</code>\n" +
  "• <code>теми: Python, Data</code> · <code>тип: курс</code>\n" +
  "• <code>дедлайн 10.12</code> · <code>години: 12</code> · <code>нотатка: …</code>\n" +
  "Або просто своїми словами — спробую зрозуміти.";
