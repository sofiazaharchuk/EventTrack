import { notFound } from "next/navigation";
import { getCtx } from "@/lib/workspace";
import { createAdmin } from "@/lib/supabase/admin";
import { isAdminEmail } from "@/lib/errors";
import { clearErrors } from "../../actions";
import { fmtDateTime } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function Errors() {
  const { user } = await getCtx();
  if (!isAdminEmail(user.email)) notFound();
  const { data, error } = await createAdmin().from("app_errors").select("*").order("created_at", { ascending: false }).limit(100);
  return (
    <>
      <div className="row between">
        <h2 style={{ margin: 0 }}>🚨 Помилки застосунку</h2>
        <form action={clearErrors}><button className="btn sm danger">Очистити</button></form>
      </div>
      {error && <div className="notice small">Таблиці ще нема: виконай <code>supabase/errors.sql</code> у Supabase SQL Editor. ({error.message})</div>}
      {!error && !data?.length && <p className="muted">Помилок немає 🎉</p>}
      {(data ?? []).map((e: any) => (
        <details key={e.id} className="card">
          <summary><b>{e.source}</b> · {fmtDateTime(e.created_at, true)} · {String(e.message).slice(0, 110)}</summary>
          {e.path && <p className="small muted">{e.path}</p>}
          <pre className="small" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{e.message}{e.stack ? "\n\n" + e.stack : ""}</pre>
        </details>
      ))}
    </>
  );
}
