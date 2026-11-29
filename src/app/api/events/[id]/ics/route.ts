import { NextResponse } from "next/server";
import { getCtx } from "@/lib/workspace";
import { buildIcs } from "@/lib/ics";

export const dynamic = "force-dynamic";

/** Один захід у .ics — для кнопки «Завантажити в календар». */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await getCtx();
  const { data } = await supabase.from("events").select("*").eq("id", (await params).id).maybeSingle();
  if (!data?.starts_at) return new NextResponse("not found", { status: 404 });
  return new NextResponse(buildIcs([data], data.title), {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": 'attachment; filename="event.ics"' },
  });
}
