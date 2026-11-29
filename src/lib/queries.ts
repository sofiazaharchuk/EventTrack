import type { SupabaseClient } from "@supabase/supabase-js";
import { EVENT_TYPES, MY_ROLES, STATUSES, type EventRow } from "./types";
import { fmtDateTime, zonedToIso } from "./time";

export type Filters = {
  q?: string;
  topic?: string;
  status?: string;
  type?: string;
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
};

/** Лише потрібні колонки для списків (без description/notes/посилань) — швидше. */
export const SLIM_SELECT =
  "id,workspace_id,created_at,title,type,status,my_role,starts_at,ends_at,hours,result,is_online,location,event_topics(topics(id,name,color)),event_files(id,kind)";

/** Спільний запит заходів: список, звіти, CSV, бот. */
export async function queryEvents(
  db: SupabaseClient,
  workspaceId: string,
  f: Filters = {},
  o: { asc?: boolean; limit?: number; slim?: boolean } = {},
): Promise<EventRow[]> {
  const topicEmbed = f.topic ? ", topic_filter:event_topics!inner(topic_id)" : "";
  let q = db
    .from("events")
    .select(`${o.slim ? SLIM_SELECT : "*, event_topics(topics(id,name,color)), event_files(id,kind)"}${topicEmbed}`)
    .eq("workspace_id", workspaceId);

  if (f.topic) q = q.eq("topic_filter.topic_id", f.topic);
  if (f.status) q = q.eq("status", f.status);
  if (f.type) q = q.eq("type", f.type);
  if (f.from || f.to) {
    // «дата заходу» = початок; якщо його нема — завершення; якщо й його нема — коли додано
    const lo = f.from ? zonedToIso(`${f.from}T00:00`) : null;
    const hi = f.to ? zonedToIso(`${f.to}T23:59`) : null;
    const rng = (col: string) => [lo && `${col}.gte.${lo}`, hi && `${col}.lte.${hi}`].filter(Boolean).join(",");
    q = q.or(
      [
        `and(${rng("starts_at")})`,
        `and(starts_at.is.null,${rng("ends_at")})`,
        `and(starts_at.is.null,ends_at.is.null,${rng("created_at")})`,
      ].join(","),
    );
  }
  if (f.q) {
    const s = f.q.replace(/[,()%*\\]/g, " ").trim();
    if (s) q = q.or(`title.ilike.%${s}%,description.ilike.%${s}%,notes.ilike.%${s}%`);
  }
  q = q.order("starts_at", { ascending: !!o.asc, nullsFirst: false });
  if (o.limit) q = q.limit(o.limit);

  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as EventRow[];
}

export function summarize(events: EventRow[]) {
  const count = (keyFn: (e: EventRow) => string[]) => {
    const m = new Map<string, number>();
    events.forEach((e) => keyFn(e).forEach((k) => m.set(k, (m.get(k) ?? 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  return {
    total: events.length,
    hours: events.reduce((s, e) => s + (Number(e.hours) || 0), 0),
    withCertificate: events.filter((e) => e.event_files?.some((f) => f.kind === "certificate")).length,
    byTopic: count((e) => {
      const names = (e.event_topics ?? []).map((t) => t.topics?.name).filter(Boolean) as string[];
      return names.length ? names : ["Без теми"];
    }),
    byType: count((e) => [EVENT_TYPES[e.type] ?? e.type]),
    byRole: count((e) => [MY_ROLES[e.my_role] ?? e.my_role]),
  };
}

const csvCell = (v: unknown) => {
  let s = String(v ?? "");
  // захист від формул Excel (CSV injection)
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export function toCsv(events: EventRow[]): string {
  const head = [
    "Назва", "Тип", "Статус", "Роль", "Початок", "Завершення", "Теми", "Місце", "Години",
    "Результат", "Сторінка заходу", "Де опубліковано", "Диск", "Сертифікатів",
  ];
  const rows = events.map((e) => [
    e.title,
    EVENT_TYPES[e.type] ?? e.type,
    STATUSES[e.status] ?? e.status,
    MY_ROLES[e.my_role] ?? e.my_role,
    e.starts_at ? fmtDateTime(e.starts_at, true) : "",
    e.ends_at ? fmtDateTime(e.ends_at, true) : "",
    (e.event_topics ?? []).map((t) => t.topics?.name).filter(Boolean).join("; "),
    e.is_online ? "Онлайн" : (e.location ?? ""),
    e.hours ?? "",
    e.result ?? "",
    e.url ?? "",
    e.published_url ?? "",
    e.drive_url ?? "",
    e.event_files?.filter((f) => f.kind === "certificate").length ?? 0,
  ]);
  // BOM, щоб Excel правильно читав кирилицю
  return "﻿" + [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
