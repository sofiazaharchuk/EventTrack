import { NextResponse } from "next/server";
import { getCtx } from "@/lib/workspace";
import { queryEvents, toCsv } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { supabase, workspace } = await getCtx();
  const sp = new URL(req.url).searchParams;
  const events = await queryEvents(
    supabase,
    workspace.id,
    {
      topic: sp.get("topic") || undefined,
      status: sp.get("status") || undefined,
      type: sp.get("type") || undefined,
      from: sp.get("from") || undefined,
      to: sp.get("to") || undefined,
    },
    { asc: true },
  );
  return new NextResponse(toCsv(events), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="report-${sp.get("from") ?? "all"}_${sp.get("to") ?? ""}.csv"`,
    },
  });
}
