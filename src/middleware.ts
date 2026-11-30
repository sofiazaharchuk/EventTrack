import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supaUrl, supaKey } from "@/lib/supabase/env";

// Сторінки без входу: логін, callback, вебхук бота, ICS-підписка (секретний токен), cron (Bearer).
const PUBLIC_PREFIXES = ["/login", "/welcome", "/privacy", "/terms", "/status", "/auth", "/api/telegram", "/api/calendar", "/api/cron", "/api/health", "/p/"];

export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });

  let url: string, anon: string;
  try {
    url = supaUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
    anon = supaKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "NEXT_PUBLIC_SUPABASE_ANON_KEY");
  } catch (e: any) {
    // Зрозуміла діагностика замість «MIDDLEWARE_INVOCATION_FAILED» (самі значення не показуємо)
    return new NextResponse("Помилка налаштування: " + (e?.message ?? e), { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const supabase = createServerClient(
    url,
    anon,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    },
  );

  // Оновлює сесію (refresh token) і дає користувача
  // getClaims перевіряє JWT локально (без запиту в мережу); getUser — запасний варіант для старих версій
  let user: { id: string } | null = null;
  const auth: any = supabase.auth;
  if (typeof auth.getClaims === "function") {
    const { data } = await auth.getClaims();
    if (data?.claims?.sub) user = { id: data.claims.sub };
  } else {
    const { data } = await supabase.auth.getUser();
    if (data.user) user = { id: data.user.id };
  }

  const path = req.nextUrl.pathname;
  const isPublic = PUBLIC_PREFIXES.some((p) => path.startsWith(p));

  if (!user && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = path === "/" ? "/welcome" : "/login"; // новим відвідувачам — лендинг, решті — вхід
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (user && path === "/login") {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|.*\\.(?:svg|png|jpg|jpeg|ico|webp)$).*)"],
};
