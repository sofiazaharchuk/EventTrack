import { NextResponse } from "next/server";
import { createAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Для моніторингу (UptimeRobot тощо): 200, якщо застосунок і база відповідають. Без секретів у відповіді. */
export async function GET() {
  try {
    const { error } = await createAdmin().from("profiles").select("id", { head: true, count: "exact" }).limit(1);
    if (error) return NextResponse.json({ ok: false, db: false }, { status: 503 });
    return NextResponse.json({ ok: true, db: true, time: new Date().toISOString() });
  } catch {
    return NextResponse.json({ ok: false, db: false }, { status: 503 });
  }
}
