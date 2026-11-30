"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { prepareUpload, registerUploadedFile } from "@/app/actions";

const MAX = 25 * 1024 * 1024;

/** Завантаження файлів напряму в Supabase Storage (обхід ліміту 4,5 МБ на Vercel). */
export function FileUploader({ eventId, kinds }: { eventId: string; kinds: Record<string, string> }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState(Object.keys(kinds)[0]);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    const files = Array.from(ref.current?.files ?? []) as File[];
    if (!files.length) return;
    const big = files.find((f) => f.size > MAX);
    if (big) return setErr(`«${big.name}» більше 25 МБ — стисни файл або поклади на Диск і додай посилання.`);
    const supabase = createClient();
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setBusy(`Завантажую ${i + 1}/${files.length}: ${f.name}…`);
        const { path, token } = await prepareUpload(eventId, f.name, f.size);
        const { error } = await supabase.storage.from("event-files").uploadToSignedUrl(path, token, f, { contentType: f.type || undefined });
        if (error) throw new Error(error.message);
        await registerUploadedFile({ eventId, kind, path, name: f.name, mime: f.type, size: f.size });
      }
      if (ref.current) ref.current.value = "";
      router.refresh();
    } catch (ex: any) {
      setErr(String(ex?.message ?? ex).slice(0, 200));
    } finally {
      setBusy("");
    }
  }

  return (
    <form onSubmit={go} className="row noprint" style={{ marginTop: 12 }}>
      <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: "auto" }}>
        {Object.entries(kinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <input ref={ref} type="file" multiple required style={{ width: "auto" }} disabled={!!busy} />
      <button className="btn primary" disabled={!!busy}>{busy ? "⏳" : "Завантажити"}</button>
      {busy && <span className="small muted">{busy}</span>}
      {err && <span className="small" style={{ color: "var(--danger)" }}>⚠️ {err}</span>}
    </form>
  );
}
