import { createBrowserClient } from "@supabase/ssr";
import { supaUrl, supaKey } from "./env";

export function createClient() {
  return createBrowserClient(
    supaUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supaKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  );
}
