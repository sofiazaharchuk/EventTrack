import Link from "next/link";
import { EVENT_TYPES, STATUSES, safeUrl, type EventRow, type TopicLite } from "@/lib/types";
import { TZ, fmtDateTime } from "@/lib/time";
import { Icon } from "./Icon";

export function TopicChip({ t }: { t: TopicLite }) {
  return (
    <span className="chip dot" style={{ ["--c" as any]: t.color }}>
      {t.name}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${status}`}>{STATUSES[status] ?? status}</span>;
}

export function EventItem({ e }: { e: EventRow }) {
  const topics = (e.event_topics ?? []).map((x) => x.topics).filter(Boolean) as TopicLite[];
  const certs = e.event_files?.filter((f) => f.kind === "certificate").length ?? 0;
  const when = e.starts_at ?? e.ends_at;
  const d = when ? new Date(when) : null;
  const day = d ? new Intl.DateTimeFormat("uk-UA", { timeZone: TZ, day: "numeric" }).format(d) : "—";
  const mon = d ? new Intl.DateTimeFormat("uk-UA", { timeZone: TZ, month: "short" }).format(d) : "";
  return (
    <Link href={`/events/${e.id}`} className="item ev">
      <div className={`dt st-${e.status}`}>
        <b>{day}</b>
        <span>{mon || "без дати"}</span>
      </div>
      <div className="body">
        <div className="row between" style={{ flexWrap: "nowrap" }}>
          <strong>{e.title}</strong>
          <StatusBadge status={e.status} />
        </div>
        <div className="row small muted" style={{ marginTop: 4, gap: 8 }}>
          {d && <span>{e.starts_at ? "" : "до "}{fmtDateTime(when, true)}</span>}
          <span>· {EVENT_TYPES[e.type] ?? e.type}</span>
          {certs > 0 && <span className="certn">· <Icon n="award" s={13} /> {certs}</span>}
          {topics.map((t) => (
            <TopicChip key={t.id} t={t} />
          ))}
        </div>
      </div>
    </Link>
  );
}

/** Показує лише безпечні http(s)-посилання */
export function ExtLink({ href, children }: { href?: string | null; children: React.ReactNode }) {
  const u = safeUrl(href);
  if (!u) return null;
  return (
    <a className="xlink" href={u} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}
