import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { SLIM_SELECT } from "@/lib/queries";
import { fmtDateTime } from "@/lib/time";
import { setEventStatus } from "../../actions";
import type { EventRow } from "@/lib/types";

const COLS: { key: string; title: string; next?: { to: string; label: string } }[] = [
  { key: "idea", title: "💡 Цікаво", next: { to: "registered", label: "Зареєструвалась →" } },
  { key: "registered", title: "📝 Зареєстровано", next: { to: "completed", label: "Завершено →" } },
  { key: "attended", title: "✅ Відвідано", next: { to: "completed", label: "Завершено →" } },
  { key: "completed", title: "🎓 Завершено" },
];

export default async function Board() {
  const { supabase, workspace, canEdit } = await getCtx();
  const { data } = await supabase.from("events").select(SLIM_SELECT).eq("workspace_id", workspace.id)
    .in("status", COLS.map((c) => c.key)).order("starts_at", { ascending: true, nullsFirst: false }).limit(300);
  const events = (data ?? []) as unknown as EventRow[];
  return (
    <>
      <div className="row between"><h1>🧩 Дошка</h1><Link className="btn" href="/events">☰ Список</Link></div>
      <p className="small muted">Увесь шлях заходу: від цікавого до завершеного. Просувай картки кнопкою на ній.</p>
      <div className="kanban">
        {COLS.map((c) => {
          const items = events.filter((e) => e.status === c.key);
          return (
            <section key={c.key} className="kcol">
              <h3>{c.title} <span className="kcount">{items.length}</span></h3>
              {items.length === 0 && <div className="kempty">Порожньо</div>}
              {items.map((e) => (
                <div key={e.id} className="kcard">
                  <Link href={`/events/${e.id}`}><b>{e.title}</b></Link>
                  <div className="small muted">{e.starts_at ? fmtDateTime(e.starts_at, true) : "без дати"}</div>
                  {canEdit && c.next && (
                    <form action={setEventStatus}>
                      <input type="hidden" name="id" value={e.id} /><input type="hidden" name="status" value={c.next.to} />
                      <button className="btn sm">{c.next.label}</button>
                    </form>
                  )}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
