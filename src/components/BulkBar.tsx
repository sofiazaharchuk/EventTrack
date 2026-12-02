"use client";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

const ACTIONS: [string, string][] = [
  ["idea", "Статус: Цікаво"], ["registered", "Статус: Зареєстровано"], ["attended", "Статус: Відвідано"],
  ["completed", "Статус: Завершено"], ["missed", "Статус: Пропущено"], ["cancelled", "Статус: Скасовано"], ["trash", "Перенести в кошик"],
];

/** Режим масових дій: «Вибрати» показує прапорці біля кожного заходу, далі — змінити статус чи перенести в кошик одразу для всіх вибраних.
 *  Прапорці й кнопки прив'язані до окремої форми #bulkform через атрибут form (вкладених форм у списку нема). */
export function BulkBar() {
  const [on, setOn] = useState(false);
  const [n, setN] = useState(0);

  const boxes = () => Array.from(document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulkform"]'));
  useEffect(() => {
    document.body.dataset.bulk = on ? "1" : "";
    if (!on) boxes().forEach((b) => (b.checked = false));
    const count = () => setN(boxes().filter((b) => b.checked).length);
    document.addEventListener("change", count);
    count();
    return () => { document.removeEventListener("change", count); delete document.body.dataset.bulk; };
  }, [on]);

  return (
    <>
      <button type="button" className={`btn${on ? " primary" : ""}`} onClick={() => setOn((v) => !v)}><Icon n="checkc" s={16} /> {on ? "Готово" : "Вибрати"}</button>
      {on && (
        <div className="bulkbar" role="toolbar" aria-label="Масові дії" style={{ display: "flex", position: "fixed", left: 12, right: 12, bottom: "calc(12px + env(safe-area-inset-bottom))", top: "auto", margin: 0, zIndex: 40, boxShadow: "0 20px 50px -20px rgba(0,0,0,.6)" }}>
          <label className="row" style={{ gap: 6, margin: 0, color: "var(--text)" }}>
            <input type="checkbox" style={{ width: 18, height: 18 }} onChange={(e) => { boxes().forEach((b) => (b.checked = e.target.checked)); setN(e.target.checked ? boxes().length : 0); }} /> Усі
          </label>
          <b>Вибрано: {n}</b>
          <select name="act" form="bulkform" defaultValue="registered" aria-label="Дія">
            {ACTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <button type="submit" form="bulkform" className="btn primary" disabled={!n}
            onClick={(e) => { const act = (document.querySelector('select[name="act"][form="bulkform"]') as HTMLSelectElement | null)?.value; if (act === "trash" && !confirm(`Перенести в кошик: ${n}? Їх можна відновити протягом 30 днів.`)) e.preventDefault(); }}>
            Застосувати
          </button>
        </div>
      )}
    </>
  );
}
