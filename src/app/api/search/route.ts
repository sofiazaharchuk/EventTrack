import { NextResponse } from "next/server";
import { getCtx } from "@/lib/workspace";
import { queryEvents } from "@/lib/queries";

export const dynamic = "force-dynamic";

/** Швидкий пошук для палітри команд (Ctrl+K). RLS: лише заходи просторів користувача. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q")?.trim().slice(0, 80) ?? "";
  if (q.length < 2) return NextResponse.json({ items: [] });
  const { supabase, workspace } = await getCtx();
  const rows = await queryEvents(supabase, workspace.id, { q }, { slim: true, limit: 8 });
  return NextResponse.json({ items: rows.map((e) => ({ id: e.id, title: e.title, status: e.status, starts_at: e.starts_at })) });
}
