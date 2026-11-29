export const TZ = process.env.APP_TIMEZONE ?? "Europe/Kyiv";

function parts(date: Date, tz: string) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return { y: g("year"), mo: g("month"), d: g("day"), h: g("hour"), mi: g("minute"), s: g("second") };
}

function offsetMs(date: Date, tz: string) {
  const { y, mo, d, h, mi, s } = parts(date, tz);
  return Date.UTC(+y, +mo - 1, +d, +h, +mi, +s) - date.getTime();
}

/** "2026-12-14T18:00" (локальний час у TZ) → ISO UTC */
export function zonedToIso(local: string, tz = TZ): string {
  const asUtc = new Date(local.length === 16 ? `${local}:00Z` : `${local}Z`);
  return new Date(asUtc.getTime() - offsetMs(asUtc, tz)).toISOString();
}

/** ISO → значення для <input type="datetime-local"> */
export function isoToLocalInput(iso?: string | null, tz = TZ): string {
  if (!iso) return "";
  const { y, mo, d, h, mi } = parts(new Date(iso), tz);
  return `${y}-${mo}-${d}T${h}:${mi}`;
}

/** ISO → "YYYY-MM-DD" у TZ */
export function ymd(iso: string | Date, tz = TZ): string {
  const { y, mo, d } = parts(typeof iso === "string" ? new Date(iso) : iso, tz);
  return `${y}-${mo}-${d}`;
}

export function fmtDateTime(iso?: string | null, short = false): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("uk-UA", {
    timeZone: TZ,
    day: "numeric",
    month: short ? "short" : "long",
    ...(short ? {} : { year: "numeric" }),
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("uk-UA", {
    timeZone: TZ,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
}

/** "2026-11" → межі місяця у вигляді дат "YYYY-MM-DD" */
export function monthBounds(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

export function currentYm(): string {
  return ymd(new Date()).slice(0, 7);
}

export function addDays(dateStr: string, n: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
