import { createAdmin } from "@/lib/supabase/admin";
import { tg } from "@/lib/telegram";

export const dynamic = "force-dynamic";
export const metadata = { title: "Стан сервісу — EventLog" };

async function check(fn: () => Promise<boolean>): Promise<boolean> {
  try { return await Promise.race([fn(), new Promise<boolean>((r) => setTimeout(() => r(false), 6000))]); } catch { return false; }
}

export default async function Status() {
  const admin = createAdmin();
  const [db, storage, bot] = await Promise.all([
    check(async () => !(await admin.from("profiles").select("id", { head: true, count: "exact" }).limit(1)).error),
    check(async () => !(await admin.storage.from("event-files").list("", { limit: 1 })).error),
    check(async () => {
      const w: any = await tg("getWebhookInfo", {});
      return !!w?.url && !w?.last_error_message;
    }),
  ]);
  const rows: [string, boolean][] = [["Сайт", true], ["База даних", db], ["Сховище файлів", storage], ["Telegram-бот", bot]];
  const all = rows.every(([, ok]) => ok);
  return (
    <main className="doc">
      <h1>{all ? "✅ Усе працює" : "⚠️ Є проблеми"}</h1>
      <div className="card">
        {rows.map(([name, ok]) => (
          <div key={name} className="row between" style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
            <span>{name}</span><b style={{ color: ok ? "var(--ok)" : "var(--danger)" }}>{ok ? "працює" : "недоступно"}</b>
          </div>
        ))}
      </div>
      <p className="small muted">Перевірено: {new Date().toLocaleString("uk-UA", { timeZone: "Europe/Kyiv" })}. Якщо бот «недоступний» — виконай <code>npm run webhook</code>.</p>
    </main>
  );
}
