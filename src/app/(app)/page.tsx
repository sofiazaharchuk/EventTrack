import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { queryEvents, summarize, SLIM_SELECT } from "@/lib/queries";
import { currentYm, monthBounds, ymd, fmtDateTime } from "@/lib/time";
import { EventItem, Empty } from "@/components/ui";
import type { EventRow } from "@/lib/types";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteEvent, setEventStatus } from "../actions";
import { Icon } from "@/components/Icon";
import { Onboarding } from "@/components/Onboarding";

export default async function Home() {
  const { supabase, workspace, canEdit, user } = await getCtx();
  const now = new Date().toISOString();
  const { from, to } = monthBounds(currentYm());

  const live = ["cancelled", "missed"];
  const nowD = new Date();
  const sixAgo = new Date(nowD.getFullYear(), nowD.getMonth() - 5, 1);
  const histFrom = new Date(Math.min(sixAgo.getTime(), new Date(nowD.getFullYear(), 0, 1).getTime())).toISOString();
  const [upRes, pastRes, ideas, totalRes, month, staleRes, histRes, profRes] = await Promise.all([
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
    supabase.from("events").select("starts_at,ends_at,created_at,hours").eq("workspace_id", workspace.id).in("status", ["attended", "completed"])
      .or(`starts_at.gte.${histFrom},and(starts_at.is.null,created_at.gte.${histFrom})`).limit(2000),
    supabase.from("profiles").select("goal_hours, telegram_chat_id, display_name").eq("id", user.id).maybeSingle(),
  ]);
  const hourNow = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Kyiv" }).format(nowD)) % 24;
  const greet = hourNow < 5 ? "Доброї ночі" : hourNow < 12 ? "Доброго ранку" : hourNow < 18 ? "Добрий день" : "Добрий вечір";
  const dn = (profRes.data as any)?.display_name as string | undefined;
  const who = dn && dn !== (user.email ?? "").split("@")[0] ? dn : undefined; // ім'я лише якщо воно не просто частина пошти
  const goal: number | null = (profRes.data as any)?.goal_hours ?? null;
  const hasTg = !!(profRes.data as any)?.telegram_chat_id;
  // дата заходу: початок → кінець → створення (як у звітах), щоб заходи без дати теж потрапляли в графік
  const hist = ((histRes.data ?? []) as { starts_at: string | null; ends_at: string | null; created_at: string; hours: number | null }[])
    .map((h) => ({ starts_at: (h.starts_at ?? h.ends_at ?? h.created_at) as string, hours: h.hours }));
  const yearHours = hist.filter((h) => new Date(h.starts_at).getFullYear() === nowD.getFullYear()).reduce((a, h) => a + (Number(h.hours) || 0), 0);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(nowD.getFullYear(), nowD.getMonth() - 5 + i, 1);
    const n = hist.filter((h) => { const x = new Date(h.starts_at); return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth(); }).length;
    return { label: new Intl.DateTimeFormat("uk-UA", { month: "short" }).format(d), n };
  });
  const maxM = Math.max(1, ...months.map((m) => m.n));
  const stale = (staleRes.data ?? []) as unknown as EventRow[];

  const upcoming = (upRes.data ?? []) as unknown as EventRow[];
  const needCert = ((pastRes.data ?? []) as unknown as EventRow[])
    .filter((e) => !e.event_files?.some((f) => f.kind === "certificate"))
    .slice(0, 5);
  const totalCount = totalRes.count ?? 0;
  const sm = summarize(month);

  // найближчий захід і відлік у календарних днях (за київським часом)
  const next = upcoming.find((e) => e.starts_at);
  const dayDiff = next?.starts_at ? Math.round((Date.parse(ymd(next.starts_at) + "T00:00:00Z") - Date.parse(ymd(nowD) + "T00:00:00Z")) / 86_400_000) : null;
  const plural = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "день" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "дні" : "днів");
  const countdown = dayDiff === null ? "" : dayDiff <= 0 ? "сьогодні" : dayDiff === 1 ? "завтра" : `через ${dayDiff} ${plural(dayDiff)}`;

  const stats = [
    { icon: "cal", cls: "ic-blue", n: sm.total, label: "заходів цього місяця" },
    { icon: "clock", cls: "ic-violet", n: sm.hours, label: "годин цього місяця" },
    { icon: "award", cls: "ic-green", n: sm.withCertificate, label: "сертифікатів цього місяця" },
    { icon: "folder", cls: "ic-amber", n: totalCount, label: "усього заходів" },
  ];

  return (
    <>
      <div className="hero hero-split">
        <div className="hero-main">
          <h1>{greet}{who ? `, ${who}` : ""}</h1>
          <p>{workspace.name} · усього заходів: {totalCount}</p>
          <div className="row" style={{ gap: 8 }}>
            {canEdit && <Link className="btn" href="/events/new"><Icon n="plus" s={16} /> Додати захід</Link>}
            <Link className="btn" href="/reports"><Icon n="chart" s={16} /> Звіт за період</Link>
          </div>
        </div>
        {next && (
          <Link href={`/events/${next.id}`} className="nextup">
            <span className="nu-k">Найближчий захід</span>
            <b className="nu-t">{next.title}</b>
            <span className="nu-d">{fmtDateTime(next.starts_at)}{next.is_online ? " · онлайн" : next.location ? ` · ${next.location}` : ""}</span>
            <span className="nu-c">{countdown}</span>
          </Link>
        )}
      </div>

      <div className="grid g3" style={{ marginBottom: 18 }}>
        {stats.map((s) => (
          <div className="card stat-card" key={s.label} style={{ marginBottom: 0 }}>
            <div className={`ic ${s.cls}`}><Icon n={s.icon} s={20} /></div>
            <div>
              <div className="stat">{s.n}</div>
              <div className="muted small">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      {canEdit && (
        <Onboarding steps={[
          { done: totalCount > 0, icon: "plus", title: "Додай перший захід", text: "Вручну, з посилання через ШІ або просто перешли його боту.", href: "/events/new", cta: "Додати" },
          { done: hasTg, icon: "bot", title: "Підключи Telegram-бота", text: "Додавання голосом і текстом та нагадування про дедлайни.", href: "/settings#telegram", cta: "Підключити" },
          { done: !!goal, icon: "target", title: "Постав ціль на рік", text: "Годин навчання на рік. Прогрес буде на головній.", href: "/settings#goals", cta: "Поставити" },
          { done: ((pastRes.data ?? []) as unknown as EventRow[]).some((e) => e.event_files?.some((f) => f.kind === "certificate")), icon: "award", title: "Прикріпи сертифікат", text: "Відкрий завершений захід і додай файл — він потрапить у портфоліо.", href: "/events", cta: "До заходів" },
        ]} />
      )}

      {goal ? (
        <section className="card">
          <div className="row between"><h2 style={{ margin: 0 }}>Ціль на {nowD.getFullYear()} рік</h2><b>{yearHours} / {goal} год</b></div>
          <div className="goalbar"><div style={{ width: `${Math.min(100, (yearHours / goal) * 100)}%` }} /></div>
          <p className="small muted" style={{ margin: "6px 0 0" }}>{yearHours >= goal ? "Ціль виконано!" : `Лишилось ${Math.max(0, goal - yearHours)} год (${Math.round((yearHours / goal) * 100)}%).`}</p>
        </section>
      ) : null}

      {(
        <section className="card">
          <h2>Завершені заходи за 6 місяців</h2>
          {!months.some((m) => m.n > 0) && <p className="small muted" style={{ margin: "4px 0 0" }}>Поки немає завершених заходів. Відміть захід кнопкою «Завершено» (на сторінці «Заходи» або в боті — /done) — і тут з'явиться графік.</p>}
          <div className="mchart">
            {months.map((m, i) => (
              <div key={i} className="mcol"><span className="mn">{m.n || ""}</span><div className="mbar" style={{ height: `${Math.max(4, (m.n / maxM) * 100)}%` }} /><span className="ml">{m.label}</span></div>
            ))}
          </div>
        </section>
      )}

      {canEdit && stale.length > 0 && (
        <section className="card list stale">
          <div className="sec"><h2>Минули — що з ними?</h2></div>
          <p className="small muted">Ці заходи вже відбулися, але статус «Зареєстровано». Відміть результат або прибери.</p>
          {stale.map((e) => (
            <div key={e.id} className="pastrow">
              <EventItem e={e} />
              <div className="row acts">
                <form action={setEventStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="completed" /><button className="btn sm primary">Завершено</button></form>
                <form action={setEventStatus}><input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value="missed" /><button className="btn sm">Пропущено</button></form>
                <form action={deleteEvent}><input type="hidden" name="id" value={e.id} /><ConfirmButton className="btn sm danger" message="Перенести захід у кошик? Його можна відновити протягом 30 днів."><Icon n="trash" s={15} /> У кошик</ConfirmButton></form>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="grid g2">
        <section className="card list">
          <div className="sec"><h2>Найближчі</h2><Link href="/events" className="small">Усі →</Link></div>
          {upcoming.length ? upcoming.map((e) => <EventItem key={e.id} e={e} />) : <Empty>Нічого не заплановано</Empty>}
        </section>
        <section className="card list">
          <div className="sec"><h2>Бракує сертифіката</h2></div>
          {needCert.length ? needCert.map((e) => <EventItem key={e.id} e={e} />) : <Empty>Усе в порядку</Empty>}
        </section>
      </div>

      {ideas.length > 0 && (
        <section className="card list">
          <div className="sec"><h2>Цікаво (ще не зареєстровано)</h2></div>
          {ideas.slice(0, 5).map((e) => <EventItem key={e.id} e={e} />)}
        </section>
      )}

      {sm.byTopic.length > 0 && (
        <section className="card">
          <h2>Теми цього місяця</h2>
          {sm.byTopic.map(([name, n]) => (
            <div key={name} style={{ marginBottom: 10 }}>
              <div className="row between small"><span>{name}</span><b>{n}</b></div>
              <div className="bar" style={{ width: `${(n / sm.total) * 100}%` }} />
            </div>
          ))}
        </section>
      )}

      {!hasTg && (
        <div className="notice small">
          Швидше додавати заходи можна через Telegram-бота: <Link href="/settings">підключити</Link>.
        </div>
      )}
    </>
  );
}
