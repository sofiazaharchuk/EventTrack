"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { applyTheme } from "@/lib/theme";

/** Гарячі клавіші (працюють на будь-якій розкладці, бо читають фізичну клавішу):
 *  N — новий захід; T — перемкнути тему; G, потім H/E/C/R/S — Головна, Заходи, Календар, Звіти, Налаштування. Пошук: Ctrl+K або «/». */
const GO: Record<string, string> = { KeyH: "/", KeyE: "/events", KeyC: "/calendar", KeyR: "/reports", KeyS: "/settings" };

export function Shortcuts() {
  const router = useRouter();
  useEffect(() => {
    let armed = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (armed && Date.now() - armed < 1200 && GO[e.code]) { armed = 0; e.preventDefault(); router.push(GO[e.code]); return; }
      armed = 0;
      if (e.code === "KeyN") { e.preventDefault(); router.push("/events/new"); }
      else if (e.code === "KeyG") armed = Date.now();
      else if (e.code === "KeyT") { const dark = document.documentElement.getAttribute("data-theme") !== "light"; applyTheme(dark ? "light" : "dark"); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [router]);
  return null;
}
