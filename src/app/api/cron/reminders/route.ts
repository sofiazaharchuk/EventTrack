import { NextResponse } from "next/server";
import { createAdmin } from "@/lib/supabase/admin";
import { esc, sendMessage } from "@/lib/telegram";
import { fmtDateTime } from "@/lib/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TEXT: Record<string, (t: string, when: string) => string> = {
  day_before: (t, w) => `📅 Завтра: <b>${t}</b>\n${w}`,
  hour_before: (t, w) => `⏰ Через годину: <b>${t}</b>\n${w}`,
  deadline: (t) => `⚠️ Завтра дедлайн реєстрації: <b>${t}</b>`,
  followup: (t) => `📎 Як минув захід «<b>${t}</b>»? Додай сертифікат, результат чи матеріали.`,
};

export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("forbidden", { status: 403 });
  }
  const admin = createAdmin();

  const { data: due } = await admin
    .from("reminders")
    .select("id, kind, event_id, events(id, title, starts_at, status, workspace_id)")
    .is("sent_at", null)
    .lte("remind_at", new Date().toISOString())
    .limit(100);

  let sent = 0;
  for (const r of (due ?? []) as any[]) {
    // «забираємо» нагадування, щоб паралельні запуски не дублювали
    const { data: claimed } = await admin.from("reminders").update({ sent_at: new Date().toISOString() }).eq("id", r.id).is("sent_at", null).select("id");
    if (!claimed?.length) continue;

    const ev = r.events;
    if (!ev || ev.status === "cancelled" || ev.status === "missed") continue;

    const { data: members } = await admin.from("workspace_members").select("profiles(telegram_chat_id)").eq("workspace_id", ev.workspace_id);
    const chats = [...new Set((members ?? []).map((m: any) => m.profiles?.telegram_chat_id).filter(Boolean))] as number[];
    const text = TEXT[r.kind]?.(esc(ev.title), fmtDateTime(ev.starts_at)) ?? esc(ev.title);
    const link = `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/events/${ev.id}`;

    for (const chat of chats) {
      await sendMessage(chat, `${text}\n${link}`);
      sent++;
    }
  }
  return NextResponse.json({ processed: due?.length ?? 0, sent });
}
