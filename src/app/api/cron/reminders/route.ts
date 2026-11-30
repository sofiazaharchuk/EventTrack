import { NextResponse } from "next/server";
import { createAdmin } from "@/lib/supabase/admin";
import { sendDueReminders } from "@/lib/reminders";
import { logError } from "@/lib/errors";
import { sendWeeklyDigests } from "@/lib/weekly";
import { runDigests } from "@/lib/bot/digest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("forbidden", { status: 403 });
  }
  const admin = createAdmin();
  const reminders = await sendDueReminders(admin);
  const digests = await runDigests(admin, { max: 2 }).catch(async (e) => { await logError("cron", e, { path: "digests" }); return { error: String(e?.message ?? e) }; });
  const weekly = await sendWeeklyDigests(admin).catch(async (e) => { await logError("cron", e, { path: "weekly" }); return { error: String(e?.message ?? e) }; });
  return NextResponse.json({ ...reminders, digests, weekly });
}
