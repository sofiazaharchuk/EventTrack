import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { emailAllowed } from "@/lib/allowed";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const origin = process.env.NEXT_PUBLIC_APP_URL || url.origin;

  const oauthErr = url.searchParams.get("error_description");
  if (oauthErr) return NextResponse.redirect(`${origin}/login?error=google&msg=${encodeURIComponent(oauthErr)}`);

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data: u } = await supabase.auth.getUser();
      if (!emailAllowed(u.user?.email)) {
        await supabase.auth.signOut();
        return NextResponse.redirect(`${origin}/login?error=google&msg=${encodeURIComponent("Цієї пошти нема в списку дозволених.")}`);
      }
      return NextResponse.redirect(`${origin}/`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=link`);
}
