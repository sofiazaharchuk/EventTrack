import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { SLIM_SELECT } from "@/lib/queries";
import { fmtDateTime } from "@/lib/time";
import { KanbanBoard } from "@/components/KanbanBoard";
import type { EventRow } from "@/lib/types";

export default async function Board() {
  const { supabase, workspace, canEdit } = await getCtx();
  const { data } = await supabase.from("events").select(SLIM_SELECT).eq("workspace_id", workspace.id)
    .in("status", ["idea", "registered", "attended", "completed", "missed"]).order("starts_at", { ascending: true, nullsFirst: false }).limit(400);
  const cards = ((data ?? []) as unknown as EventRow[]).map((e) => ({
    id: e.id, title: e.title, status: e.status, when: e.starts_at ? fmtDateTime(e.starts_at, true) : "без дати",
  }));
  return (
    <>
      <div className="row between"><h1>🧩 Дошка</h1><Link className="btn" href="/events">☰ Список</Link></div>
      <p className="small muted">Перетягуй картки між колонками мишею або змінюй статус у списку на картці.</p>
      <KanbanBoard cards={cards} canEdit={canEdit} />
    </>
  );
}
