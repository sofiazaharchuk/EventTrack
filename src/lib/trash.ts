// Кошик заходів: «видалення» зберігає знімок заходу (з темами, посиланнями, файлами) на 30 днів.
// Файли у Storage лишаються, доки захід не видалять назавжди або не мине термін.
import type { SupabaseClient } from "@supabase/supabase-js";
import { scheduleReminders } from "./reminders";

export const TRASH_DAYS = 30;
export const TRASH_SQL_HINT = "Кошик ще не налаштований: виконай у Supabase → SQL Editor файл supabase/trash.sql (є в проєкті), потім спробуй знову.";

const isMissingTable = (m?: string) => /event_trash|relation .* does not exist|schema cache/i.test(m ?? "");

type Snapshot = { event: Record<string, any>; topics: string[]; links: any[]; files: any[]; updates: any[] };

/** Переносить захід у кошик. Кидає помилку з підказкою, якщо таблиці ще нема. */
export async function trashEvent(db: SupabaseClient, ws: string, eventId: string, userId: string): Promise<{ title: string }> {
  const { data: ev, error } = await db.from("events").select("*").eq("id", eventId).eq("workspace_id", ws).maybeSingle();
  if (error) throw new Error(error.message);
  if (!ev) throw new Error("Захід не знайдено");

  const [{ data: topics }, { data: links }, { data: files }, { data: updates }] = await Promise.all([
    db.from("event_topics").select("topic_id").eq("event_id", eventId),
    db.from("event_links").select("*").eq("event_id", eventId),
    db.from("event_files").select("*").eq("event_id", eventId),
    db.from("event_updates").select("*").eq("event_id", eventId).order("created_at").limit(200),
  ]);

  const { search: _s, ...event } = ev as Record<string, any>; // search — generated-колонка, її не відновлюємо
  const snapshot: Snapshot = {
    event,
    topics: (topics ?? []).map((t: any) => t.topic_id),
    links: links ?? [],
    files: files ?? [],
    updates: updates ?? [],
  };

  const { error: e1 } = await db.from("event_trash").upsert(
    { event_id: eventId, workspace_id: ws, title: ev.title, starts_at: ev.starts_at, deleted_by: userId, deleted_at: new Date().toISOString(), snapshot },
    { onConflict: "event_id" },
  );
  if (e1) throw new Error(isMissingTable(e1.message) ? TRASH_SQL_HINT : e1.message);

  const { error: e2 } = await db.from("events").delete().eq("id", eventId).eq("workspace_id", ws);
  if (e2) {
    await db.from("event_trash").delete().eq("event_id", eventId); // не лишаємо «привида» в кошику
    throw new Error(e2.message);
  }
  return { title: ev.title };
}

/** Відновлює захід із кошика (той самий id, теми, посилання, файли, журнал). */
export async function restoreEvent(db: SupabaseClient, ws: string, trashId: string, userId: string, admin?: SupabaseClient): Promise<{ eventId: string; title: string }> {
  const { data: row, error } = await db.from("event_trash").select("*").eq("id", trashId).eq("workspace_id", ws).maybeSingle();
  if (error) throw new Error(error.message);
  if (!row) throw new Error("Запису в кошику вже нема");
  const snap = row.snapshot as Snapshot;

  const ev: Record<string, any> = { ...snap.event, created_by: userId };
  const { error: e1 } = await db.from("events").insert(ev);
  if (e1) throw new Error(e1.message);
  const id = ev.id as string;

  // теми могли видалити, поки захід був у кошику — беремо лише наявні
  if (snap.topics.length) {
    const { data: alive } = await db.from("topics").select("id").eq("workspace_id", ws).in("id", snap.topics);
    const ids = (alive ?? []).map((t: any) => t.id);
    if (ids.length) await db.from("event_topics").insert(ids.map((topic_id: string) => ({ event_id: id, topic_id })));
  }
  const keep = <T extends Record<string, any>>(r: T) => ({ ...r, event_id: id });
  if (snap.links.length) await db.from("event_links").insert(snap.links.map(keep));
  if (snap.files.length) await db.from("event_files").insert(snap.files.map(keep));
  if (snap.updates.length) await db.from("event_updates").insert(snap.updates.map(keep));
  await db.from("event_updates").insert({ event_id: id, user_id: userId, source: "web", summary: "Відновлено з кошика" });

  await db.from("event_trash").delete().eq("id", trashId);
  if (admin) await scheduleReminders(admin, ev as any);
  return { eventId: id, title: row.title };
}

/** Видаляє назавжди: файли зі Storage + запис кошика. */
export async function purgeTrash(db: SupabaseClient, ws: string, trashId: string): Promise<void> {
  const { data: row } = await db.from("event_trash").select("id, snapshot").eq("id", trashId).eq("workspace_id", ws).maybeSingle();
  if (!row) return;
  const paths = ((row.snapshot as Snapshot).files ?? []).map((f: any) => f.storage_path).filter(Boolean);
  if (paths.length) await db.storage.from("event-files").remove(paths);
  await db.from("event_trash").delete().eq("id", trashId);
}

/** Прибирає записи, старші за 30 днів (файли теж). Безпечно викликати часто. */
export async function purgeExpired(db: SupabaseClient, ws?: string): Promise<number> {
  const limit = new Date(Date.now() - TRASH_DAYS * 86400_000).toISOString();
  let q = db.from("event_trash").select("id, workspace_id").lt("deleted_at", limit).limit(50);
  if (ws) q = q.eq("workspace_id", ws);
  const { data } = await q;
  for (const r of data ?? []) await purgeTrash(db, r.workspace_id, r.id);
  return data?.length ?? 0;
}

export const daysLeft = (deletedAt: string) => Math.max(0, TRASH_DAYS - Math.floor((Date.now() - Date.parse(deletedAt)) / 86400_000));
