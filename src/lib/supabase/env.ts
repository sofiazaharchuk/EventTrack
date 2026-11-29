// Очищає значення змінних середовища (пробіли, переноси рядків, лапки) і перевіряє адресу Supabase.
// Важливо: NEXT_PUBLIC_* треба читати як process.env.NEXT_PUBLIC_X (літерально), тож значення передаємо сюди.
export function cleanEnv(v?: string): string {
  return (v ?? "").trim().replace(/^["'`]+|["'`]+$/g, "").trim();
}

export function supaUrl(raw?: string): string {
  let u = cleanEnv(raw).replace(/\/+$/, "");
  if (u && !/^https?:\/\//i.test(u)) u = "https://" + u;
  try {
    const p = new URL(u);
    if (p.protocol !== "https:" && p.protocol !== "http:") throw new Error("protocol");
    return u;
  } catch {
    const hint = raw === undefined ? "змінної NEXT_PUBLIC_SUPABASE_URL немає" : `довжина ${raw.length}, початок «${raw.slice(0, 8)}»`;
    throw new Error(`Некоректна адреса Supabase у NEXT_PUBLIC_SUPABASE_URL (${hint}). Має бути https://<id>.supabase.co`);
  }
}

export function supaKey(raw: string | undefined, name: string): string {
  const k = cleanEnv(raw);
  if (!k) throw new Error(`Не задано змінну ${name}`);
  return k;
}
