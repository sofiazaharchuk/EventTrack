// Безкоштовний веб-пошук для «🔎 Знайти захід» — запасний варіант, коли Google-пошук у Gemini недоступний (ліміти).
// 1) Tavily (якщо задано TAVILY_API_KEY, безкоштовно ~1000 запитів/міс), 2) DuckDuckGo (без ключа).
export type WebHit = { title: string; url: string; content: string };

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ").trim();

async function tavily(query: string, max: number): Promise<WebHit[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({ query, max_results: max, search_depth: "basic" }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Tavily ${res.status}`);
  const json: any = await res.json();
  return (json.results ?? [])
    .filter((r: any) => /^https?:\/\//i.test(r.url ?? ""))
    .map((r: any) => ({ title: decode(String(r.title ?? "")), url: String(r.url), content: decode(String(r.content ?? "")).slice(0, 500) }));
}

async function duckduckgo(query: string): Promise<WebHit[]> {
  const res = await fetch("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": UA, "accept-language": "uk,en;q=0.8" },
    body: new URLSearchParams({ q: query }).toString(),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`DuckDuckGo ${res.status}`);
  const html = await res.text();

  const anchors = [...html.matchAll(/<a[^>]+class="[^"]*result__a[^"]*"[^>]*>/g)];
  const hits: WebHit[] = [];
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const start = a.index!;
    const end = i + 1 < anchors.length ? anchors[i + 1].index! : html.length;
    const block = html.slice(start, end);
    let href = block.match(/href="([^"]+)"/)?.[1] ?? "";
    href = href.replace(/&amp;/g, "&");
    const uddg = href.match(/[?&]uddg=([^&]+)/)?.[1];
    let url = uddg ? decodeURIComponent(uddg) : href.startsWith("//") ? `https:${href}` : href;
    if (!/^https?:\/\//i.test(url) || /duckduckgo\.com\/y\.js/.test(url)) continue;
    const title = decode(block.replace(/^<a[^>]*>/, "").split("</a>")[0]);
    const snippet = decode(block.match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? "");
    if (title) hits.push({ title, url, content: snippet.slice(0, 500) });
  }
  return hits;
}

/** Шукає в інтернеті; повертає до `max` унікальних результатів. */
export async function webSearch(query: string, max = 8): Promise<WebHit[]> {
  const queries = [`${query} реєстрація`, query];
  let all: WebHit[] = [];
  let err = "";

  if (process.env.TAVILY_API_KEY) {
    try {
      all = (await Promise.all(queries.map((q) => tavily(q, max)))).flat();
    } catch (e: any) {
      err = String(e?.message ?? e);
      console.error("[websearch] tavily:", err);
    }
  }
  if (!all.length) {
    const settled = await Promise.allSettled(queries.map(duckduckgo));
    for (const s of settled) {
      if (s.status === "fulfilled") all.push(...s.value);
      else err = String(s.reason?.message ?? s.reason);
    }
  }
  const seen = new Set<string>();
  const out = all.filter((h) => {
    const k = h.url.replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (!out.length) throw new Error(`пошукова система нічого не повернула${err ? ` (${err})` : ""}`);
  return out.slice(0, max);
}
