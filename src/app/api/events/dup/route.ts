import { NextResponse } from "next/server";
import { getCtx } from "@/lib/workspace";
import { findDuplicates } from "@/lib/dups";
import { zonedToIso } from "@/lib/time";

export const dynamic = "force-dynamic";

// Схожі заходи для форми «Новий захід» (лише для користувача з доступом до простору — через сесію)
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const { supabase, workspace } = await getCtx();
  let starts: string | null = null;
  try { const d = sp.get("date"); starts = d ? zonedToIso(d) : null; } catch { /* без дати */ }
  const dups = await findDuplicates(
    supabase, workspace.id,
    { title: (sp.get("title") ?? "").slice(0, 200), url: (sp.get("url") ?? "").slice(0, 500), registration_url: (sp.get("reg") ?? "").slice(0, 500), starts_at: starts },
    sp.get("exclude") ?? undefined,
  );
  return NextResponse.json({ dups });
}
