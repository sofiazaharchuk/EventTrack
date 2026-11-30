// Пошук схожих заходів: те саме посилання або дуже схожа назва (з урахуванням дати).
import type { SupabaseClient } from "@supabase/supabase-js";
import { fmtDateTime } from "./time";

export type DupCandidate = { title?: string | null; url?: string | null; registration_url?: string | null; starts_at?: string | null };
export type Dup = { id: string; title: string; starts_at: string | null; reason: "link" | "title" };

const TRACKING = /^(utm_.*|fbclid|gclid|ref|source|mc_.*)$/i;

/** Канонічний вигляд адреси: без протоколу, www, хвостового «/» і трекінгових параметрів. Для «голих» доменів — null. */
export function normUrl(u?: string | null): string | null {
  if (!u) return null;
  try {
    const x = new URL(u.trim());
    if (!/^https?:$/.test(x.protocol)) return null;
    const host = x.hostname.replace(/^www\./i, "").toLowerCase();
    const path = x.pathname.replace(/\/+$/, "");
    const q = [...x.searchParams.entries()].filter(([k]) => !TRACKING.test(k)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("&");
    if (!path && !q) return null; // головна сторінка сайту — надто загальна, щоб вважати збігом
    return `${host}${path}${q ? "?" + q : ""}`;
  } catch {
    return null;
  }
}

const STOP = new Set(["the", "and", "for", "of", "on", "in", "to", "a", "та", "і", "й", "на", "до", "для", "по", "з", "із", "про", "від", "курс", "захід", "online", "онлайн"]);

export function titleTokens(t?: string | null): string[] {
  return (t ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((w) => w.length > 1 && !STOP.has(w));
}

/** Схожість назв: Jaccard або «одна назва майже повністю міститься в іншій». */
export function similarTitles(a?: string | null, b?: string | null): boolean {
  const A = new Set(titleTokens(a)), B = new Set(titleTokens(b));
  if (A.size < 2 || B.size < 2) return false;
  const inter = [...A].filter((w) => B.has(w)).length;
  const jac = inter / (A.size + B.size - inter);
  const contain = inter / Math.min(A.size, B.size);
  return jac >= 0.75 || (Math.min(A.size, B.size) >= 3 && contain >= 0.9);
}

const DAY = 86400_000;
const farApart = (a?: string | null, b?: string | null) => !!a && !!b && Math.abs(Date.parse(a) - Date.parse(b)) > 2 * DAY;

/** Чиста функція порівняння — зручно тестувати. */
export function matchDuplicates(existing: { id: string; title: string; url: string | null; registration_url: string | null; starts_at: string | null }[], c: DupCandidate, excludeId?: string): Dup[] {
  const links = [normUrl(c.url), normUrl(c.registration_url)].filter(Boolean) as string[];
  const out: Dup[] = [];
  for (const e of existing) {
    if (e.id === excludeId) continue;
    const eLinks = [normUrl(e.url), normUrl(e.registration_url)].filter(Boolean) as string[];
    if (links.some((l) => eLinks.includes(l))) out.push({ id: e.id, title: e.title, starts_at: e.starts_at, reason: "link" });
    else if (similarTitles(c.title, e.title) && !farApart(c.starts_at, e.starts_at)) out.push({ id: e.id, title: e.title, starts_at: e.starts_at, reason: "title" });
  }
  return out.sort((a, b) => (a.reason === b.reason ? 0 : a.reason === "link" ? -1 : 1)).slice(0, 3);
}

export async function findDuplicates(db: SupabaseClient, ws: string, c: DupCandidate, excludeId?: string): Promise<Dup[]> {
  if (!c.title && !c.url && !c.registration_url) return [];
  const { data } = await db
    .from("events").select("id,title,url,registration_url,starts_at").eq("workspace_id", ws)
    .order("created_at", { ascending: false }).limit(500);
  return matchDuplicates((data ?? []) as any, c, excludeId);
}

const h = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Текст-попередження для Telegram (HTML). */
export function dupWarning(d: Dup[]): string {
  if (!d.length) return "";
  const L = ["⚠️ <b>Схоже, такий захід уже є:</b>"];
  d.forEach((x) => L.push(`• ${h(x.title)}${x.starts_at ? ` (${fmtDateTime(x.starts_at, true)})` : ""} — ${x.reason === "link" ? "те саме посилання" : "схожа назва"}`));
  L.push("<i>Якщо це те саме — натисни «Скасувати» або «Дописати»; якщо інший — зберігай.</i>");
  return L.join("\n");
}

/** Найсхожіші наявні заходи для назви (напр. з сертифіката) — щоб запропонувати «додати файл до…». */
export function rankSimilar(
  events: { id: string; title: string; starts_at: string | null }[],
  c: { title?: string | null; starts_at?: string | null },
  n = 3,
): { id: string; title: string; starts_at: string | null; score: number }[] {
  const A = new Set(titleTokens(c.title));
  if (!A.size) return [];
  const out: { id: string; title: string; starts_at: string | null; score: number }[] = [];
  for (const e of events) {
    const B = new Set(titleTokens(e.title));
    if (!B.size) continue;
    const inter = [...A].filter((w) => B.has(w)).length;
    if (!inter) continue;
    let score = inter / Math.min(A.size, B.size);
    if (c.starts_at && e.starts_at && !farApart(c.starts_at, e.starts_at)) score += 0.15;
    if (score >= 0.4) out.push({ id: e.id, title: e.title, starts_at: e.starts_at, score });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, n);
}
