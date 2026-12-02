import { Suspense } from "react";
import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { queryEvents } from "@/lib/queries";
import { EVENT_TYPES, STATUSES } from "@/lib/types";
import { EventItem, Empty } from "@/components/ui";
import { QuickStatus } from "@/components/QuickStatus";
import { SavedFilters } from "@/components/SavedFilters";
import { Icon } from "@/components/Icon";
import { BulkBar } from "@/components/BulkBar";
import { bulkEvents } from "../../actions";

export default async function Events({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, workspace, canEdit } = await getCtx();
  const [events, { data: topics }] = await Promise.all([
    queryEvents(supabase, workspace.id, { q: sp.q, topic: sp.topic, status: sp.status, type: sp.type }, { slim: true, limit: 100 }),
    supabase.from("topics").select("id,name,color").eq("workspace_id", workspace.id).order("name"),
  ]);

  return (
    <>
      <div className="row between">
        <h1>Заходи</h1>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn" href="/board"><Icon n="board" s={16} /> Дошка</Link>
          <Link className="btn" href="/trash"><Icon n="trash" s={16} /> Кошик</Link>
          {canEdit && <BulkBar />}
          {canEdit && <Link className="btn primary" href="/events/new"><Icon n="plus" s={16} /> Новий</Link>}
        </div>
      </div>

      {sp.bulk && <div className="notice small ok" style={{ marginBottom: 10 }}>Готово: змінено заходів — {Number(sp.bulk) || 0}.</div>}
      {canEdit && (
        <form id="bulkform" action={bulkEvents}>
          <input type="hidden" name="back" value={new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "bulk" && typeof v === "string") as [string, string][]).toString()} />
        </form>
      )}

      <Suspense fallback={null}><SavedFilters /></Suspense>

      <form className="card grid g3" method="get">
        <div><label>Пошук</label><input name="q" defaultValue={sp.q} placeholder="назва, опис, нотатки…" /></div>
        <div>
          <label>Тема</label>
          <select name="topic" defaultValue={sp.topic ?? ""}>
            <option value="">Усі</option>
            {topics?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <label>Статус</label>
          <select name="status" defaultValue={sp.status ?? ""}>
            <option value="">Усі</option>
            {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div>
          <label>Тип</label>
          <select name="type" defaultValue={sp.type ?? ""}>
            <option value="">Усі</option>
            {Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div style={{ alignSelf: "end" }}><button className="btn">Фільтрувати</button> <Link className="btn" href="/events">Скинути</Link></div>
      </form>

      <section className="card list">
        {events.length ? events.map((e) => (
          <div key={e.id} className="evwrap">
            {canEdit && <label className="bulkchk"><input type="checkbox" name="ids" value={e.id} form="bulkform" aria-label="Вибрати захід" /></label>}
            <EventItem e={e} />
            {canEdit && <QuickStatus id={e.id} status={e.status} />}
          </div>
        )) : <Empty>Нічого не знайдено</Empty>}
      </section>
    </>
  );
}
