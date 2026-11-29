import { createClient } from "@supabase/supabase-js";
import { supaUrl, supaKey } from "./env";

/**
 * Клієнт із service role: ОБХОДИТЬ RLS. Тільки для сервера
 * (вебхук бота, cron, нагадування, ICS-підписка). Не імпортуй у клієнтські компоненти.
 */
export function createAdmin() {
  return createClient(supaUrl(process.env.NEXT_PUBLIC_SUPABASE_URL), supaKey(process.env.SUPABASE_SERVICE_ROLE_KEY, "SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
