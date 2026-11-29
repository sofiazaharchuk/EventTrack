import { TZ } from "./time";

export type IcsEvent = {
  id: string;
  title: string;
  description?: string | null;
  location?: string | null;
  url?: string | null;
  status: string;
  starts_at: string | null;
  ends_at?: string | null;
  registration_deadline?: string | null;
};

const esc = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Складання рядків за RFC 5545 (75 октетів) */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 73) {
    let n = 73;
    while (Buffer.byteLength(rest.slice(0, n)) > 73) n--;
    out.push(rest.slice(0, n));
    rest = " " + rest.slice(n);
  }
  out.push(rest);
  return out.join("\r\n");
}

function endOf(e: IcsEvent): Date {
  const start = new Date(e.starts_at!);
  const end = e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 3600_000);
  return end > start ? end : new Date(start.getTime() + 3600_000);
}

function alarm(trigger: string, text: string) {
  return ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(text)}`, `TRIGGER:${trigger}`, "END:VALARM"];
}

function vevent(e: IcsEvent, stamp: string): string[] {
  const lines = ["BEGIN:VEVENT", `UID:${e.id}@eventlog`, `DTSTAMP:${stamp}`];
  lines.push(`DTSTART:${utc(new Date(e.starts_at!))}`, `DTEND:${utc(endOf(e))}`);
  lines.push(`SUMMARY:${esc(e.title)}`);
  if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
  if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
  if (e.url) lines.push(`URL:${e.url}`);
  lines.push(`STATUS:${e.status === "cancelled" ? "CANCELLED" : e.status === "idea" ? "TENTATIVE" : "CONFIRMED"}`);
  lines.push(...alarm("-P1D", `Завтра: ${e.title}`), ...alarm("-PT1H", `Через годину: ${e.title}`));
  lines.push("END:VEVENT");
  return lines;
}

function deadlineEvent(e: IcsEvent, stamp: string): string[] {
  const at = new Date(e.registration_deadline!);
  return [
    "BEGIN:VEVENT",
    `UID:${e.id}-deadline@eventlog`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${utc(at)}`,
    `DTEND:${utc(new Date(at.getTime() + 15 * 60_000))}`,
    `SUMMARY:${esc(`⏰ Дедлайн реєстрації: ${e.title}`)}`,
    ...(e.url ? [`URL:${e.url}`] : []),
    ...alarm("-P1D", `Завтра дедлайн реєстрації: ${e.title}`),
    "END:VEVENT",
  ];
}

export function buildIcs(events: IcsEvent[], calName = "EventLog"): string {
  const stamp = utc(new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//EventLog//UK",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(calName)}`,
    `X-WR-TIMEZONE:${TZ}`,
  ];
  for (const e of events) {
    if (e.starts_at) lines.push(...vevent(e, stamp));
    if (e.registration_deadline && e.status === "idea") lines.push(...deadlineEvent(e, stamp));
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** Готове посилання «Додати в Google Calendar» */
export function googleCalendarUrl(e: IcsEvent): string | null {
  if (!e.starts_at) return null;
  const start = new Date(e.starts_at);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.title,
    dates: `${utc(start)}/${utc(endOf(e))}`,
    ctz: TZ,
  });
  const details = [e.description, e.url].filter(Boolean).join("\n\n");
  if (details) params.set("details", details);
  if (e.location) params.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
