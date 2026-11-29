// Реєструє webhook бота в Telegram.
// Запуск: npm run webhook   (потрібні TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, NEXT_PUBLIC_APP_URL)
const { TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, NEXT_PUBLIC_APP_URL } = process.env;

if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_WEBHOOK_SECRET || !NEXT_PUBLIC_APP_URL) {
  console.error("Заповни TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET і NEXT_PUBLIC_APP_URL у .env.local");
  process.exit(1);
}
if (!NEXT_PUBLIC_APP_URL.startsWith("https://")) {
  console.error("Telegram приймає webhook лише на https:// (для локальної розробки використай ngrok).");
  process.exit(1);
}

const api = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}`;

const res = await fetch(`${api}/setWebhook`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    url: `${NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/api/telegram/webhook`,
    secret_token: TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: true,
  }),
});
console.log("setWebhook:", await res.json());

// Меню команд
await fetch(`${api}/setMyCommands`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    commands: [
      { command: "menu", description: "🏠 Головне меню" },
      { command: "add", description: "➕ Як додати захід" },
      { command: "week", description: "📅 Найближчі 7 днів" },
      { command: "list", description: "🗂 Мої заходи" },
      { command: "report", description: "📊 Звіти" },
      { command: "find", description: "🔎 Пошук: /find python" },
      { command: "site", description: "🌐 Відкрити сайт" },
      { command: "help", description: "❓ Допомога" },
    ],
  }),
});
