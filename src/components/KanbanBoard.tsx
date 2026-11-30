"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setEventStatus } from "@/app/actions";

type Card = { id: string; title: string; when: string; status: string };
const COLS = [
  { key: "idea", title: "💡 Цікаво" },
  { key: "registered", title: "📝 Зареєстровано" },
  { key: "attended", title: "✅ Відвідано" },
  { key: "completed", title: "🎓 Завершено" },
  { key: "missed", title: "⏭ Пропущено" },
];

/** Канбан: перетягуй картки мишею або обирай статус у списку на картці (працює й на телефоні). */
export function KanbanBoard({ cards, canEdit }: { cards: Card[]; canEdit: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState(cards);
  const [over, setOver] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [, start] = useTransition();

  function move(id: string, status: string) {
    const prev = items;
    const cur = items.find((c) => c.id === id);
    if (!cur || cur.status === status) return;
    setErr("");
    setItems(items.map((c) => (c.id === id ? { ...c, status } : c))); // одразу показуємо результат
    start(async () => {
      try {
        const fd = new FormData();
        fd.set("id", id); fd.set("status", status);
        await setEventStatus(fd);
        router.refresh();
      } catch (e: any) {
        setItems(prev);
        setErr(String(e?.message ?? "Не вдалося змінити статус"));
      }
    });
  }

  return (
    <>
      {err && <div className="notice small" style={{ color: "var(--danger)" }}>⚠️ {err}</div>}
      <div className="kanban k5">
        {COLS.map((c) => {
          const list = items.filter((x) => x.status === c.key);
          return (
            <section
              key={c.key} className={`kcol${over === c.key ? " over" : ""}`}
              onDragOver={(e) => { if (canEdit) { e.preventDefault(); setOver(c.key); } }}
              onDragLeave={() => setOver((o) => (o === c.key ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id) move(id, c.key); setDrag(null); }}
            >
              <h3>{c.title} <span className="kcount">{list.length}</span></h3>
              {list.length === 0 && <div className="kempty">{canEdit ? "Перетягни сюди" : "Порожньо"}</div>}
              {list.map((e) => (
                <div
                  key={e.id} className={`kcard${drag === e.id ? " drag" : ""}`} draggable={canEdit}
                  onDragStart={(ev) => { ev.dataTransfer.setData("text/plain", e.id); setDrag(e.id); }} onDragEnd={() => setDrag(null)}
                >
                  <Link href={`/events/${e.id}`}><b>{e.title}</b></Link>
                  <div className="small muted">{e.when}</div>
                  {canEdit && (
                    <select value={e.status} onChange={(ev) => move(e.id, ev.target.value)} aria-label="Статус">
                      {COLS.map((o) => <option key={o.key} value={o.key}>{o.title}</option>)}
                    </select>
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
