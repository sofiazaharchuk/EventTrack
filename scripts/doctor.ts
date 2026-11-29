// Діагностика: npm run doctor — перевіряє Gemini, Supabase і Telegram та показує час відповіді.
const env = process.env;
const ms = (t: number) => `${Date.now() - t} мс`;
const short = (s: string) => s.replace(/\s+/g, " ").slice(0, 160);

async function gemini() {
  console.log("\n1) GEMINI (ШІ)");
  const key = env.GEMINI_API_KEY;
  if (!key) return console.log("   ❌ GEMINI_API_KEY порожній у .env.local");
  let t = Date.now();
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(15000) });
  const json: any = await res.json();
  if (!res.ok) return console.log(`   ❌ список моделей: ${res.status} ${short(JSON.stringify(json))}`);
  const names: string[] = (json.models ?? [])
    .filter((m: any) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m: any) => String(m.name).replace(/^models\//, ""))
    .filter((n: string) => /^gemini-\d+(\.\d+)?-flash(-lite)?$/.test(n))
    .sort((a: string, b: string) => Number(b.endsWith("lite")) - Number(a.endsWith("lite")) || parseFloat(b.split("-")[1]) - parseFloat(a.split("-")[1]));
  console.log(`   ✅ ключ працює (${ms(t)}). Доступні моделі: ${names.join(", ") || "немає"}`);
  for (const m of names.slice(0, 4)) {
    for (const noThink of [true, false]) {
      t = Date.now();
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: 'Поверни JSON {"ok":true}' }] }],
            generationConfig: { responseMimeType: "application/json", ...(noThink ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
          }),
          signal: AbortSignal.timeout(20000),
        });
        const body = r.ok ? "" : short(await r.text());
        console.log(`   ${r.ok ? "✅" : "❌"} ${m}${noThink ? " (без міркування)" : " (стандартно)"}: ${r.status} за ${ms(t)} ${body}`);
        if (r.ok) break; // якщо без міркування працює, стандартний режим не перевіряємо
      } catch (e: any) {
        console.log(`   ❌ ${m}${noThink ? " (без міркування)" : ""}: ${e?.name === "TimeoutError" ? "таймаут 20 с" : e?.message}`);
      }
    }
  }
}

async function supabase() {
  console.log("\n2) SUPABASE (база даних)");
  const url = env.NEXT_PUBLIC_SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return console.log("   ❌ немає NEXT_PUBLIC_SUPABASE_URL або SUPABASE_SERVICE_ROLE_KEY");
  for (const table of ["profiles", "events", "tg_drafts", "tg_seen"]) {
    const t = Date.now();
    try {
      const r = await fetch(`${url}/rest/v1/${table}?select=*&limit=1`, { headers: { apikey: key }, signal: AbortSignal.timeout(10000) });
      console.log(`   ${r.ok ? "✅" : "❌"} таблиця ${table}: ${r.status} за ${ms(t)} ${r.ok ? "" : short(await r.text())}`);
    } catch (e: any) {
      console.log(`   ❌ ${table}: ${e?.message}`);
    }
  }
}

async function telegram() {
  console.log("\n3) TELEGRAM");
  if (!env.TELEGRAM_BOT_TOKEN) return console.log("   ❌ немає TELEGRAM_BOT_TOKEN");
  const r: any = await (await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getMe`)).json();
  console.log(r.ok ? `   ✅ бот @${r.result.username}` : `   ❌ ${r.description}`);
  const w: any = await (await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getWebhookInfo`)).json();
  console.log(`   webhook: ${w.result?.url || "немає (це ок для npm run bot)"}; повідомлень у черзі: ${w.result?.pending_update_count ?? "?"}`);
}

async function main() {
  console.log("Діагностика EventLog — скопіюй весь вивід сюди, якщо є ❌");
  for (const step of [gemini, supabase, telegram]) {
    try { await step(); } catch (e: any) { console.log("   ❌ збій перевірки:", e?.message); }
  }
  console.log("\nГотово.");
}
main();
