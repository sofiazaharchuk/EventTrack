export type ThemeMode = "dark" | "light" | "system";

/** Застосовує тему до <html> і запам'ятовує вибір. За замовчуванням — темна. */
export function applyTheme(mode: ThemeMode) {
  try { localStorage.setItem("theme", mode); } catch { /* сховище недоступне */ }
  const t = mode === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
  const d = document.documentElement;
  d.setAttribute("data-theme", t);
  d.setAttribute("data-theme-mode", mode);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#f4f6fc" : "#070a16");
}

export function currentMode(): ThemeMode {
  try { const m = localStorage.getItem("theme"); return m === "light" || m === "system" ? m : "dark"; } catch { return "dark"; }
}
