"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";

type Item = { key: string; icon: string; label: string; hint?: string; href: string };
const ACTIONS: Item[] = [
  { key: "new", icon: "plus", label: "Новий захід", href: "/events/new" },
  { key: "events", icon: "list", label: "Усі заходи", href: "/events" },
  { key: "board", icon: "board", label: "Дошка (канбан)", href: "/board" },
  { key: "cal", icon: "cal", label: "Календар", href: "/calendar" },
  { key: "rep", icon: "chart", label: "Звіти", href: "/reports" },
  { key: "pf", icon: "award", label: "Портфоліо", href: "/portfolio" },
  { key: "trash", icon: "trash", label: "Кошик", href: "/trash" },
  { key: "set", icon: "sliders", label: "Налаштування", href: "/settings" },
];

/** Палітра команд: Ctrl/⌘+K або «/» — пошук заходів і швидкі переходи. */
export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Item[]>([]);
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target as HTMLElement | null)?.isContentEditable;
      // e.code не залежить від розкладки (в українській «K» = «л»), capture — щоб браузер не перехопив Ctrl+K
      if ((e.ctrlKey || e.metaKey) && (e.code === "KeyK" || e.key.toLowerCase() === "k")) { e.preventDefault(); e.stopPropagation(); setOpen((o) => !o); }
      else if ((e.code === "Slash" || e.key === "/") && !typing && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setOpen(true); }
      else if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("open-palette", onOpen);
    return () => { window.removeEventListener("keydown", onKey, true); window.removeEventListener("open-palette", onOpen); };
  }, []);

  useEffect(() => { if (open) { setQ(""); setFound([]); setSel(0); setTimeout(() => input.current?.focus(), 30); } }, [open]);

  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const j = await r.json();
        setFound((j.items ?? []).map((e: any) => ({ key: e.id, icon: "cal", label: e.title, href: `/events/${e.id}` })));
        setSel(0);
      } catch { /* ignore */ }
    }, 180);
    return () => clearTimeout(t);
  }, [q]);

  const acts = q ? ACTIONS.filter((a) => a.label.toLowerCase().includes(q.toLowerCase())) : ACTIONS;
  const list = [...found, ...acts];
  const go = (it?: Item) => { if (!it) return; setOpen(false); router.push(it.href); };

  if (!open) return null;
  return (
    <div className="cp-back" onMouseDown={() => setOpen(false)}>
      <div className="cp" role="dialog" aria-label="Пошук" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Шукай захід або перейди до розділу…"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(list.length - 1, s + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
            else if (e.key === "Enter") { e.preventDefault(); go(list[sel]); }
          }}
        />
        <div className="cp-list">
          {list.length === 0 && <div className="cp-empty">Нічого не знайдено</div>}
          {list.map((it, i) => (
            <div key={it.key}>
              {i === 0 && found.length > 0 && <div className="cp-sec">Заходи</div>}
              {i === found.length && acts.length > 0 && <div className="cp-sec">{found.length ? "Розділи й дії" : q ? "Розділи й дії" : "Швидкі дії"}</div>}
              <button className={`cp-item${i === sel ? " on" : ""}`} onMouseEnter={() => setSel(i)} onClick={() => go(it)}>
                <span className="cp-ic"><Icon n={it.icon} s={17} /></span><span className="cp-l">{it.label}</span>
                {i === sel && <kbd>↵</kbd>}
              </button>
            </div>
          ))}
        </div>
        <div className="cp-foot">↑↓ вибір · Enter відкрити · Esc закрити</div>
      </div>
    </div>
  );
}

export function PaletteIcon() {
  return (
    <button type="button" className="hdsearch" onClick={() => window.dispatchEvent(new Event("open-palette"))} aria-label="Пошук"><Icon n="search" s={18} /></button>
  );
}

export function PaletteButton() {
  return (
    <button type="button" className="topsearch" onClick={() => window.dispatchEvent(new Event("open-palette"))} aria-label="Пошук">
      <span className="ts-i"><Icon n="search" s={17} /></span><span className="ts-t">Шукай заходи, розділи, дії…</span><kbd>Ctrl K</kbd>
    </button>
  );
}
