"use client";
import { useEffect, useState } from "react";
import { applyTheme, currentMode, type ThemeMode } from "@/lib/theme";
import { Icon } from "./Icon";

const OPTIONS: [ThemeMode, string, string][] = [["dark", "Темна", "moon"], ["light", "Світла", "sun"], ["system", "Як у системі", "phone"]];

/** Перемикач теми для Налаштувань: темна (за замовчуванням), світла або як у системі. */
export function ThemeSwitch() {
  const [mode, setMode] = useState<ThemeMode>("dark");
  useEffect(() => setMode(currentMode()), []);
  useEffect(() => {
    if (mode !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [mode]);
  return (
    <div className="seg" role="radiogroup" aria-label="Тема оформлення">
      {OPTIONS.map(([m, label, icon]) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? "on" : ""} onClick={() => { setMode(m); applyTheme(m); }}>
          <Icon n={icon} s={16} />{label}
        </button>
      ))}
    </div>
  );
}

/** Кнопка-іконка у меню: швидко перемикає темну ↔ світлу. */
export function ThemeButton() {
  const [dark, setDark] = useState(true);
  useEffect(() => {
    const read = () => setDark(document.documentElement.getAttribute("data-theme") !== "light");
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, []);
  return (
    <button type="button" className="themebtn" aria-label={dark ? "Увімкнути світлу тему" : "Увімкнути темну тему"} title="Тема (T)"
      onClick={() => applyTheme(dark ? "light" : "dark")}>
      <Icon n={dark ? "sun" : "moon"} s={17} />
    </button>
  );
}
