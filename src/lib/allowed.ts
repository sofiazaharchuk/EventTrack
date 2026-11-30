/** Список дозволених пошт для реєстрації/входу (ALLOWED_EMAILS через кому). Порожній список — реєстрація відкрита. */
export function emailAllowed(email?: string | null): boolean {
  const list = (process.env.ALLOWED_EMAILS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return true;
  return !!email && list.includes(email.toLowerCase());
}
