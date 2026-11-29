import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { queryEvents, summarize, SLIM_SELECT } from "@/lib/queries";
import { currentYm, monthBounds } from "@/lib/time";
import { EventItem, Empty } from "@/components/ui";
import type { EventRow } from "@/lib/types";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteEvent, setEventStatus } from "../actions";

export default async function Home() {
  const { supabase, workspace, canEdit } = await getCtx();
  const now = new Date().toISOString();
  const { from, to } = monthBounds(currentYm());

  const live = ["cancelled", "missed"];
  const [upRes, pastRes, ideas, totalRes, month, staleRes] = await Promise.all([
    supabase.from("events").select(SLIM_SELECT).eq("workspace_id", workspace.id)
      .gte("starts_at", now).not("status", "in", `(${live.join(",")})`)
      .order("starts_at", { ascending: true }).limit(5),
    supabase.from("events").select(SLIM_SELECT).eq("workspace_id", workspace.id)
      .lt("starts_at", now).in("status", ["attended", "completed"])
      .order("starts_at", { ascending: false }).limit(25),
    queryEvents(supabase, workspace.id, { status: "idea" }, { asc: true, limit: 5, slim: true }),
    supabase.from("events").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id),
    queryEvents(supabase, workspace.id, { from, to }, { slim: true }),
    // минули заходи, які так і лишились «Зареєстровано» — треба відмітити результат або прибрати
    supabase.from("events").select(SLIM_SELECT).eq("workspace_id", workspace.id).eq("status", "registered")
      .or(`starts_at.lt.${now},and(starts_at.is.null,ends_at.lt.${now})`)
      .order("starts_at", { ascending: false, nullsFirst: false }).limit(8),
  ]);
  const stale = (staleRes.data ?? []) as unknown as EventRow[];

  const upcoming = (upRes.data ?? []) as unknown as EventRow[];
  const needCert = ((pastRes.data ?? []) as unknown as EventRow[])
    .filter((e) => !e.event_files?.some((f) => f.kind === "certificate"))
    .slice(0, 5);
  const totalCount = totalRes.count ?? 0;
  const sm = summarize(month);

  const stats = [
    { icon: "📅", cls: "ic-blue", n: sm.total, label: "заходів цього місяця" },
    { icon: "⏱", cls: "ic-violet", n: sm.hours, label: "годин цього місяця" },
    { icon: "🎓", cls: "ic-green", n: sm.withCertificate, label: "сертифікатів цього місяця" },
    { icon: "🗂", cls: "ic-amber", n: totalCount, label: "усього заходів" },
  ];

  return (
    <>
      <div className="hero">
        <h1>Привіт 👋</h1>
        <p>{workspace.name} · усього заходів: {totalCount}</p>
        <div className="row" style={{ gap: 8 }}>
          {canEdit && <Link className="btn" href="/events/new">+ Додати захід</Link>}
          <Link className="btn" href="/reports">📊 Звіт за період</Link>
        </div>
      </div>

      <div className="grid g3" style={{ marginBottom: 18 }}>
        {stats.map((s) => (
          <div className="card stat-card" key={s.label} style={{ marginBottom: 0 }}>
            <div className={`ic ${s.cls}`}>{s.icon}</div>
            <div>
              <div className="stat">{s.n}</div>
              <div className="muted small">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {canEdit && stale.length > 0 && (
        <section className="card list stale">
          <div className="sec"><h2>⏳ Минули — що з ними?</h2></div>
          <p className="small muted">Ці заходи вже відбулися, але статус «Зареєстровано». Відміть результат або прибери.</p>
          {stale.map((e) => (
            <div key={e.id} className="pastrow">
              <EventItem e={e} />
              <div className="row acts">
                <form action={setEventStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="completed" /><button className="btn sm primary">✅ Завершено</button></form>
                <form action={setEventStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="missed" /><button className="btn sm">⏭ Пропустила</button></form>
                <form action={deleteEvent}><input type="hidden" name="id" value={e.id} /><ConfirmButton className="btn sm danger" message="Перенести захід у кошик? Його можна відновити протягом 30 днів.">🗑 У кошик</ConfirmButton></form>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="grid g2">
        <section className="card list">
          <div className="sec"><h2>⏭ Найближчі</h2><Link href="/events" className="small">Усі →</Link></div>
          {upcoming.length ? upcoming.map((e) => <EventItem key={e.id} e={e} />) : <Empty>🎉 Нічого не заплановано</Empty>}
        </section>
        <section className="card list">
          <div className="sec"><h2>📎 Бракує сертифіката</h2></div>
          {needCert.length ? needCert.map((e) => <EventItem key={e.id} e={e} />) : <Empty>✨ Усе в порядку</Empty>}
        </section>
      </div>

      {ideas.length > 0 && (
        <section className="card list">
          <div className="sec"><h2>💡 Цікаво (ще не зареєстровано)</h2></div>
          {ideas.slice(0, 5).map((e) => <EventItem key={e.id} e={e} />)}
        </section>
      )}

      {sm.byTopic.length > 0 && (
        <section className="card">
          <h2>🏷 Теми цього місяця</h2>
          {sm.byTopic.map(([name, n]) => (
            <div key={name} style={{ marginBottom: 10 }}>
              <div className="row between small"><span>{name}</span><b>{n}</b></div>
              <div className="bar" style={{ width: `${(n / sm.total) * 100}%` }} />
            </div>
          ))}
        </section>
      )}

      <div className="notice small">
        💬 Швидше додавати заходи можна через Telegram-бота: <Link href="/settings">підключити</Link>.
      </div>
    </>
  );
}
