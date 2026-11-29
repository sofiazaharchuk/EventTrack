import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supaUrl, supaKey } from "./env";

/** Клієнт від імені поточного користувача (діє RLS). */
export async function createClient() {
  const store = await cookies();
  return createServerClient(
    supaUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
    supaKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // виклик із Server Component — оновлення cookie робить middleware
          }
        },
      },
    },
  );
}
