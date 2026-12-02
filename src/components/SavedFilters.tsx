"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

type Saved = { name: string; qs: string };
const KEY = "eventlog:filters";

const read = (): Saved[] => {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => x && typeof x.name === "string" && typeof x.qs === "string") : []; } catch { return []; }
};
const write = (list: Saved[]) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 12))); } catch { /* сховище недоступне */ } };

/** Збережені фільтри списку заходів (зберігаються в цьому браузері): «Python цього року», «Без сертифіката» тощо. */
export function SavedFilters() {
  const pathname = usePathname();
  const sp = useSearchParams();
  const [list, setList] = useState<Saved[]>([]);
  useEffect(() => setList(read()), []);

  const clean = new URLSearchParams(sp.toString());
  clean.delete("bulk"); // тимчасовий параметр повідомлення, у фільтр не потрапляє
  const qs = clean.toString();
  const active = list.find((x) => x.qs === qs);

  function save() {
    if (!qs) return;
    const name = window.prompt("Як назвати цей фільтр?", "")?.trim().slice(0, 30);
    if (!name) return;
    const next = [...list.filter((x) => x.qs !== qs && x.name !== name), { name, qs }];
    setList(next); write(next);
  }
  function remove(s: Saved) {
    const next = list.filter((x) => x !== s);
    setList(next); write(next);
  }

  if (!list.length && !qs) return null;
  return (
    <div className="row noprint" style={{ gap: 6, marginBottom: 10 }}>
      {list.map((s) => (
        <span key={s.name} className="row" style={{ gap: 2 }}>
          <Link className={`btn sm${active === s ? " primary" : ""}`} href={`${pathname}?${s.qs}`}>{s.name}</Link>
          <button type="button" className="btn sm" aria-label={`Видалити фільтр ${s.name}`} onClick={() => remove(s)}>×</button>
        </span>
      ))}
      {qs && !active && <button type="button" className="btn sm" onClick={save}>Зберегти цей фільтр</button>}
    </div>
  );
}
