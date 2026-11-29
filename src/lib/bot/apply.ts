import type { SupabaseClient } from "@supabase/supabase-js";
import { zonedToIso } from "../time";
import { safeUrl } from "../types";
import { scheduleReminders } from "../reminders";
import type { Draft } from "../ai";

const FILL_ONLY = [
  "title", "description", "type", "location", "url", "registration_url",
  "published_url", "drive_url", "hours",
] as const;
// поля, що природно змінюються з часом — оновлюємо
const OVERWRITE = ["status", "my_role", "starts_at", "ends_at", "registration_deadline", "result", "is_online"] as const;

const dateFields = new Set(["starts_at", "ends_at", "registration_deadline"]);
const urlFields = new Set(["url", "registration_url", "published_url", "drive_url"]);

function clean(key: string, v: any) {
  if (v === null || v === undefined || v === "") return null;
  if (dateFields.has(key)) {
    try {
      const iso = /Z|[+-]\d\d:\d\d$/.test(String(v)) ? new Date(v).toISOString() : zonedToIso(String(v));
      return Number.isNaN(Date.parse(iso)) ? null : iso;
    } catch {
      return null;
    }
  }
  if (urlFields.has(key)) return safeUrl(String(v));
  return v;
}

export type ApplyResult = { eventId: string; title: string; created: boolean; changes: string[] };

/**
 * Застосовує підтверджену чернетку. Виконується з service role: перед викликом
 * ОБОВ'ЯЗКОВО перевір, що користувач — editor/owner простору (див. handler).
 */
export async function applyDraft(
  admin: SupabaseClient,
  ctx: { userId: string; workspaceId: string },
  draft: Draft,
  attachment?: { buffer: Buffer; name: string; mime: string } | null,
): Promise<ApplyResult> {
  const f = draft.fields;
  const changes: string[] = [];
  let eventId: string;
  let title: string;
  let created = false;

  if (draft.action === "update" && draft.target_event_id) {
    const { data: ev, error } = await admin
      .from("events")
      .select("*")
      .eq("id", draft.target_event_id)
      .eq("workspace_id", ctx.workspaceId)
      .single();
    if (error || !ev) throw new Error("Захід не знайдено");

    const patch: Record<string, unknown> = {};
    for (const k of FILL_ONLY) {
      const v = clean(k, (f as any)[k]);
      if (v !== null && (ev[k] === null || ev[k] === "")) {
        patch[k] = v;
        changes.push(k);
      }
    }
    for (const k of OVERWRITE) {
      const v = clean(k, (f as any)[k]);
      if (v !== null && v !== ev[k]) {
        patch[k] = v;
        changes.push(k);
      }
    }
    if (f.notes) {
      const stamp = new Date().toISOString().slice(0, 10);
      patch.notes = [ev.notes, `[${stamp}] ${f.notes}`].filter(Boolean).join("\n");
      changes.push("notes");
    }
    if (Object.keys(patch).length) {
      const { error: e2 } = await admin.from("events").update(patch).eq("id", ev.id);
      if (e2) throw new Error(e2.message);
    }
    eventId = ev.id;
    title = (patch.title as string) ?? ev.title;
    await scheduleReminders(admin, { ...ev, ...patch } as any);
  } else {
    const row: Record<string, unknown> = {
      workspace_id: ctx.workspaceId,
      created_by: ctx.userId,
      source: "telegram",
      title: f.title ?? "Без назви",
      type: f.type ?? "other",
      status: f.status ?? "registered",
      my_role: f.my_role ?? "participant",
      is_online: f.is_online ?? false,
      description: f.description,
      location: f.location,
      hours: f.hours,
      result: f.result,
      notes: f.notes,
    };
    for (const k of [...dateFields, ...urlFields]) row[k] = clean(k, (f as any)[k]);
    const { data, error } = await admin.from("events").insert(row).select().single();
    if (error) throw new Error(error.message);
    eventId = data.id;
    title = data.title;
    created = true;
    await scheduleReminders(admin, data as any);
  }

  // теми: існуючі (без урахування регістру) або нові
  if (draft.topics.length) {
    const { data: existing } = await admin.from("topics").select("id,name").eq("workspace_id", ctx.workspaceId);
    const byName = new Map((existing ?? []).map((t) => [t.name.toLowerCase(), t.id as string]));
    const ids: string[] = [];
    for (const raw of draft.topics.slice(0, 4)) {
      const name = raw.trim().slice(0, 40);
      if (!name) continue;
      let id = byName.get(name.toLowerCase());
      if (!id) {
        const { data: t } = await admin.from("topics").insert({ workspace_id: ctx.workspaceId, name }).select("id").single();
        id = t?.id;
        if (id) byName.set(name.toLowerCase(), id);
      }
      if (id) ids.push(id);
    }
    if (ids.length) {
      await admin.from("event_topics").upsert(ids.map((topic_id) => ({ event_id: eventId, topic_id })), { ignoreDuplicates: true });
      changes.push("topics");
    }
  }

  // додаткові посилання без дублікатів
  const links = draft.links.map((l) => ({ ...l, url: safeUrl(l.url) })).filter((l): l is typeof l & { url: string } => !!l.url);
  if (links.length) {
    const { data: have } = await admin.from("event_links").select("url").eq("event_id", eventId);
    const seen = new Set((have ?? []).map((l) => l.url));
    const fresh = links.filter((l) => !seen.has(l.url));
    if (fresh.length) {
      await admin.from("event_links").insert(
        fresh.map((l) => ({ event_id: eventId, kind: l.kind, title: l.title, url: l.url, created_by: ctx.userId })),
      );
      changes.push("links");
    }
  }

  // вкладення → Storage + event_files
  if (attachment) {
    const safeName = attachment.name.replace(/[^\w.\-]+/g, "_").slice(-120) || "file";
    const path = `${ctx.workspaceId}/${eventId}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await admin.storage.from("event-files").upload(path, attachment.buffer, { contentType: attachment.mime });
    if (!error) {
      await admin.from("event_files").insert({
        event_id: eventId,
        kind: draft.attachment_kind ?? "other",
        storage_path: path,
        file_name: attachment.name,
        mime: attachment.mime,
        size: attachment.buffer.length,
        uploaded_by: ctx.userId,
      });
      changes.push("file");
    }
  }

  await admin.from("event_updates").insert({
    event_id: eventId,
    user_id: ctx.userId,
    source: "telegram",
    summary: draft.summary || (created ? "Створено ботом" : "Доповнено ботом"),
    diff: { action: draft.action, changes },
  });

  return { eventId, title, created, changes };
}
