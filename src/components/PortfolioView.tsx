import { EVENT_TYPES, MY_ROLES, safeUrl, type EventRow } from "@/lib/types";
import { fmtDate } from "@/lib/time";
import { summarize } from "@/lib/queries";

/** Портфоліо участі: лише завершені/відвідані заходи. Однаковий вигляд для приватної сторінки й публічного посилання. */
export function PortfolioView({ events, title, subtitle, linkBase }: { events: EventRow[]; title: string; subtitle?: string; linkBase?: boolean }) {
  const sm = summarize(events);
  return (
    <div className="portfolio">
      <header className="pf-head">
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
        <div className="pf-stats">
          <div><b>{sm.total}</b><span>заходів</span></div>
          <div><b>{sm.hours}</b><span>годин</span></div>
          <div><b>{sm.withCertificate}</b><span>сертифікатів</span></div>
        </div>
      </header>
      {events.length === 0 && <p className="muted">Поки що немає завершених заходів.</p>}
      <ol className="pf-list">
        {events.map((e) => {
          const topics = (e.event_topics ?? []).map((t) => t.topics?.name).filter(Boolean) as string[];
          const pub = safeUrl(e.published_url);
          const cert = e.event_files?.some((f) => f.kind === "certificate");
          return (
            <li key={e.id} className="pf-item">
              <div className="pf-date">{fmtDate(e.starts_at ?? e.ends_at ?? e.created_at)}</div>
              <div className="pf-body">
                <div className="pf-title">{e.title}</div>
                <div className="small muted">
                  {EVENT_TYPES[e.type] ?? e.type} · {MY_ROLES[e.my_role] ?? e.my_role}
                  {e.hours ? ` · ${e.hours} год` : ""}
                  {cert ? " · 🎓 сертифікат" : ""}
                </div>
                {e.result && <div className="small">🏆 {e.result}</div>}
                {topics.length > 0 && <div className="small muted">{topics.map((t) => `#${t.replace(/\s+/g, "_")}`).join(" ")}</div>}
                {pub && <div className="small"><a href={pub} target="_blank" rel="noopener noreferrer">🏛 Публікація</a></div>}
                {linkBase && <div className="small noprint"><a href={`/events/${e.id}`}>Відкрити картку</a></div>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
