import { tg } from "../telegram";

/** Оформлення бота: назва, опис, меню команд. Безпечно викликати повторно. */
export async function setupBot() {
  await tg("setMyName", { name: "EventLog — мої заходи" });
  await tg("setMyShortDescription", { short_description: "Додаю заходи, курси й сертифікати на твій сайт EventLog 📅" });
  await tg("setMyDescription", {
    description:
      "Привіт! Я допомагаю вести облік заходів, курсів і сертифікатів.\n\n" +
      "• Надішли текст, посилання, афішу чи сертифікат — я додам усе на сайт\n" +
      "• Підберу заходи за темою — з описом і посиланнями на реєстрацію\n" +
      "• Підписка на теми: щотижня надішлю добірку нових заходів\n" +
      "• Нагадаю про заходи та дедлайни\n" +
      "• Покажу звіти за місяць чи рік\n\nНатисни Start, щоб почати.",
  });
  await tg("setMyCommands", {
    commands: [
      { command: "menu", description: "🏠 Головне меню" },
      { command: "search", description: "🔎 Знайти захід в інтернеті" },
      { command: "subs", description: "🔔 Підписки на теми" },
      { command: "trash", description: "🗑 Кошик (відновити захід)" },
      { command: "add", description: "➕ Як додати захід" },
      { command: "stats", description: "📈 Моя статистика" },
      { command: "deadlines", description: "⏰ Дедлайни реєстрації" },
      { command: "done", description: "⏳ Відмітити минулі заходи" },
      { command: "nocert", description: "🎓 Заходи без сертифіката" },
      { command: "portfolio", description: "🎓 Портфоліо" },
      { command: "goal", description: "🎯 Ціль на рік: /goal 100" },
      { command: "week", description: "📅 Найближчі 7 днів" },
      { command: "list", description: "🗂 Мої заходи" },
      { command: "report", description: "📊 Звіти" },
      { command: "find", description: "🔎 Пошук: /find python" },
      { command: "space", description: "👥 Обрати простір" },
      { command: "site", description: "🌐 Відкрити сайт" },
      { command: "ai", description: "🔧 Перевірити ШІ" },
      { command: "help", description: "❓ Допомога" },
    ],
  });
  await tg("setChatMenuButton", { menu_button: { type: "commands" } });
}
