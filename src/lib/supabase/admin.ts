import { createClient } from "@supabase/supabase-js";

/**
 * Клієнт із service role: ОБХОДИТЬ RLS. Тільки для сервера
 * (вебхук бота, cron, нагадування, ICS-підписка). Не імпортуй у клієнтські компоненти.
 */
export function createAdmin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
