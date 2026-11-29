import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Посилання з Telegram: підтверджує токен скидання, відкриває сесію й веде на форму зміни пароля.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token_hash = url.searchParams.get("token_hash");
  const origin = process.env.NEXT_PUBLIC_APP_URL || url.origin;
  if (token_hash) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash });
    if (!error) return NextResponse.redirect(`${origin}/settings?pw=reset#password`);
  }
  return NextResponse.redirect(`${origin}/login?error=link`);
}
