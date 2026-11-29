import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { addDays, currentYm, monthBounds, ymd } from "@/lib/time";
import { queryEvents } from "@/lib/queries";
import { EventItem, Empty } from "@/components/ui";

const MONTHS = ["Січень","Лютий","Березень","Квітень","Травень","Червень","Липень","Серпень","Вересень","Жовтень","Листопад","Грудень"];

function shift(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const sp = await searchParams;
  const ym = /^\d{4}-\d{2}$/.test(sp.m ?? "") ? sp.m! : currentYm();
  const { supabase, workspace } = await getCtx();
  const { from, to } = monthBounds(ym);

  // сітка починається з понеділка
  const first = new Date(`${from}T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const gridStart = addDays(from, -lead);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));

  const events = await queryEvents(supabase, workspace.id, { from: gridStart, to: cells[41] }, { asc: true, slim: true });
  const byDay = new Map<string, typeof events>();
  events.forEach((e) => {
    const when = e.starts_at ?? e.ends_at;
    if (!when) return;
    const k = ymd(when);
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  });
  const today = ymd(new Date());
  const inMonth = events.filter((e) => { const w = e.starts_at ?? e.ends_at; return w && ymd(w).slice(0, 7) === ym; });
  const [y, m] = ym.split("-").map(Number);

  return (
    <>
      <div className="row between">
        <h1>{MONTHS[m - 1]} {y}</h1>
        <div className="row">
          <Link className="btn" href={`?m=${shift(ym, -1)}`}>←</Link>
          <Link className="btn" href="/calendar">Сьогодні</Link>
          <Link className="btn" href={`?m=${shift(ym, 1)}`}>→</Link>
        </div>
      </div>
      <div className="cal" style={{ marginTop: 12 }}>
        {["Пн","Вт","Ср","Чт","Пт","Сб","Нд"].map((d) => <div key={d} className="h">{d}</div>)}
        {cells.map((d) => (
          <div key={d} className={`d${d.slice(0, 7) !== ym ? " out" : ""}${d === today ? " today" : ""}`}>
            <div className="muted">{Number(d.slice(8))}</div>
            {(byDay.get(d) ?? []).slice(0, 3).map((e) => <Link key={e.id} href={`/events/${e.id}`}>{e.title}</Link>)}
            {(byDay.get(d)?.length ?? 0) > 3 && <div className="muted">+{byDay.get(d)!.length - 3}</div>}
          </div>
        ))}
      </div>
      <section className="card list agenda">
        <div className="sec"><h2>Заходи місяця</h2></div>
        {inMonth.length ? inMonth.map((e) => <EventItem key={e.id} e={e} />) : <Empty>У цьому місяці нічого немає</Empty>}
      </section>
      <p className="small muted" style={{ marginTop: 12 }}>
        Хочеш бачити це у своєму календарі? <Link href="/settings">Підключи підписку</Link> (Google / Apple / Outlook).
      </p>
    </>
  );
}
