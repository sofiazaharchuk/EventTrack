import { NextResponse } from "next/server";
import { createAdmin } from "@/lib/supabase/admin";
import { logError } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const KEEP = 8; // скільки останніх копій зберігати для кожного простору

/** Щотижнева резервна копія даних (JSON, без самих файлів) у закрите сховище: _backups/<простір>/<дата>.json. Виклик — GitHub Actions (Bearer CRON_SECRET). */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("forbidden", { status: 403 });
  }
  const admin = createAdmin();
  const stamp = new Date().toISOString().slice(0, 10);
  const { data: spaces, error } = await admin.from("workspaces").select("id,name");
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  let saved = 0;
  const failed: string[] = [];
  for (const ws of spaces ?? []) {
    try {
      const [{ data: events }, { data: topics }] = await Promise.all([
        admin.from("events").select("*, event_topics(topic_id), event_links(*), event_files(*)").eq("workspace_id", ws.id).limit(5000),
        admin.from("topics").select("*").eq("workspace_id", ws.id),
      ]);
      const body = JSON.stringify({ backed_up_at: new Date().toISOString(), workspace: ws, topics: topics ?? [], events: events ?? [] });
      const { error: upErr } = await admin.storage.from("event-files").upload(`_backups/${ws.id}/${stamp}.json`, new Blob([body], { type: "application/json" }), { upsert: true, contentType: "application/json" });
      if (upErr) throw new Error(upErr.message);
      saved++;

      const { data: list } = await admin.storage.from("event-files").list(`_backups/${ws.id}`, { limit: 100, sortBy: { column: "name", order: "desc" } });
      const old = (list ?? []).map((f) => f.name).filter((n) => n.endsWith(".json")).sort().reverse().slice(KEEP);
      if (old.length) await admin.storage.from("event-files").remove(old.map((n) => `_backups/${ws.id}/${n}`));
    } catch (e: any) {
      failed.push(ws.id);
      await logError("cron", e, { path: "backup" });
    }
  }
  return NextResponse.json({ ok: failed.length === 0, saved, failed: failed.length });
}
