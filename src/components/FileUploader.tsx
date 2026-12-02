"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { prepareUpload, registerUploadedFile } from "@/app/actions";
import { Icon } from "./Icon";

const MAX = 25 * 1024 * 1024;
const PARALLEL = 3;

type Item = { id: string; file: File; kind: string; state: "wait" | "up" | "ok" | "err"; error?: string };

const fmt = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(n / 1024))} КБ`);

/** Підбирає тип файлу з дозволених у цьому блоці: фото → «Фото», презентації → «Презентація», «сертифікат» у назві → «Сертифікат». */
function guessKind(f: File, allowed: string[], fallback: string): string {
  const pick = (k: string) => (allowed.includes(k) ? k : fallback);
  const n = f.name.toLowerCase();
  if (/сертифікат|certificate|diploma|диплом/.test(n)) return pick("certificate");
  if (f.type.startsWith("image/")) return pick("photo");
  if (/\.(pptx?|key|odp)$/.test(n)) return pick("presentation");
  return fallback;
}

/**
 * Завантаження кількох файлів за раз напряму в Supabase Storage (обхід ліміту 4,5 МБ на Vercel):
 * перетягування мишею, вибір кількох файлів, вставка з буфера (Ctrl+V), по 3 файли паралельно,
 * помилка одного файлу не зупиняє решту, невдалі можна повторити.
 */
export function FileUploader({ eventId, kinds }: { eventId: string; kinds: Record<string, string> }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const keys = Object.keys(kinds);
  const [kind, setKind] = useState(keys[0]);
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const [over, setOver] = useState(false);
  const [note, setNote] = useState("");
  const hoverRef = useRef(false); // на сторінці два завантажувачі — вставку з буфера бере той, над яким курсор
  const itemsRef = useRef<Item[]>([]);
  itemsRef.current = items;

  const patch = (id: string, p: Partial<Item>) => setItems((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const add = useCallback((list: File[]) => {
    if (!list.length) return;
    setNote("");
    setItems((cur) => {
      const seen = new Set(cur.map((x) => `${x.file.name}:${x.file.size}`));
      const fresh: Item[] = [];
      let skipped = 0;
      for (const f of list) {
        if (seen.has(`${f.name}:${f.size}`)) { skipped++; continue; }
        seen.add(`${f.name}:${f.size}`);
        fresh.push({
          id: crypto.randomUUID(), file: f, kind: guessKind(f, keys, kind),
          state: f.size > MAX ? "err" : "wait",
          error: f.size > MAX ? "більше 25 МБ — стисни або додай посилання на Диск" : undefined,
        });
      }
      if (skipped) setNote(`Пропущено дублікатів: ${skipped}`);
      return [...cur, ...fresh];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // вставка зображень/файлів з буфера (Ctrl+V), поки курсор не в полі вводу
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (!hoverRef.current) return;
      const files = Array.from(e.clipboardData?.files ?? []) as File[];
      if (files.length) { e.preventDefault(); add(files); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [add]);

  async function uploadOne(it: Item) {
    const supabase = createClient();
    patch(it.id, { state: "up", error: undefined });
    try {
      const { path, token } = await prepareUpload(eventId, it.file.name, it.file.size);
      const { error } = await supabase.storage.from("event-files").uploadToSignedUrl(path, token, it.file, { contentType: it.file.type || undefined });
      if (error) throw new Error(error.message);
      await registerUploadedFile({ eventId, kind: it.kind, path, name: it.file.name, mime: it.file.type, size: it.file.size });
      patch(it.id, { state: "ok" });
    } catch (ex: any) {
      patch(it.id, { state: "err", error: String(ex?.message ?? ex).slice(0, 160) });
    }
  }

  async function start() {
    const queue = itemsRef.current.filter((x) => x.state === "wait" || (x.state === "err" && x.file.size <= MAX));
    if (!queue.length || running) return;
    setRunning(true);
    setNote("");
    let next = 0;
    const worker = async () => {
      while (next < queue.length) await uploadOne(queue[next++]);
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
    setRunning(false);
    router.refresh();
    // уже завантажені прибираємо зі списку через мить, невдалі лишаємо для повтору
    setTimeout(() => setItems((cur) => cur.filter((x) => x.state !== "ok")), 1500);
  }

  const waiting = items.filter((x) => x.state === "wait").length;
  const failed = items.filter((x) => x.state === "err" && x.file.size <= MAX).length;
  const done = items.filter((x) => x.state === "ok").length;
  const total = items.reduce((s, x) => s + x.file.size, 0);

  return (
    <div className="noprint" style={{ marginTop: 12 }} onMouseEnter={() => (hoverRef.current = true)} onMouseLeave={() => (hoverRef.current = false)}>
      <div
        ref={zoneRef}
        className={`dropzone${over ? " over" : ""}`}
        onClick={() => !running && inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!running) add(Array.from(e.dataTransfer.files)); }}
        role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
      >
        <b className="row" style={{ gap: 8, justifyContent: "center" }}><Icon n="upload" s={18} /> Перетягни файли сюди або натисни, щоб обрати</b>
        <span className="small muted">Можна кілька одразу · до 25 МБ кожен · Ctrl+V — вставити з буфера, коли курсор над цим блоком</span>
        <input
          ref={inputRef} type="file" multiple hidden
          onChange={(e) => { add(Array.from(e.target.files ?? []) as File[]); e.target.value = ""; }}
        />
      </div>

      {items.length > 0 && (
        <div className="uplist">
          {items.map((it) => (
            <div key={it.id} className={`uprow ${it.state}`}>
              <span className="upst"><Icon n={it.state === "ok" ? "check" : it.state === "err" ? "alert" : it.state === "up" ? "clock" : "file"} s={15} /></span>
              <span className="upname" title={it.file.name}>{it.file.name}</span>
              <span className="small muted">{fmt(it.file.size)}</span>
              {keys.length > 1 && (
                <select value={it.kind} disabled={running || it.state === "ok"} onChange={(e) => patch(it.id, { kind: e.target.value })} style={{ width: "auto", padding: "4px 8px" }}>
                  {keys.map((k) => <option key={k} value={k}>{kinds[k]}</option>)}
                </select>
              )}
              {!running && it.state !== "ok" && (
                <button type="button" className="btn sm" aria-label="Прибрати" onClick={() => setItems((cur) => cur.filter((x) => x.id !== it.id))}>×</button>
              )}
              {it.error && <div className="small uperr">{it.error}</div>}
            </div>
          ))}
          <div className="row" style={{ marginTop: 8 }}>
            <button type="button" className="btn primary" disabled={running || (!waiting && !failed)} onClick={start}>
              {running ? `Завантажую… ${done}/${items.length}` : failed && !waiting ? `Повторити (${failed})` : `Завантажити (${waiting + failed})`}
            </button>
            {!running && <button type="button" className="btn" onClick={() => setItems([])}>Очистити</button>}
            <span className="small muted">{items.length} файл(ів) · {fmt(total)}</span>
          </div>
        </div>
      )}
      {note && <div className="small muted" style={{ marginTop: 6 }}>{note}</div>}
    </div>
  );
}
