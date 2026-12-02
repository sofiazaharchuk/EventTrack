import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { queryEvents, summarize } from "@/lib/queries";
import { currentYm, fmtDateTime, monthBounds } from "@/lib/time";
import { EVENT_TYPES, MY_ROLES, STATUSES } from "@/lib/types";
import { ExtLink, Empty } from "@/components/ui";
import { Icon } from "@/components/Icon";

export default async function Reports({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const def = monthBounds(currentYm());
  const from = sp.from || def.from;
  const to = sp.to || def.to;
  const { supabase, workspace } = await getCtx();

  const [events, { data: topics }] = await Promise.all([
    queryEvents(supabase, workspace.id, { from, to, topic: sp.topic, status: sp.status, type: sp.type }, { asc: true }),
    supabase.from("topics").select("id,name").eq("workspace_id", workspace.id).order("name"),
  ]);
  const sm = summarize(events);
  const qs = new URLSearchParams({ from, to, ...(sp.topic ? { topic: sp.topic } : {}), ...(sp.status ? { status: sp.status } : {}), ...(sp.type ? { type: sp.type } : {}) });

  const year = new Date().getFullYear();
  const presets: [string, string, string][] = [
    ["Цей місяць", def.from, def.to],
    ["Цей рік", `${year}-01-01`, `${year}-12-31`],
    ["Осінь (вер–гру)", `${year}-09-01`, `${year}-12-31`],
    ["Весна (лют–тра)", `${year}-02-01`, `${year}-05-31`],
  ];

  return (
    <>
      <div className="row between">
        <h1>Звіт про участь</h1>
        <div className="row noprint">
          <a className="btn" href={`/api/reports/export?${qs}`}><Icon n="download" s={16} /> CSV</a>
          <Link className="btn" href="/portfolio"><Icon n="award" s={16} /> Портфоліо</Link>
        </div>
      </div>

      <form className="card grid g3 noprint" method="get">
        <div><label>Від</label><input type="date" name="from" defaultValue={from} /></div>
        <div><label>До</label><input type="date" name="to" defaultValue={to} /></div>
        <div>
          <label>Тема</label>
          <select name="topic" defaultValue={sp.topic ?? ""}>
            <option value="">Усі</option>
            {topics?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div>
          <label>Статус</label>
          <select name="status" defaultValue={sp.status ?? ""}>
            <option value="">Усі</option>
            {Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div style={{ alignSelf: "end" }}><button className="btn primary">Показати</button></div>
        <div className="row small" style={{ alignSelf: "end" }}>
          {presets.map(([l, f, t]) => <Link key={l} href={`/reports?from=${f}&to=${t}`}>{l}</Link>)}
        </div>
      </form>

      <p className="muted">Період: {from} — {to}</p>

      <div className="grid g3" style={{ marginBottom: 16 }}>
        <div className="card"><div className="stat">{sm.total}</div><div className="muted small">заходів</div></div>
        <div className="card"><div className="stat">{sm.hours}</div><div className="muted small">годин</div></div>
        <div className="card"><div className="stat">{sm.withCertificate}</div><div className="muted small">із сертифікатом</div></div>
      </div>

      {sm.total > 0 && (
        <div className="grid g3">
          {([["За темами", sm.byTopic], ["За типами", sm.byType], ["За ролями", sm.byRole]] as const).map(([title, rows]) => (
            <div className="card" key={title}>
              <h3>{title}</h3>
              {rows.map(([n, c]) => <div key={n} className="row between small"><span>{n}</span><b>{c}</b></div>)}
            </div>
          ))}
        </div>
      )}

      <div className="card" style={{ overflowX: "auto" }}>
        {events.length ? (
          <table>
            <thead><tr><th>Дата</th><th>Захід</th><th>Тип / роль</th><th>Результат</th><th>Посилання</th></tr></thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtDateTime(e.starts_at, true)}</td>
                  <td><Link href={`/events/${e.id}`}>{e.title}</Link></td>
                  <td>{EVENT_TYPES[e.type]}<div className="small muted">{MY_ROLES[e.my_role]}</div></td>
                  <td>{e.result ?? "—"}</td>
                  <td className="small">
                    <ExtLink href={e.published_url}>сайт</ExtLink>{" "}
                    <ExtLink href={e.drive_url}>диск</ExtLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>За цей період заходів немає</Empty>}
      </div>
      <p className="small muted noprint">Для PDF: у браузері натисни Ctrl/Cmd + P → «Зберегти як PDF».</p>
    </>
  );
}
