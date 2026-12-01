import { saveEvent } from "@/app/actions";
import { EVENT_TYPES, STATUSES, MY_ROLES, type EventRow, type TopicLite } from "@/lib/types";
import { isoToLocalInput } from "@/lib/time";
import { DupCheck } from "./DupCheck";
import { TemplatePicker } from "./TemplatePicker";
import { AiFill } from "./AiFill";

export function EventForm({ event, topics, selected }: { event?: EventRow; topics: TopicLite[]; selected: string[] }) {
  const e = event;
  return (
    <form action={saveEvent} className="grid">
      {e && <input type="hidden" name="id" value={e.id} />}
      <DupCheck excludeId={e?.id} />
      {!e && <AiFill topics={topics.map((t) => ({ id: t.id, name: t.name }))} />}
      <div className="card grid">
        {!e && <TemplatePicker />}
        <div><label>Назва *</label><input name="title" required defaultValue={e?.title} /></div>
        <div><label>Опис</label><textarea name="description" defaultValue={e?.description ?? ""} /></div>
        <div className="grid g3">
          <div><label>Тип</label><select name="type" defaultValue={e?.type ?? "other"}>{Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label>Статус</label><select name="status" defaultValue={e?.status ?? "registered"}>{Object.entries(STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label>Моя роль</label><select name="my_role" defaultValue={e?.my_role ?? "participant"}>{Object.entries(MY_ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        </div>
        <div>
          <label>Теми</label>
          <div className="row">
            {topics.map((t) => (
              <label key={t.id} className="row" style={{ gap: 4, margin: 0, color: "var(--text)" }}>
                <input type="checkbox" name="topics" value={t.id} defaultChecked={selected.includes(t.id)} /> {t.name}
              </label>
            ))}
            {!topics.length && <span className="muted small">Теми додаються в Налаштуваннях</span>}
          </div>
        </div>
      </div>

      <div className="card grid g3">
        <div><label>Початок</label><input type="datetime-local" name="starts_at" defaultValue={isoToLocalInput(e?.starts_at)} /></div>
        <div><label>Завершення</label><input type="datetime-local" name="ends_at" defaultValue={isoToLocalInput(e?.ends_at)} /></div>
        <div><label>Дедлайн реєстрації</label><input type="datetime-local" name="registration_deadline" defaultValue={isoToLocalInput(e?.registration_deadline)} /></div>
        <div><label>Місце / платформа</label><input name="location" defaultValue={e?.location ?? ""} /></div>
        <div style={{ alignSelf: "end" }}><label className="row" style={{ color: "var(--text)" }}><input type="checkbox" name="is_online" defaultChecked={e?.is_online} /> Онлайн</label></div>
        <div><label>Академічні години</label><input type="number" step="0.5" min="0" name="hours" defaultValue={e?.hours ?? ""} /></div>
      </div>

      <div className="card grid g2">
        <div><label>Сторінка заходу</label><input type="url" name="url" defaultValue={e?.url ?? ""} placeholder="https://…" /></div>
        <div><label>Реєстрація (посилання)</label><input type="url" name="registration_url" defaultValue={e?.registration_url ?? ""} /></div>
        <div><label>📁 Диск (папка з матеріалами/фото)</label><input type="url" name="drive_url" defaultValue={e?.drive_url ?? ""} placeholder="https://drive.google.com/…" /></div>
        <div><label>🏛 Де опубліковано (сайт коледжу тощо)</label><input type="url" name="published_url" defaultValue={e?.published_url ?? ""} /></div>
      </div>

      <div className="card grid">
        <div><label>Результат (місце, бал…)</label><input name="result" defaultValue={e?.result ?? ""} /></div>
        <div><label>Нотатки</label><textarea name="notes" defaultValue={e?.notes ?? ""} /></div>
      </div>

      <div className="row"><button className="btn primary">Зберегти</button></div>
    </form>
  );
}
