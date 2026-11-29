// Локальний запуск бота БЕЗ ngrok/webhook: бот сам опитує Telegram (long polling).
// Запуск: npm run bot   (тримай запущеним поруч із npm run dev)
import { handleUpdate } from "../src/lib/bot/handler";
import { setupBot } from "../src/lib/bot/setup";
import { createAdmin } from "../src/lib/supabase/admin";
import { sendDueReminders } from "../src/lib/reminders";
import { runDigests } from "../src/lib/bot/digest";

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) {
  console.error("Немає TELEGRAM_BOT_TOKEN у .env.local");
  process.exit(1);
}
const api = `https://api.telegram.org/bot${token}`;
const post = (method: string, body: unknown) =>
  fetch(`${api}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Коректна зупинка на Windows / macOS / Linux
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    console.log("\n👋 Бот зупинено");
    process.exit(0);
  });
}

async function main() {
  // polling і webhook несумісні — вимикаємо webhook, якщо він був
  await post("deleteWebhook", { drop_pending_updates: false });
  await setupBot();

  const me: any = await (await post("getMe", {})).json();
  console.log(`🤖 Бот @${me.result?.username} запущено. Пиши йому в Telegram. Зупинити: Ctrl+C`);
  console.log("Версія коду: v8. Нижче — журнал: ← отримано, ✓ оброблено.");

  // Планувальник: нагадування («завтра захід», дедлайни) і тижневі добірки за підписками — доки бот запущений
  const admin = createAdmin();
  let busy = false;
  const tick = async (withDigests: boolean) => {
    if (busy) return;
    busy = true;
    try {
      const r = await sendDueReminders(admin);
      if (r.sent) console.log(`🔔 надіслано нагадувань: ${r.sent}`);
      if (withDigests) {
        const d = await runDigests(admin, { max: 2 });
        if (d.sent) console.log(`📬 надіслано добірок: ${d.sent}`);
      }
    } catch (e) {
      console.error("планувальник:", (e as Error).message);
    } finally {
      busy = false;
    }
  };
  setInterval(() => void tick(false), 60_000);
  setInterval(() => void tick(true), 15 * 60_000);
  setTimeout(() => void tick(true), 5_000);
  console.log("🔔 Нагадування й тижневі добірки працюють, поки бот запущений.");

  let offset = 0;
  for (;;) {
    try {
      const res = await post("getUpdates", { offset, timeout: 30, allowed_updates: ["message", "callback_query"] });
      const json: any = await res.json();
      if (!json.ok) {
        if (/Conflict/i.test(String(json.description))) {
          console.error(
            "⚠️ Той самий бот уже запущений ще десь (інше вікно терміналу, WebStorm, інший комп'ютер). " +
              "Поки їх два, відповіді приходять хаотично зі старого коду. Зупини всі інші екземпляри (Ctrl+C у них) і залиш один.",
          );
          await sleep(10_000);
          continue;
        }
        console.error("getUpdates:", json.description);
        await sleep(3000);
        continue;
      }
      for (const u of json.result) {
        offset = u.update_id + 1;
        try {
          const what = u.message ? (u.message.text ? `текст «${String(u.message.text).slice(0, 50)}»` : "файл/фото") : u.callback_query ? `кнопка ${u.callback_query.data}` : "інше";
          console.log(`← ${what}`);
          const t0 = Date.now();
          await Promise.race([
            handleUpdate(u),
            sleep(150_000).then(() => {
              throw new Error("обробка зайняла понад 150 с — пропускаю, щоб бот не завис");
            }),
          ]);
          console.log(`✓ оброблено за ${((Date.now() - t0) / 1000).toFixed(1)} с`);
        } catch (e) {
          console.error("update failed:", e);
        }
      }
    } catch (e) {
      console.error("polling error:", (e as Error).message);
      await sleep(3000);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
