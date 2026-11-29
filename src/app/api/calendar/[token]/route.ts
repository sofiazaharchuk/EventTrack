import { NextResponse } from "next/server";
import { createAdmin } from "@/lib/supabase/admin";
import { buildIcs } from "@/lib/ics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Підписка на календар: /api/calendar/<token>.ics — усі заходи просторів користувача. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  if (!/^[a-f0-9]{48}$/.test(token)) return new NextResponse("not found", { status: 404 });

  const admin = createAdmin();
  const { data: profile } = await admin.from("profiles").select("id").eq("calendar_token", token).maybeSingle();
  if (!profile) return new NextResponse("not found", { status: 404 });

  const { data: mems } = await admin.from("workspace_members").select("workspace_id").eq("user_id", profile.id);
  const ids = (mems ?? []).map((m) => m.workspace_id);
  if (!ids.length) return new NextResponse(buildIcs([]), { headers: { "content-type": "text/calendar; charset=utf-8" } });

  const { data: events } = await admin
    .from("events")
    .select("id,title,description,location,url,status,starts_at,ends_at,registration_deadline")
    .in("workspace_id", ids)
    .neq("status", "cancelled");

  return new NextResponse(buildIcs(events ?? []), {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "cache-control": "private, max-age=300",
      "content-disposition": 'inline; filename="eventlog.ics"',
    },
  });
}
