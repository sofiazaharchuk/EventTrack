/**
 * Словник бота: розуміє, чого від нього хочуть, навіть якщо написано з помилками,
 * по-російськи, латинкою, змішано, голосом (з неточним розпізнаванням) чи «своїми словами».
 * Нічого не викликає сам — лише повертає намір (Intent); виконує його handler.ts.
 * Чиста логіка без залежностей, тому легко перевіряється.
 */

export type Intent =
  | { kind: "search"; topic: string }                       // знайти захід в інтернеті (topic "" → перепитати тему)
  | { kind: "cmd"; cmd: string; arg?: string }             // виконати команду бота
  | { kind: "site"; path: string; label: string }          // відкрити сторінку сайту
  | { kind: "hint"; topic: "add" | "edit" | "delete" | "remind" };

// ---------- нормалізація ----------
const LAT2CYR: Record<string, string> = { a: "а", e: "е", o: "о", p: "р", c: "с", x: "х", i: "і", y: "у", k: "к", m: "м", t: "т", h: "н", b: "в" };

/** Нижній регістр, російські літери → українські, лапки-апострофи геть, змішані латиниця+кирилиця → кирилиця. */
export function normWord(w: string): string {
  let t = w.toLowerCase().replace(/ё/g, "е").replace(/ы/g, "и").replace(/э/g, "е").replace(/ъ/g, "").replace(/[’'ʼ`´]/g, "");
  if (/[а-яіїєґ]/.test(t) && /[a-z]/.test(t)) t = t.replace(/[a-z]/g, (c) => LAT2CYR[c] ?? c);
  return t.replace(/[^\p{L}\p{N}]/gu, "");
}

/** Прибирає лапки, емодзі й розділові знаки на краях розпізнаного голосу. */
export function cleanSpoken(text: string): string {
  return text
    .replace(/^[\s«»"“”„'`*_\-–—.…,:;!?🎙🔎]+/u, "")
    .replace(/[\s«»"“”„'`*_]+$/u, "")
    .replace(/(?<![\p{L}])no(?![\p{L}])(?=\s+(?:AI|ai|ШІ|python|Python|кібер\p{L}*|IT|ІТ))/gu, "по");
}

type Tok = { raw: string; n: string };
function tokenize(text: string): Tok[] {
  return cleanSpoken(text).split(/\s+/).map((raw) => ({ raw: raw.replace(/^[«»"“”„'(]+|[«»"“”„'),.!?…:;]+$/gu, ""), n: normWord(raw) })).filter((t) => t.n.length > 0);
}

// ---------- нечіткий збіг ----------
function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const tol = (n: number, extra = 0) => (n <= 4 ? 0 : n <= 7 ? 1 : 2) + (n >= 5 ? extra : 0);

/** Слово починається з основи (з допуском на 1–2 помилки для довших основ: «хакатан» ≈ «хакатон»). */
function hit(tok: string, stem: string, extra = 0): boolean {
  const n = stem.length;
  if (tok.length < n - 1) return false;
  if (tok.startsWith(stem)) return true;
  return lev(tok.slice(0, n), stem) <= tol(n, extra);
}
const anyHit = (toks: Tok[], stems: string[], extra = 0) => toks.some((t) => stems.some((s) => hit(t.n, s, extra)));
const idxHit = (toks: Tok[], stems: string[]) => toks.findIndex((t) => stems.some((s) => hit(t.n, s)));

// ---------- словники ----------
const FIND_STEMS = ["знайд", "найд", "знайт", "найти", "пошук", "поиск", "поищ", "шука", "шукат", "ищи", "відшук", "підбер", "підібр", "подбер", "порад", "порекоменд", "підкаж", "search", "find", "підшук"];
const FIND_PHRASES = /^(?:а |ну |то |так )?(?:є якісь|є якийсь|є щось|чи є|що є|які є|де є|де знайти|де шукати|куди піти|куди сходити|де вчитись|де вчитися|де навчатись|де навчатися|хочу піти на|хочу піти в|хочу на|хочу взяти участь|мене цікавить|мене цікавлять|цікавить|цікавлять|шукаю|я шукаю|мені потрібен|мені потрібна|мені потрібні|мені треба|є що-небудь|є щось цікаве|що цікавого)\s*/u;

const EVENT_STEMS = [
  "захід", "заход", "подія", "події", "поді", "курс", "хакатон", "гакатон", "хекатон", "hackathon", "hackaton", "hack", "конференц", "conference", "вебінар", "webinar", "семінар", "seminar",
  "олімпіад", "olympiad", "воркшоп", "workshop", "мітап", "митап", "meetup", "event", "bootcamp", "буткемп", "саміт", "summit", "форум", "forum", "змагання", "соревнован", "конкурс", "contest",
  "competition", "інтенсив", "стажуван", "стажувальн", "інтернатур", "internship", "школ", "лекці", "тренінг", "тренинг", "ctf", "грант", "стипенді", "ярмарок", "хакатони", "навчання", "навчан", "програма стаж",
];
const OWN_STEMS = ["мій", "мої", "моє", "моя", "моїх", "мене", "мною", "збережен", "додан", "додавал", "додав", "вже є", "вписан", "своїх", "власн"];
const FILLER_STEMS = ["мені", "якийсь", "якісь", "якусь", "якесь", "якийнебудь", "будьякий", "такий", "такі", "такого", "цей", "ці", "будь", "який", "яка", "які", "мої", "нам", "ще", "щось", "десь", "ласка", "пожалуйста", "будьласка", "мені", "хочу", "треба", "можеш", "можете", "допоможи", "допоможіть", "будь-ласка"];
const LEAD_STEMS = ["привіт", "слухай", "слухайте", "ну", "то", "а", "так", "гей", "хей", "бот", "будь", "ласка", "будьласка", "можеш", "можете", "допоможи", "допоможіть", "хочу", "треба", "потрібно", "мені", "будеш", "зможеш", "скажи", "підкажи"];
const PREP = new Set(["на", "по", "з", "із", "про", "для", "в", "у", "і", "та", "about", "on", "in", "for", "of", "the", "a", "до", "від", "щодо", "зі", "по-"]);

const PAST_REPORT = /(зареєструва[лв]|брала участь|брав участь|відвіда[лв]|пройшла|пройшов|закінчила|закінчив|отримала|отримав|виграла|виграв|була на|був на|виступила|виступав|відмітил\p{L}*|відзначил\p{L}*|участь|участі)/u;
const URL_RE = /https?:\/\/|www\./i;

const MONTHS: Array<[string, number]> = [["січ", 1], ["лют", 2], ["берез", 3], ["квіт", 4], ["трав", 5], ["черв", 6], ["лип", 7], ["серп", 8], ["верес", 9], ["жовт", 10], ["листопад", 11], ["груд", 12], ["январ", 1], ["феврал", 2], ["март", 3], ["апрел", 4], ["июн", 6], ["июл", 7], ["август", 8], ["сентябр", 9], ["октябр", 10], ["ноябр", 11], ["декабр", 12]];

function nowKyiv(): { y: number; m: number } {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit" }).format(new Date()).split("-");
  return { y: Number(p[0]), m: Number(p[1]) };
}

/** «звіт за листопад» → 2026-11 (майбутній місяць без року — це минулий рік); «за цей місяць» → поточний; інакше null. */
function reportMonth(toks: Tok[], now = nowKyiv()): string | null {
  const yr = toks.map((t) => /^20\d\d$/.test(t.n) ? Number(t.n) : 0).find(Boolean);
  const mo = MONTHS.find(([s]) => toks.some((t) => t.n.startsWith(s)));
  let y = yr || now.y, m = 0;
  if (mo) { m = mo[1]; if (!yr && m > now.m) y -= 1; }
  else if (toks.some((t) => hit(t.n, "цей") || hit(t.n, "поточн") || hit(t.n, "місяц"))) m = now.m;
  else if (toks.some((t) => hit(t.n, "минул"))) { m = now.m === 1 ? 12 : now.m - 1; if (now.m === 1) y -= 1; }
  return m ? `${y}-${String(m).padStart(2, "0")}` : null;
}

// ---------- пошук заходів ----------
function searchIntent(text: string): Intent | null {
  if (URL_RE.test(text)) return null;
  const toks = tokenize(text);
  if (!toks.length || toks.length > 24) return null;
  const joined = toks.map((t) => t.n).join(" ");
  if (PAST_REPORT.test(joined) && !FIND_STEMS.some((s) => toks.slice(0, 3).some((t) => hit(t.n, s)))) return null;

  // 1) дієслово пошуку в перших словах («можеш мені знайти…», «пошукай-но…»)
  let cut = -1;
  const lead = toks.slice(0, 6);
  const vi = lead.findIndex((t) => FIND_STEMS.some((s) => hit(t.n, s)));
  if (vi >= 0) {
    // все до дієслова має бути «вступом» (привіт, слухай, можеш…)
    if (toks.slice(0, vi).every((t) => LEAD_STEMS.some((s) => hit(t.n, s)))) cut = vi + 1;
  }
  // 2) розмовні фрази: «чи є якісь…», «які є…», «куди піти…», «хочу піти на…»
  if (cut < 0) {
    const m = FIND_PHRASES.exec(joined);
    if (m) { cut = m[0].trim().split(/\s+/).length; }
  }
  if (cut < 0) return null;

  const restToks = toks.slice(cut);
  const hasEvent = anyHit(toks, EVENT_STEMS);
  if (!hasEvent) return null;

  // «знайди мій захід про python» → пошук серед власних заходів, а не в інтернеті
  const own = restToks.some((t) => OWN_STEMS.some((s) => hit(t.n, s)));
  let topicToks = restToks.filter((t) => !FILLER_STEMS.some((s) => t.n === s || (s.length >= 5 && hit(t.n, s))) && !(own && OWN_STEMS.some((s) => hit(t.n, s))));
  while (topicToks.length && PREP.has(topicToks[0].n)) topicToks.shift();
  const topic = topicToks.map((t) => t.raw).join(" ").replace(/\s+/g, " ").trim();
  const rest = topicToks.filter((t) => !PREP.has(t.n) && !EVENT_STEMS.some((s) => hit(t.n, s))).map((t) => t.n).join("");

  if (own) {
    const arg = topicToks.filter((t) => !PREP.has(t.n) && !EVENT_STEMS.some((s) => hit(t.n, s))).map((t) => t.raw).join(" ");
    return arg.length >= 2 ? { kind: "cmd", cmd: "/find", arg } : { kind: "cmd", cmd: "/list" };
  }
  return { kind: "search", topic: rest.length >= 2 ? topic : "" };
}

/** Сумісність зі старим кодом: тема пошуку, "" (тема не названа) або null. */
export function searchTopic(text: string): string | null {
  const it = searchIntent(text);
  return it && it.kind === "search" ? it.topic : null;
}

// ---------- решта намірів ----------
const S = {
  report: ["звіт", "звит", "report", "підсумк", "итог"],
  goal: ["ціль", "цель", "goal", "мета"],
  subs: ["підписк", "підписа", "розсилк", "дайджест", "digest", "стеж", "підпис"],
  trash: ["кошик", "корзин", "видален", "відновит", "відновл", "восстанов", "trash"],
  space: ["простір", "простор", "спільн", "workspace"],
  portfolio: ["портфолі", "portfolio", "резюме", "cv"],
  cert: ["сертифік", "сертифик", "certificate", "диплом"],
  noWord: ["нема", "немає", "нету", "без", "відсутн", "забул", "бракує", "недодан", "незавантаж", "ще не", "не маю", "не додан", "не завантаж", "не вистачає"],
  stats: ["статистик", "stats", "прогрес", "підрахуй", "порахуй", "результат", "рейтинг", "досягн", "успіх", "успех"],
  howMany: ["скільк", "сколько", "кільк"],
  units: ["годин", "часов", "заход", "курс", "сертифік", "набрал", "маю", "зроби", "пройш", "відвід"],
  deadlines: ["дедлайн", "deadline", "термін", "терміно", "горить", "горят", "кінцев", "реєстрац", "реестрац"],
  untilWhen: ["колі", "закінч", "кінець", "кінц", "встигн", "встигат", "закрива", "прийом"],
  week: ["тижн", "тижд", "недел", "week", "розклад", "сьогодні", "сегодн", "завтра", "найближч", "ближч", "скоро", "планах", "плани", "далі", "agenda", "графік"],
  done: ["минул", "пройден", "відвідан", "завершен", "done", "архів", "прошл", "закінчен"],
  list: ["список", "перелік", "list", "каталог", "реєстр"],
  all: ["всі", "усі", "все", "всіх", "усіх", "мої", "моїх", "мій", "моє"],
  calendar: ["календар", "calendar", "ics", "гугл"],
  site: ["сайт", "website", "веб", "site", "посилан", "вебсайт", "застосун", "додаток", "app"],
  menu: ["меню", "menu", "головн", "старт", "start", "початок", "назад", "розділ"],
  help: ["допомог", "помощ", "help", "інструкц", "команди", "команд", "вмієш", "вмієте", "можеш робити", "як користув", "як працю"],
  add: ["дода", "додай", "додат", "створ", "запиш", "записат", "занес", "внес", "зареєструй", "зареєструват", "збережи", "зберегт", "add", "новий", "нову", "створю", "хочу додат", "хочу записат", "додам"],
  edit: ["змін", "виправ", "онов", "редагу", "перенес", "поправ", "перепиш", "edit", "доповн", "допиш", "допис", "уточн"],
  del: ["видал", "прибер", "скасу", "вилуч", "delete", "стер", "забер", "remove"],
  remind: ["нагада", "remind", "сповіст", "сповіщ", "нотифік", "попередь", "попередж", "не забуд"],
};

/** Загальна сигналізація: чи схоже повідомлення на звичайне «додай мій захід» (є дати/цифри/довгий текст). */
function looksLikeEventContent(toks: Tok[], text: string): boolean {
  if (URL_RE.test(text)) return true;
  if (toks.length > 10) return true;
  return PAST_REPORT.test(toks.map((t) => t.n).join(" "));
}

/** Головна функція: що від бота хочуть? null → це не команда (розбираємо як захід або відповідає ШІ). */
export function detectIntent(rawText: string, now = nowKyiv()): Intent | null {
  const text = cleanSpoken(rawText.trim());
  if (!text || text.startsWith("/")) return null;

  const s = searchIntent(text);
  if (s) return s;

  const toks = tokenize(text);
  if (!toks.length || looksLikeEventContent(toks, text)) return null;
  const n = toks.length;
  const has = (k: keyof typeof S, extra = 0) => anyHit(toks, S[k], extra);
  const hasDigit = toks.some((t) => /\d/.test(t.n));

  // звіт: «звіт за листопад»
  if (has("report")) {
    const ym = reportMonth(toks, now);
    return ym ? { kind: "cmd", cmd: "/report", arg: ym } : { kind: "cmd", cmd: "/report" };
  }
  // ціль: «постав ціль 120 годин»
  if (has("goal") && n <= 8) {
    const num = toks.map((t) => t.n).find((x) => /^\d{1,4}$/.test(x));
    if (/(прибер|видал|скинь|скас)/.test(toks.map((t) => t.n).join(" "))) return { kind: "cmd", cmd: "/goal", arg: "off" };
    return num ? { kind: "cmd", cmd: "/goal", arg: num } : { kind: "cmd", cmd: "/stats" };
  }
  if (n > 8) return null;

  if (has("subs")) return { kind: "cmd", cmd: "/subs" };
  if (has("trash")) return { kind: "cmd", cmd: "/trash" };
  if (has("portfolio")) return { kind: "cmd", cmd: "/portfolio" };
  if (has("cert") && has("noWord")) return { kind: "cmd", cmd: "/nocert" };
  if (has("cert") && n <= 3 && !has("add")) return { kind: "cmd", cmd: "/nocert" };
  if (has("stats") || (has("howMany") && has("units"))) return { kind: "cmd", cmd: "/stats" };
  if (has("deadlines") || (has("untilWhen") && anyHit(toks, ["реєстр", "реестр", "захід", "подач"]))) return { kind: "cmd", cmd: "/deadlines" };
  if (has("space") && !has("add")) return { kind: "cmd", cmd: "/space" };
  if (has("calendar")) return { kind: "site", path: "/calendar", label: "📅 Відкрити календар" };

  if (has("remind")) return { kind: "hint", topic: "remind" };
  if (has("del") && !hasDigit) return { kind: "hint", topic: "delete" };
  if (has("edit") && !hasDigit && !has("add")) return { kind: "hint", topic: "edit" };

  if (has("week")) return { kind: "cmd", cmd: "/week" };
  if (has("done") && !has("add")) return { kind: "cmd", cmd: "/done" };
  if (has("list") || (has("all") && anyHit(toks, EVENT_STEMS))) {
    // «мої заходи про безпеку» → пошук серед власних заходів
    const pi = toks.findIndex((t) => ["про", "по", "щодо", "з", "із"].includes(t.n));
    const arg = pi >= 0 ? toks.slice(pi + 1).map((t) => t.raw).join(" ") : "";
    return arg.length >= 3 ? { kind: "cmd", cmd: "/find", arg } : { kind: "cmd", cmd: "/list" };
  }
  if (has("site")) return { kind: "cmd", cmd: "/site" };
  if (has("help")) return { kind: "cmd", cmd: "/help" };
  if (has("menu")) return { kind: "cmd", cmd: "/menu" };

  // «додай захід» / «новий захід» без подробиць — підказка, як додати
  if (has("add") && n <= 4 && !hasDigit) return { kind: "hint", topic: "add" };
  return null;
}

// ---------- прості розмови без ШІ ----------
export type Talk = "hi" | "thanks" | "help" | "bye" | "how" | "who" | "sorry" | "ok" | null;

export function smallTalk(text: string): Talk {
  const t = cleanSpoken(text).toLowerCase().replace(/ё/g, "е").replace(/[!.?,…)(🙂😊👋❤️🙏😁😄😉👍]+/gu, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 48) return null;
  if (/^(привіт|привет|вітаю|доброго ранку|добрий ранок|добрий день|добрий вечір|доброго вечора|доброї ночі|хай|хей|гей|hello|hi|hey|йо|здоров|слава україні|здрастуй|здравствуй|добрий|салют|прівіт)( .*)?$/u.test(t)) return "hi";
  if (/^(як справи|як ти|як життя|як настрій|що нового|що робиш|ти тут|ти живий|ти працюєш|ти онлайн|алло|ау|є хто|ти тут\?)( .*)?$/u.test(t)) return "how";
  if (/^(хто ти|ти хто|що ти за бот|ти бот|ти людина|ти шi|ти ші|як тебе звати|як тебе звуть|як тебе кличуть)( .*)?$/u.test(t)) return "who";
  if (/^(дякую|дяка|дякуємо|спасибі|спасибо|дуже дякую|щиро дякую|thanks|thank you|thx|супер|класно|круто|ок|окей|ok|okay|добре|ясно|зрозуміло|чудово|гарно|відмінно|найс|nice|топ|молодець|ти молодець|ти супер)( .*)?$/u.test(t)) return t.startsWith("ок") || t.startsWith("ok") || /^(добре|ясно|зрозуміло)/.test(t) ? "ok" : "thanks";
  if (/^(вибач|пробач|sorry|перепрошую|ой|упс|помилилась|помилився|я помилилась|я помилився)( .*)?$/u.test(t)) return "sorry";
  if (/^(допомога|допоможи|help|що ти вмієш|що ти можеш|що вмієш|що можеш|як тобою користуватись|як користуватись|як користуватися|як це працює|інструкція|команди|що тут можна|що тут робити|з чого почати|з чого почать|навіщо ти|для чого ти)( .*)?$/u.test(t)) return "help";
  if (/^(па|пока|бувай|до побачення|до зустрічі|на добраніч|па-па|bye|на зв'язку|гарного дня|гарного вечора)( .*)?$/u.test(t)) return "bye";
  return null;
}

// ---------- підказки «може, ти мала на увазі…» ----------
const SUGGEST: Array<{ cmd: string; label: string; stems: string[] }> = [
  { cmd: "week", label: "🗓 Тиждень", stems: S.week },
  { cmd: "deadlines", label: "⏰ Дедлайни", stems: S.deadlines },
  { cmd: "stats", label: "📊 Статистика", stems: [...S.stats, ...S.howMany] },
  { cmd: "list", label: "🗂 Мої заходи", stems: [...S.list, ...EVENT_STEMS] },
  { cmd: "nocert", label: "📜 Без сертифіката", stems: S.cert },
  { cmd: "done", label: "✅ Минулі", stems: S.done },
  { cmd: "portfolio", label: "🎓 Портфоліо", stems: S.portfolio },
  { cmd: "report", label: "📈 Звіт", stems: S.report },
  { cmd: "search", label: "🔎 Знайти захід", stems: FIND_STEMS },
  { cmd: "subs", label: "🔔 Підписки", stems: S.subs },
  { cmd: "trash", label: "🗑 Кошик", stems: S.trash },
  { cmd: "site", label: "🌐 Сайт", stems: [...S.site, ...S.calendar] },
];

/** Для повідомлень, яких ми не зрозуміли: до 3 найближчих за словником розділів (з більшим допуском на помилки). */
export function suggestIntents(text: string, max = 3): Array<{ cmd: string; label: string }> {
  const toks = tokenize(text);
  return SUGGEST.map((x) => ({ x, score: toks.filter((t) => x.stems.some((s) => hit(t.n, s, 1))).length })).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).slice(0, max).map((r) => ({ cmd: r.x.cmd, label: r.x.label }));
}
