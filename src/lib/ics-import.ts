import { zonedToIso } from "./time";

export type IcsEvent = { title: string; description: string | null; location: string | null; url: string | null; starts_at: string | null; ends_at: string | null; allDay: boolean; recurring: boolean };

const validTz = (tz: string) => { try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; } };
const unescapeText = (v: string) => v.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1").trim();

function toIso(params: string, value: string): { iso: string | null; allDay: boolean } {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?)?(Z)?$/.exec(value.trim());
  if (!m) return { iso: null, allDay: false };
  const [, y, mo, d, h, mi, , z] = m;
  const allDay = h === undefined;
  if (z) return { iso: new Date(Date.UTC(+y, +mo - 1, +d, +(h ?? 0), +(mi ?? 0))).toISOString(), allDay };
  const local = `${y}-${mo}-${d}T${h ?? "00"}:${mi ?? "00"}`;
  const tzid = /TZID=([^;:]+)/i.exec(params)?.[1]?.replace(/^"|"$/g, "");
  try { return { iso: zonedToIso(local, tzid && validTz(tzid) ? tzid : undefined), allDay }; } catch { return { iso: null, allDay }; }
}

/** Розбирає .ics (iCalendar): назва, початок/кінець (з урахуванням TZID, UTC і подій на цілий день), місце, опис, посилання.
 *  Повторювані події (RRULE) імпортуються одним заходом — першим входженням. Скасовані події пропускаються. */
export function parseIcs(text: string): IcsEvent[] {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const out: IcsEvent[] = [];
  let cur: Record<string, { params: string; value: string }> | null = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^BEGIN:VEVENT$/i.test(line)) { cur = {}; continue; }
    if (/^END:VEVENT$/i.test(line)) {
      if (cur && cur.SUMMARY && !/CANCELLED/i.test(cur.STATUS?.value ?? "")) {
        const s = cur.DTSTART ? toIso(cur.DTSTART.params, cur.DTSTART.value) : { iso: null, allDay: false };
        const e = cur.DTEND && !s.allDay ? toIso(cur.DTEND.params, cur.DTEND.value) : { iso: null, allDay: false };
        const url = cur.URL?.value?.trim();
        out.push({
          title: unescapeText(cur.SUMMARY.value).slice(0, 200) || "Без назви",
          description: cur.DESCRIPTION ? unescapeText(cur.DESCRIPTION.value).slice(0, 2000) || null : null,
          location: cur.LOCATION ? unescapeText(cur.LOCATION.value).slice(0, 300) || null : null,
          url: url && /^https?:\/\//i.test(url) ? url : null,
          starts_at: s.iso, ends_at: e.iso, allDay: s.allDay, recurring: !!cur.RRULE,
        });
      }
      cur = null; continue;
    }
    if (!cur) continue;
    const m = /^([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(line);
    if (m) cur[m[1].toUpperCase()] = { params: m[2], value: m[3] };
  }
  return out;
}
