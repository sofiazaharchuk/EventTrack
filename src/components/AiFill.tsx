"use client";
import { useRef, useState } from "react";
import { prefillFromText } from "@/app/actions";
import { Icon } from "./Icon";

type Topic = { id: string; name: string };

/** «✨ Заповнити за допомогою ШІ»: встав текст афіші, повідомлення чи посилання — форма нижче заповниться сама (нічого не зберігається, доки не натиснеш «Зберегти»). */
export function AiFill({ topics }: { topics: Topic[] }) {
  const root = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);

  async function run() {
    const form = root.current?.closest("form");
    if (!form || busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await prefillFromText(text);
      if (!r.ok) { setMsg({ t: r.error, ok: false }); return; }
      let n = 0;
      const flash = (el: Element | null) => { el?.classList.add("aifilled"); setTimeout(() => el?.classList.remove("aifilled"), 2200); };
      for (const [name, value] of Object.entries(r.fields)) {
        const found = form.elements.namedItem(name);
        if (!found || found instanceof RadioNodeList) continue;
        const el = found as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
        if (typeof value === "boolean") (el as HTMLInputElement).checked = value;
        else el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        flash(el); n++;
      }
      const missing: string[] = [];
      for (const name of r.topics) {
        const tp = topics.find((x) => x.name.toLowerCase() === name.toLowerCase());
        const box = tp && (Array.from(form.querySelectorAll('input[name="topics"]')) as HTMLInputElement[]).find((b) => b.value === tp.id);
        if (box) { box.checked = true; flash(box.parentElement); } else missing.push(name);
      }
      const extra = missing.length ? ` Нові теми додай у Налаштуваннях: ${missing.join(", ")}.` : "";
      setMsg({ t: `Заповнено полів: ${n}. Перевір дані й натисни «Зберегти».${extra}${r.note ? " " + r.note : ""}`, ok: !r.note });
      (form.elements.namedItem("title") as HTMLInputElement | null)?.scrollIntoView({ block: "center", behavior: "smooth" });
    } catch (e: any) {
      setMsg({ t: "Не вдалося звернутися до ШІ. Спробуй ще раз або заповни форму вручну.", ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={root} className="card aifill noprint">
      <div className="row between"><b className="row" style={{ gap: 8 }}><Icon n="sparkle" s={17} /> Заповнити за допомогою ШІ</b><span className="small muted">необов’язково</span></div>
      <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={6000}
        placeholder="Встав посилання на захід, текст афіші чи повідомлення з чату — і форма нижче заповниться сама"
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(); } }} />
      <div className="row">
        <button type="button" className="btn primary" disabled={busy || text.trim().length < 3} onClick={run}>{busy ? "Читаю…" : "Заповнити форму"}</button>
        <span className="small" style={{ color: msg ? (msg.ok ? "var(--ok)" : "var(--danger)") : "var(--muted)" }} aria-live="polite">{msg ? msg.t : "Ctrl+Enter — швидко"}</span>
      </div>
    </div>
  );
}
