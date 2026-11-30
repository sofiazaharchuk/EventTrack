"use client";
import { useRef } from "react";

type Tpl = { label: string; fields: Record<string, string | boolean> };

const TEMPLATES: Tpl[] = [
  { label: "🏆 Хакатон", fields: { type: "hackathon", status: "registered", my_role: "participant" } },
  { label: "🎓 Онлайн-курс", fields: { type: "course", status: "registered", my_role: "participant", is_online: true } },
  { label: "🎤 Конференція", fields: { type: "conference", status: "registered", my_role: "listener" } },
  { label: "📺 Вебінар", fields: { type: "webinar", status: "registered", my_role: "listener", is_online: true, hours: "1" } },
  { label: "🛠 Воркшоп", fields: { type: "workshop", status: "registered", my_role: "participant" } },
  { label: "🥇 Олімпіада / змагання", fields: { type: "olympiad", status: "registered", my_role: "participant" } },
  { label: "🎙 Я виступаю", fields: { type: "conference", status: "registered", my_role: "speaker" } },
  { label: "💡 Просто цікаво", fields: { status: "idea" } },
];

/** Шаблони нового заходу: одним натиском виставляють тип, статус, роль і формат у формі. */
export function TemplatePicker() {
  const ref = useRef<HTMLDivElement>(null);

  function apply(t: Tpl) {
    const form = ref.current?.closest("form");
    if (!form) return;
    for (const [name, value] of Object.entries(t.fields)) {
      const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
      if (!el) continue;
      if (typeof value === "boolean") (el as HTMLInputElement).checked = value;
      else el.value = value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    (form.elements.namedItem("title") as HTMLInputElement | null)?.focus();
  }

  return (
    <div ref={ref}>
      <label>Швидкий шаблон</label>
      <div className="row" style={{ gap: 6 }}>
        {TEMPLATES.map((t) => (
          <button key={t.label} type="button" className="btn sm" onClick={() => apply(t)}>{t.label}</button>
        ))}
      </div>
    </div>
  );
}
