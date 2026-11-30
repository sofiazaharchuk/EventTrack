import { setEventStatus } from "@/app/actions";

const NEXT: Record<string, { s: string; label: string; cls?: string }[]> = {
  idea: [{ s: "registered", label: "📌 Зареєструвалась" }, { s: "completed", label: "✅ Завершено", cls: "primary" }, { s: "missed", label: "⏭ Пропустила" }],
  registered: [{ s: "completed", label: "✅ Завершено", cls: "primary" }, { s: "attended", label: "👀 Була" }, { s: "missed", label: "⏭ Пропустила" }],
  attended: [{ s: "completed", label: "✅ Завершено", cls: "primary" }],
};

/** Швидка зміна статусу прямо зі списку (лише для редакторів). Статус «Завершено» — завжди ручний. */
export function QuickStatus({ id, status }: { id: string; status: string }) {
  const opts = NEXT[status];
  if (!opts) return null;
  return (
    <div className="quick">
      {opts.map((o) => (
        <form key={o.s} action={setEventStatus}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="status" value={o.s} />
          <button className={`btn sm ${o.cls ?? ""}`}>{o.label}</button>
        </form>
      ))}
    </div>
  );
}
