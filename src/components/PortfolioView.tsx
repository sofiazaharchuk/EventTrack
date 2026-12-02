import { EVENT_TYPES, MY_ROLES, safeUrl, type EventRow } from "@/lib/types";
import { fmtDate } from "@/lib/time";
import { summarize } from "@/lib/queries";
import { Icon } from "./Icon";

/** Портфоліо участі: лише завершені/відвідані заходи. Однаковий вигляд для приватної сторінки, публічного посилання й друку (PDF). */
export function PortfolioView({ events, title, subtitle, linkBase, footerUrl }: { events: EventRow[]; title: string; subtitle?: string; linkBase?: boolean; footerUrl?: string }) {
  const sm = summarize(events);
  const dates = events.map((e) => e.starts_at ?? e.ends_at ?? e.created_at).filter(Boolean).sort();
  const span = dates.length ? `${fmtDate(dates[0])} — ${fmtDate(dates[dates.length - 1])}` : "";
  return (
    <div className="portfolio">
      <header className="pf-head">
        <div className="pf-brand"><img src="/icons/favicon-64.png" alt="" width={22} height={22} /><span>EventLog</span></div>
        <h1>{title}</h1>
        {(subtitle || span) && <p className="muted">{[subtitle, span && `Заходи: ${span}`].filter(Boolean).join(" · ")}</p>}
        <div className="pf-stats">
          <div><b>{sm.total}</b><span>заходів</span></div>
          <div><b>{sm.hours}</b><span>годин навчання</span></div>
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
                <div className="pf-meta">
                  <span>{EVENT_TYPES[e.type] ?? e.type}</span>
                  <span>{MY_ROLES[e.my_role] ?? e.my_role}</span>
                  {e.hours ? <span>{e.hours} год</span> : null}
                  {cert ? <span className="pf-cert"><Icon n="award" s={13} /> сертифікат</span> : null}
                </div>
                {e.result && <div className="small pf-res">{e.result}</div>}
                {topics.length > 0 && <div className="pf-tags">{topics.map((t) => <span key={t}>{t}</span>)}</div>}
                {pub && <div className="small"><a href={pub} target="_blank" rel="noopener noreferrer">Публікація</a></div>}
                {linkBase && <div className="small noprint"><a href={`/events/${e.id}`}>Відкрити картку</a></div>}
              </div>
            </li>
          );
        })}
      </ol>
      <footer className="pf-foot">
        <span>Сформовано в EventLog · {fmtDate(new Date().toISOString())}</span>
        {footerUrl && <span>{footerUrl}</span>}
      </footer>
    </div>
  );
}
