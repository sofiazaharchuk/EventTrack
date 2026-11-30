// Додаткові розділи бота: статистика, цілі, дедлайни, «без сертифіката», «що з минулими», портфоліо.
import type { createAdmin } from "../supabase/admin";
import { esc, type Keyboard } from "../telegram";
import { fmtDateTime } from "../time";

type DB = ReturnType<typeof createAdmin>;
export type View = { text: string; keyboard: Keyboard };

const MENU = [{ text: "🏠 Меню", callback_data: "m:menu" }];
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const bar = (p: number, n = 10) => { const f = Math.max(0, Math.min(n, Math.round(p * n))); return "▓".repeat(f) + "░".repeat(n - f); };

export async function statsView(admin: DB, ws: string, profileId: string): Promise<View> {
  const [{ data: evs }, { data: prof }] = await Promise.all([
    admin.from("events").select("status,starts_at,hours,event_files(kind),event_topics(topics(name))").eq("workspace_id", ws).limit(3000),
    admin.from("profiles").select("goal_hours").eq("id", profileId).maybeSingle(),
  ]);
  const all = (evs ?? []) as any[];
  const done = all.filter((e) => e.status === "attended" || e.status === "completed");
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const inY = done.filter((e) => e.starts_at && new Date(e.starts_at).getFullYear() === y);
  const inM = inY.filter((e) => new Date(e.starts_at).getMonth() === m);
  const hrs = (a: any[]) => a.reduce((s, e) => s + (Number(e.hours) || 0), 0);
  const certs = done.filter((e) => e.event_files?.some((f: any) => f.kind === "certificate")).length;
  const topics = new Map<string, number>();
  for (const e of done) for (const t of e.event_topics ?? []) { const n = t.topics?.name; if (n) topics.set(n, (topics.get(n) ?? 0) + 1); }
  const top = [...topics.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const goal: number | null = (prof as any)?.goal_hours ?? null;

  let t = "📈 <b>Моя статистика</b>\n";
  t += `\n<b>Цей місяць:</b> ${inM.length} заходів · ${hrs(inM)} год`;
  t += `\n<b>Цей рік:</b> ${inY.length} заходів · ${hrs(inY)} год`;
  t += `\n<b>Усього завершено:</b> ${done.length} · 🎓 сертифікатів: ${certs}`;
  if (goal) { const h = hrs(inY); t += `\n\n🎯 Ціль ${goal} год\n${bar(h / goal)} ${Math.round((h / goal) * 100)}% (${h}/${goal})`; }
  else t += "\n\n🎯 Постав ціль на рік: <code>/goal 100</code>";
  if (top.length) t += "\n\n🏷 <b>Топ тем:</b>\n" + top.map(([n, c]) => `• ${esc(n)} — ${c}`).join("\n");
  const idea = all.filter((e) => e.status === "idea").length, reg = all.filter((e) => e.status === "registered").length;
  t += `\n\n💡 Цікаво: ${idea} · 📝 Зареєстровано: ${reg}`;
  return { text: t, keyboard: [[{ text: "📊 Звіти", callback_data: "m:report" }, { text: "🎓 Без сертифіката", callback_data: "m:nocert" }], MENU] };
}

export async function setGoal(admin: DB, profileId: string, raw: string): Promise<string> {
  const n = Math.round(Number(raw.replace(",", ".")));
  if (!raw || raw === "0" || raw === "off") {
    await admin.from("profiles").update({ goal_hours: null }).eq("id", profileId);
    return "🎯 Ціль прибрано.";
  }
  if (!isFinite(n) || n < 1 || n > 5000) return "Напиши число годин на рік, наприклад: <code>/goal 100</code> (щоб прибрати — <code>/goal off</code>).";
  const { error } = await admin.from("profiles").update({ goal_hours: n }).eq("id", profileId);
  if (error) return "Не вдалося зберегти ціль — виконай <code>supabase/v8.sql</code> у Supabase.";
  return `🎯 Ціль на рік: <b>${n} год</b>. Прогрес — у /stats і на головній сайту.`;
}

export async function deadlinesView(admin: DB, ws: string): Promise<View> {
  const now = new Date(), end = new Date(now.getTime() + 21 * 86400_000);
  const { data } = await admin.from("events").select("id,title,registration_deadline").eq("workspace_id", ws).in("status", ["idea"])
    .gte("registration_deadline", now.toISOString()).lte("registration_deadline", end.toISOString()).order("registration_deadline").limit(10);
  if (!data?.length) return { text: "⏰ <b>Дедлайни реєстрації</b>\n\nУ найближчі 3 тижні дедлайнів нема 🎉", keyboard: [MENU] };
  return {
    text: "⏰ <b>Дедлайни реєстрації (21 день)</b>\n\n" + data.map((e: any) => `• <b>${esc(e.title)}</b>\n   до ${fmtDateTime(e.registration_deadline, true)}`).join("\n"),
    keyboard: [...data.map((e: any) => [{ text: `📌 ${trunc(e.title, 40)}`, callback_data: `e:${e.id}` }]), MENU],
  };
}

export async function noCertView(admin: DB, ws: string): Promise<View> {
  const { data } = await admin.from("events").select("id,title,starts_at,event_files(kind)").eq("workspace_id", ws).in("status", ["attended", "completed"])
    .order("starts_at", { ascending: false, nullsFirst: false }).limit(60);
  const miss = (data ?? []).filter((e: any) => !e.event_files?.some((f: any) => f.kind === "certificate")).slice(0, 10);
  if (!miss.length) return { text: "🎓 <b>Без сертифіката</b>\n\nУсі завершені заходи мають сертифікат ✨", keyboard: [MENU] };
  return {
    text: "🎓 <b>Немає сертифіката</b>\nОбери захід і надішли файл/фото сертифіката — я прикріплю його.\n\n" + miss.map((e: any) => `• ${esc(e.title)}`).join("\n"),
    keyboard: [...miss.map((e: any) => [{ text: `📎 ${trunc(e.title, 40)}`, callback_data: `e:${e.id}` }]), MENU],
  };
}

export async function doneView(admin: DB, ws: string): Promise<View> {
  const now = new Date().toISOString();
  const { data } = await admin.from("events").select("id,title,starts_at").eq("workspace_id", ws).eq("status", "registered")
    .or(`starts_at.lt.${now},and(starts_at.is.null,ends_at.lt.${now})`).order("starts_at", { ascending: false, nullsFirst: false }).limit(8);
  if (!data?.length) return { text: "⏳ <b>Що з минулими?</b>\n\nВсі минулі заходи вже відмічені ✅", keyboard: [MENU] };
  const kb: Keyboard = [];
  for (const e of data as any[]) {
    kb.push([{ text: `📌 ${trunc(e.title, 44)}`, callback_data: `e:${e.id}` }]);
    kb.push([{ text: "✅ Завершено", callback_data: `s:${e.id}:completed` }, { text: "⏭ Пропустила", callback_data: `s:${e.id}:missed` }]);
  }
  kb.push(MENU);
  return { text: "⏳ <b>Минули — що з ними?</b>\nВідміть результат кнопками.\n\n" + (data as any[]).map((e) => `• ${esc(e.title)} (${fmtDateTime(e.starts_at, true)})`).join("\n"), keyboard: kb };
}

export async function portfolioView(admin: DB, profileId: string, app: string): Promise<View> {
  const { data } = await admin.from("profiles").select("portfolio_token").eq("id", profileId).maybeSingle();
  const tok = (data as any)?.portfolio_token as string | undefined;
  let t = "🎓 <b>Портфоліо</b>\nУсі завершені заходи на одній сторінці з кнопкою «Друк / PDF».";
  const kb: Keyboard = [];
  if (app.startsWith("https://")) kb.push([{ text: "🎓 Відкрити портфоліо", url: `${app}/portfolio` }]);
  if (tok) t += `\n\n🔗 Публічне посилання:\n${esc(app)}/p/${tok}`;
  else t += "\n\nПублічне посилання вимкнено — увімкнути можна на сайті: Налаштування → Портфоліо.";
  kb.push(MENU);
  return { text: t, keyboard: kb };
}
