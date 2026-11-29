import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { purgeExpired, daysLeft } from "@/lib/trash";
import { fmtDateTime } from "@/lib/time";
import { Empty } from "@/components/ui";
import { ConfirmButton } from "@/components/ConfirmButton";
import { restoreFromTrash, purgeFromTrash, emptyTrash } from "../../actions";

export default async function Trash() {
  const { supabase, workspace, canEdit } = await getCtx();
  if (canEdit) await purgeExpired(supabase, workspace.id).catch(() => 0);
  const { data, error } = await supabase
    .from("event_trash").select("id,title,starts_at,deleted_at").eq("workspace_id", workspace.id).order("deleted_at", { ascending: false }).limit(200);

  return (
    <>
      <div className="row between">
        <h1>🗑 Кошик</h1>
        {canEdit && !!data?.length && (
          <form action={emptyTrash}><ConfirmButton className="btn sm danger" message="Видалити все з кошика назавжди?">Очистити кошик</ConfirmButton></form>
        )}
      </div>
      <p className="muted small">Видалені заходи лежать тут 30 днів, потім зникають разом із файлами. Відновлення повертає теми, посилання, файли й історію.</p>

      {error ? (
        <section className="card notice">Кошик ще не налаштований: виконай у Supabase → SQL Editor файл <code>supabase/trash.sql</code>, потім онови сторінку.</section>
      ) : (
        <section className="card list">
          {data?.length ? data.map((t) => (
            <div key={t.id} className="item pastrow">
              <div className="body">
                <strong>{t.title}</strong>
                <div className="small muted">
                  {t.starts_at ? `Дата: ${fmtDateTime(t.starts_at, true)} · ` : ""}видалено {fmtDateTime(t.deleted_at, true)} · лишилось днів: {daysLeft(t.deleted_at)}
                </div>
              </div>
              {canEdit && (
                <div className="row" style={{ gap: 6 }}>
                  <form action={restoreFromTrash}><input type="hidden" name="id" value={t.id} /><button className="btn sm primary">↩ Відновити</button></form>
                  <form action={purgeFromTrash}><input type="hidden" name="id" value={t.id} /><ConfirmButton className="btn sm danger" message="Видалити назавжди разом із файлами? Це незворотно.">Назавжди</ConfirmButton></form>
                </div>
              )}
            </div>
          )) : <Empty>Кошик порожній</Empty>}
        </section>
      )}
      <p><Link href="/events" className="muted small">← До заходів</Link></p>
    </>
  );
}
