import { NextResponse } from "next/server";
import { getCtx } from "@/lib/workspace";
import { zipStream, safeName, type ZipEntry } from "@/lib/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Повний експорт простору: data.json + усі файли заходів (сертифікати тощо). Лише для учасників простору (RLS). */
export async function GET() {
  const { supabase, workspace } = await getCtx();
  const [{ data: events, error }, { data: topics }] = await Promise.all([
    supabase.from("events").select("*, event_topics(topic_id), event_links(*), event_files(*), event_updates(*)").eq("workspace_id", workspace.id).order("starts_at", { ascending: false, nullsFirst: false }),
    supabase.from("topics").select("*").eq("workspace_id", workspace.id),
  ]);
  if (error) return new NextResponse("Не вдалося отримати дані: " + error.message, { status: 500 });

  const json = JSON.stringify({ exported_at: new Date().toISOString(), workspace: { id: workspace.id, name: workspace.name }, topics: topics ?? [], events: events ?? [] }, null, 2);
  const entries: ZipEntry[] = [{ name: "data.json", data: () => new TextEncoder().encode(json) }];

  const used = new Set<string>();
  let n = 0;
  for (const ev of events ?? []) {
    const folder = `files/${safeName(`${(ev.starts_at ?? ev.created_at ?? "").slice(0, 10)} ${ev.title}`, "event").slice(0, 80)}`;
    for (const f of (ev as any).event_files ?? []) {
      let name = `${folder}/${safeName(f.file_name)}`;
      while (used.has(name)) name = `${folder}/${++n}-${safeName(f.file_name)}`;
      used.add(name);
      entries.push({
        name,
        data: async () => {
          const { data } = await supabase.storage.from("event-files").download(f.storage_path);
          return data ? new Uint8Array(await data.arrayBuffer()) : null;
        },
      });
    }
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(zipStream(entries) as any, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="eventlog-${stamp}.zip"`,
      "cache-control": "no-store",
    },
  });
}
