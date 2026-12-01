"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Гарячі клавіші (працюють на будь-якій розкладці, бо читають фізичну клавішу):
 *  N — новий захід; G, потім H/E/C/R/S — Головна, Заходи, Календар, Звіти, Налаштування. Пошук: Ctrl+K або «/». */
const GO: Record<string, string> = { KeyH: "/", KeyE: "/events", KeyC: "/calendar", KeyR: "/reports", KeyS: "/settings" };

export function Shortcuts() {
  const router = useRouter();
  useEffect(() => {
    let armed = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (document.querySelector(".cp")) return; // відкрита панель пошуку
      if (armed && Date.now() - armed < 1200 && GO[e.code]) { armed = 0; e.preventDefault(); router.push(GO[e.code]); return; }
      armed = 0;
      if (e.code === "KeyN") { e.preventDefault(); router.push("/events/new"); }
      else if (e.code === "KeyG") armed = Date.now();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  return null;
}
