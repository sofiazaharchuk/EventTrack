import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export type PageInfo = { url: string; title: string; text: string };

const URL_RE = /https?:\/\/[^\s<>"')]+/gi;
export const extractUrls = (text: string) => [...new Set(text.match(URL_RE) ?? [])];

function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 6) {
    const l = ip.toLowerCase();
    return l === "::1" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80") || l.startsWith("::ffff:127.") || l === "::";
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 || a === 127 || a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

async function assertPublic(u: URL) {
  if (!/^https?:$/.test(u.protocol)) throw new Error("bad protocol");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("private host");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("private address");
}

const meta = (html: string, key: string) => {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`, "i");
  return html.match(re)?.[1]?.trim() ?? "";
};

/**
 * Безпечно (best-effort) завантажує публічну сторінку й повертає заголовок + текст.
 * Блокує локальні/приватні адреси, перевіряє кожен редирект. Увага: захист від DNS-rebinding неповний.
 */
export async function fetchPage(rawUrl: string): Promise<PageInfo | null> {
  try {
    let u = new URL(rawUrl);
    for (let hop = 0; hop < 4; hop++) {
      await assertPublic(u);
      const res = await fetch(u, {
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
        headers: { "user-agent": "EventLogBot/1.0", accept: "text/html,*/*;q=0.5" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        u = new URL(res.headers.get("location")!, u);
        continue;
      }
      if (!res.ok) return null;
      const type = res.headers.get("content-type") ?? "";
      if (!/text\/html|text\/plain|application\/xhtml/.test(type)) return null;
      const html = (await res.text()).slice(0, 400_000);
      const title = meta(html, "og:title") || html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() || "";
      const desc = meta(html, "og:description") || meta(html, "description");
      const body = html
        .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return { url: u.toString(), title, text: `${desc}\n${body}`.slice(0, 6000) };
    }
    return null;
  } catch {
    return null;
  }
}
