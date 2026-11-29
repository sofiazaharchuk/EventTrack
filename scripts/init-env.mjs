// Кросплатформне створення .env.local з .env.example (працює однаково на Windows, macOS і Linux)
import { copyFileSync, existsSync } from "node:fs";

if (existsSync(".env.local")) {
  console.log("✓ .env.local уже існує — нічого не змінюю.");
} else {
  copyFileSync(".env.example", ".env.local");
  console.log("✓ Створено .env.local. Відкрий його й заповни ключі (див. README, розділ «Запуск»).");
}
console.log("Далі: npm run doctor — перевірка налаштувань, потім npm run dev.");
