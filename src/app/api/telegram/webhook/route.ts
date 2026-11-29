import { NextResponse, after } from "next/server";
import { handleUpdate } from "@/lib/bot/handler";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  if (req.headers.get("x-telegram-bot-api-secret-token") !== process.env.TELEGRAM_WEBHOOK_SECRET) {
    return new NextResponse("forbidden", { status: 403 });
  }
  const update = await req.json().catch(() => null);
  if (!update) return NextResponse.json({ ok: true });

  // Відповідаємо Telegram одразу, обробка (ШІ може тривати) — у фоні
  after(async () => {
    try {
      await handleUpdate(update);
    } catch (e) {
      console.error("webhook error", e);
    }
  });
  return NextResponse.json({ ok: true });
}
