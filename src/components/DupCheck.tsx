"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";

type Dup = { id: string; title: string; starts_at: string | null; reason: "link" | "title" };

/** Не блокує збереження: лише показує, що схожий захід уже є (перевірка під час введення). */
export function DupCheck({ excludeId }: { excludeId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [dups, setDups] = useState<Dup[]>([]);

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    let timer: ReturnType<typeof setTimeout>;
    let seq = 0;
    const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? "";
    const run = () => {
      const title = val("title").trim(), url = val("url").trim(), reg = val("registration_url").trim();
      if (title.length < 6 && !url && !reg) return setDups([]);
      const my = ++seq;
      const q = new URLSearchParams({ title, url, reg, date: val("starts_at") });
      if (excludeId) q.set("exclude", excludeId);
      fetch(`/api/events/dup?${q}`, { credentials: "same-origin" })
        .then((r) => (r.ok ? r.json() : { dups: [] }))
        .then((j) => { if (my === seq) setDups(j.dups ?? []); })
        .catch(() => {});
    };
    const onInput = () => { clearTimeout(timer); timer = setTimeout(run, 600); };
    form.addEventListener("input", onInput);
    return () => { clearTimeout(timer); form.removeEventListener("input", onInput); };
  }, [excludeId]);

  return (
    <div ref={ref}>
      {dups.length > 0 && (
        <div className="notice" role="status">
          <b>⚠️ Схоже, такий захід уже є:</b>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {dups.map((d) => (
              <li key={d.id}>
                <Link href={`/events/${d.id}`} target="_blank">{d.title}</Link>{" "}
                <span className="muted small">— {d.reason === "link" ? "те саме посилання" : "схожа назва"}</span>
              </li>
            ))}
          </ul>
          <div className="small muted" style={{ marginTop: 4 }}>Якщо це інший захід — просто збережи.</div>
        </div>
      )}
    </div>
  );
}
