import Link from "next/link";
import { notFound } from "next/navigation";
import { getCtx } from "@/lib/workspace";
import { EVENT_TYPES, FILE_KINDS, LINK_KINDS, MY_ROLES, type EventRow, type TopicLite } from "@/lib/types";
import { fmtDateTime } from "@/lib/time";
import { googleCalendarUrl } from "@/lib/ics";
import { FileUploader } from "@/components/FileUploader";
import { addLink, deleteEvent, setEventStatus, deleteFile, deleteLink, addComment, deleteComment, toggleGoing, duplicateEvent } from "../../../actions";
import { EventForm } from "@/components/EventForm";
import { ConfirmButton } from "@/components/ConfirmButton";
import { ExtLink, StatusBadge, TopicChip, Empty } from "@/components/ui";
import { Icon } from "@/components/Icon";

const TABS = [
  ["overview", "Огляд"],
  ["certs", "Сертифікати"],
  ["files", "Матеріали"],
  ["links", "Посилання"],
  ["discuss", "Обговорення"],
  ["history", "Історія"],
  ["edit", "Редагувати"],
] as const;

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const tab = (await searchParams).tab ?? "overview";
  const { supabase, user, workspace, canEdit } = await getCtx();

  const { data } = await supabase
    .from("events")
    .select("*, event_topics(topics(id,name,color)), event_files(*), event_links(*)")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!data) notFound();

  const ev = data as any;
  const topics = (ev.event_topics ?? []).map((x: any) => x.topics).filter(Boolean) as TopicLite[];
  const files: any[] = ev.event_files ?? [];
  const links: any[] = ev.event_links ?? [];
  let updates: any[] = [];
  if (tab === "history") {
    const { data: u } = await supabase
      .from("event_updates")
      .select("id,source,summary,created_at")
      .eq("event_id", id)
      .order("created_at", { ascending: false })
      .limit(50);
    updates = u ?? [];
  }

  // обговорення й «хто йде» (потрібен supabase/v9.sql)
  let comments: any[] = [];
  let going: any[] = [];
  let discussErr = false;
  if (tab === "discuss") {
    const [c, g] = await Promise.all([
      supabase.from("event_comments").select("id,user_id,body,created_at,profiles(display_name,email)").eq("event_id", id).order("created_at", { ascending: true }).limit(200),
      supabase.from("event_going").select("user_id,profiles(display_name,email)").eq("event_id", id),
    ]);
    if (c.error || g.error) discussErr = true;
    comments = (c.data as any[]) ?? [];
    going = (g.data as any[]) ?? [];
  }
  const who = (p: any) => p?.display_name || (p?.email ? String(p.email).split("@")[0] : "Хтось");

  // підписані посилання на файли (годину)
  const signed = new Map<string, string>();
  if (files.length && (tab === "certs" || tab === "files")) {
    const { data: s } = await supabase.storage.from("event-files").createSignedUrls(files.map((f) => f.storage_path), 3600);
    s?.forEach((x, i) => x.signedUrl && signed.set(files[i].id, x.signedUrl));
  }
  const certs = files.filter((f) => f.kind === "certificate");
  const others = files.filter((f) => f.kind !== "certificate");
  const gcal = googleCalendarUrl(ev);

  const FileList = ({ list }: { list: any[] }) =>
    list.length ? (
      <table>
        <tbody>
          {list.map((f) => (
            <tr key={f.id}>
              <td>
                {signed.get(f.id) ? <a href={signed.get(f.id)} target="_blank" rel="noopener noreferrer">{f.file_name}</a> : f.file_name}
                <div className="small muted">{FILE_KINDS[f.kind]} · {Math.round((f.size ?? 0) / 1024)} КБ</div>
              </td>
              <td style={{ textAlign: "right" }}>
                {canEdit && (
                  <form action={deleteFile}>
                    <input type="hidden" name="id" value={f.id} /><input type="hidden" name="event_id" value={id} />
                    <button className="btn sm danger">Видалити</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      <Empty>Поки порожньо</Empty>
    );

  const UploadForm = ({ kinds }: { kinds: string[] }) =>
    canEdit ? <FileUploader eventId={id} kinds={Object.fromEntries(kinds.map((k) => [k, FILE_KINDS[k]]))} /> : null;

  return (
    <>
      <div className="row between">
        <div>
          <h1>{ev.title}</h1>
          <div className="row small muted">
            <StatusBadge status={ev.status} />
            <span>{EVENT_TYPES[ev.type]}</span><span>· {MY_ROLES[ev.my_role]}</span>
            {topics.map((t) => <TopicChip key={t.id} t={t} />)}
          </div>
        </div>
        <div className="row noprint">
          {canEdit && ev.status !== "completed" && (
            <form action={setEventStatus}>
              <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="completed" />
              <button className="btn primary done"><Icon n="checkc" s={16} /> Позначити завершеним</button>
            </form>
          )}
          {canEdit && ev.status === "completed" && (
            <form action={setEventStatus}>
              <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="registered" />
              <button className="btn" title="Повернути статус «Зареєстровано»">↩ Ще не завершено</button>
            </form>
          )}
          {canEdit && ["idea", "registered"].includes(ev.status) && (
            <form action={setEventStatus}>
              <input type="hidden" name="id" value={id} /><input type="hidden" name="status" value="attended" />
              <button className="btn"><Icon n="eye" s={16} /> Відвідано</button>
            </form>
          )}
          {canEdit && (
            <form action={duplicateEvent}>
              <input type="hidden" name="id" value={id} />
              <button className="btn" title="Створити копію (для регулярних заходів): без дат і файлів"><Icon n="copy" s={16} /> Дублювати</button>
            </form>
          )}
          {canEdit && (
            <form action={deleteEvent}>
              <input type="hidden" name="id" value={id} />
              <ConfirmButton className="btn danger" message="Перенести захід у кошик? Його можна відновити протягом 30 днів."><Icon n="trash" s={16} /> У кошик</ConfirmButton>
            </form>
          )}
          {gcal ? (
            <a className="btn primary" href={gcal} target="_blank" rel="noopener noreferrer"><Icon n="cal" s={16} /> Додати в Google Calendar</a>
          ) : (
            <span className="small muted">Вкажи дату початку, щоб додати в календар</span>
          )}
        </div>
      </div>

      <nav className="tabs" style={{ marginTop: 16 }}>
        {TABS.filter(([k]) => k !== "edit" || canEdit).map(([k, label]) => (
          <Link key={k} href={`?tab=${k}`} className={tab === k ? "on" : ""}>
            {label}
            {k === "certs" && certs.length ? ` (${certs.length})` : ""}
            {k === "files" && others.length ? ` (${others.length})` : ""}
            {k === "links" && links.length ? ` (${links.length})` : ""}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <div className="card grid g2">
            <div><div className="muted small">Початок</div>{fmtDateTime(ev.starts_at)}</div>
            <div><div className="muted small">Завершення</div>{fmtDateTime(ev.ends_at)}</div>
            <div><div className="muted small">Місце</div>{ev.is_online ? "Онлайн" : ev.location ?? "—"}</div>
            <div><div className="muted small">Години</div>{ev.hours ?? "—"}</div>
            <div><div className="muted small">Результат</div>{ev.result ?? "—"}</div>
            {ev.registration_deadline && <div><div className="muted small">Дедлайн реєстрації</div>{fmtDateTime(ev.registration_deadline)}</div>}
          </div>
          {ev.description && <div className="card"><h2>Опис</h2><div style={{ whiteSpace: "pre-wrap" }}>{ev.description}</div></div>}
          <div className="card">
            <h2>Швидкі посилання</h2>
            <div className="row">
              <ExtLink href={ev.url}><Icon n="globe" s={15} /> Сторінка заходу</ExtLink>
              <ExtLink href={ev.registration_url}><Icon n="pen" s={15} /> Реєстрація</ExtLink>
              <ExtLink href={ev.drive_url}><Icon n="folder" s={15} /> Диск (матеріали/фото)</ExtLink>
              <ExtLink href={ev.published_url}><Icon n="link" s={15} /> Де опубліковано</ExtLink>
              {!ev.url && !ev.registration_url && !ev.drive_url && !ev.published_url && <span className="muted small">Не додано</span>}
            </div>
          </div>
          {ev.notes && <div className="card"><h2>Нотатки</h2><div style={{ whiteSpace: "pre-wrap" }}>{ev.notes}</div></div>}
        </>
      )}

      {tab === "certs" && (
        <div className="card"><h2>Сертифікати</h2><FileList list={certs} /><UploadForm kinds={["certificate"]} /></div>
      )}

      {tab === "files" && (
        <div className="card"><h2>Презентації, фото, матеріали</h2><FileList list={others} /><UploadForm kinds={["presentation", "material", "photo", "other"]} /></div>
      )}

      {tab === "discuss" && (
        <div className="card">
          {discussErr ? (
            <Empty>Обговорення ще не налаштовано: виконай у Supabase → SQL Editor файл <code>supabase/v9.sql</code>.</Empty>
          ) : (
            <>
              <h2>Хто йде</h2>
              <div className="row">
                {going.map((g) => <span key={g.user_id} className="badge registered">{who(g.profiles)}</span>)}
                {!going.length && <span className="muted small">Поки ніхто не відмітився</span>}
              </div>
              <form action={toggleGoing} style={{ marginTop: 10 }}>
                <input type="hidden" name="event_id" value={id} />
                <button className="btn">{going.some((g) => g.user_id === user.id) ? "Я не йду" : "Я йду"}</button>
              </form>
              <hr />
              <h2>Обговорення</h2>
              {comments.length ? comments.map((c) => (
                <div key={c.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
                  <div className="row between small muted">
                    <span><b style={{ color: "var(--text)" }}>{who(c.profiles)}</b> · {fmtDateTime(c.created_at)}</span>
                    {(c.user_id === user.id || canEdit) && (
                      <form action={deleteComment}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="event_id" value={id} /><button className="btn sm danger" aria-label="Видалити коментар"><Icon n="x" s={14} /></button></form>
                    )}
                  </div>
                  <div style={{ whiteSpace: "pre-wrap" }}>{c.body}</div>
                </div>
              )) : <Empty>Коментарів поки нема</Empty>}
              <form action={addComment} className="grid noprint" style={{ marginTop: 12 }}>
                <input type="hidden" name="event_id" value={id} />
                <textarea name="body" required maxLength={2000} placeholder="Напиши коментар: з ким іти, що взяти, враження…" />
                <div><button className="btn primary">Надіслати</button></div>
              </form>
            </>
          )}
        </div>
      )}

      {tab === "links" && (
        <div className="card">
          <h2>Посилання</h2>
          {links.length ? (
            <table>
              <tbody>
                {links.map((l) => (
                  <tr key={l.id}>
                    <td><ExtLink href={l.url}>{l.title || l.url}</ExtLink><div className="small muted">{LINK_KINDS[l.kind]}</div></td>
                    <td style={{ textAlign: "right" }}>
                      {canEdit && (
                        <form action={deleteLink}>
                          <input type="hidden" name="id" value={l.id} /><input type="hidden" name="event_id" value={id} />
                          <button className="btn sm danger"><Icon n="x" s={14} /></button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Empty>Додаткових посилань немає</Empty>}
          {canEdit && (
            <form action={addLink} className="grid g3 noprint" style={{ marginTop: 12 }}>
              <input type="hidden" name="event_id" value={id} />
              <select name="kind">{Object.entries(LINK_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              <input name="title" placeholder="Підпис (необов'язково)" />
              <input name="url" type="url" required placeholder="https://…" />
              <button className="btn primary">Додати</button>
            </form>
          )}
        </div>
      )}

      {tab === "history" && (
        <div className="card">
          <h2>Історія змін</h2>
          {updates.length ? (
            <table><tbody>
              {updates.map((u) => (
                <tr key={u.id}>
                  <td className="small muted" style={{ whiteSpace: "nowrap" }}>{fmtDateTime(u.created_at, true)}</td>
                  <td>{u.source === "telegram" ? "Бот · " : "Сайт · "}{u.summary}</td>
                </tr>
              ))}
            </tbody></table>
          ) : <Empty>Записів немає</Empty>}
        </div>
      )}

      {tab === "edit" && canEdit && (
        <>
          <EventFormLoader ev={ev} workspaceId={workspace.id} topics={topics} />
          <form action={deleteEvent} style={{ marginTop: 16 }}>
            <input type="hidden" name="id" value={id} />
            <ConfirmButton className="btn danger" message="Перенести захід у кошик? Його можна відновити протягом 30 днів."><Icon n="trash" s={16} /> Перенести в кошик</ConfirmButton>
          </form>
        </>
      )}
    </>
  );
}

async function EventFormLoader({ ev, workspaceId, topics }: { ev: EventRow; workspaceId: string; topics: TopicLite[] }) {
  const { supabase } = await getCtx();
  const { data: all } = await supabase.from("topics").select("id,name,color").eq("workspace_id", workspaceId).order("name");
  return <EventForm event={ev} topics={all ?? []} selected={topics.map((t) => t.id)} />;
}
