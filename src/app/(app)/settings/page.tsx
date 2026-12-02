import Link from "next/link";
import { getCtx } from "@/lib/workspace";
import { isAdminEmail } from "@/lib/errors";
import { Icon } from "@/components/Icon";
import { ThemeSwitch } from "@/components/ThemeSwitch";
import {
  cancelInvite, createTopic, createWorkspace, deleteTopic, genTelegramCode, inviteMember,
  changePassword, saveGoals, signOut, regenCalendarToken, enablePortfolio, disablePortfolio, removeMember, unlinkTelegram,
  importIcs,
} from "../../actions";

const PW_MSG: Record<string, [string, boolean]> = {
  ok: ["Пароль змінено.", true],
  reset: ["Скидання підтверджено — задай новий пароль нижче.", true],
  short: ["Пароль має містити щонайменше 8 символів.", false],
  mismatch: ["Паролі не збігаються.", false],
  err: ["Не вдалося змінити пароль.", false],
};

export const maxDuration = 60; // імпорт великого календаря

export default async function Settings({ searchParams }: { searchParams: Promise<{ pw?: string; msg?: string; imp?: string }> }) {
  const sp = await searchParams;
  const { supabase, user, workspace, isOwner, canEdit } = await getCtx();
  const app = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const bot = process.env.TELEGRAM_BOT_USERNAME;

  const [{ data: profile }, { data: topics }, { data: members }, { data: invites }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("topics").select("id,name,color").eq("workspace_id", workspace.id).order("name"),
    supabase.from("workspace_members").select("user_id, role, profiles(email, display_name)").eq("workspace_id", workspace.id),
    isOwner ? supabase.from("workspace_invites").select("*").eq("workspace_id", workspace.id).is("accepted_at", null) : Promise.resolve({ data: [] as any[] }),
  ]);

  const codeValid = profile?.telegram_link_code && profile.telegram_link_expires && new Date(profile.telegram_link_expires) > new Date();
  const icsUrl = `${app}/api/calendar/${profile?.calendar_token}.ics`;
  const webcal = icsUrl.replace(/^https?:/, "webcal:");

  return (
    <>
      <h1>Налаштування</h1>

      <section className="card">
        <h2>Вигляд</h2>
        <p className="small muted">За замовчуванням темна тема. Швидко перемикати можна клавішею <kbd>T</kbd>.</p>
        <ThemeSwitch />
      </section>

      <section className="card" id="telegram">
        <h2>Telegram-бот</h2>
        {profile?.telegram_chat_id ? (
          <div className="row between">
            <span>Підключено. Надсилай боту заходи, посилання, афіші та сертифікати.</span>
            <form action={unlinkTelegram}><button className="btn sm danger">Відключити</button></form>
          </div>
        ) : codeValid && bot ? (
          <>
            <p>Відкрий бота і натисни Start (діє 1 годину):</p>
            <a className="btn primary" href={`https://t.me/${bot}?start=${profile!.telegram_link_code}`} target="_blank" rel="noopener noreferrer">Відкрити @{bot}</a>
            <p className="small muted" style={{ marginTop: 12 }}>Якщо кнопка не спрацювала — відкрий бота вручну і надішли йому це повідомлення:</p>
            <code className="block">/link {profile!.telegram_link_code}</code>
          </>
        ) : (
          <form action={genTelegramCode}>
            <p className="muted">Зв'яжи акаунт, щоб додавати заходи просто повідомленнями.</p>
            <button className="btn primary">Підключити Telegram</button>
          </form>
        )}
      </section>

      {isAdminEmail(user.email) && (
        <section className="card"><h2>Помилки</h2><p className="muted small">Журнал помилок сайту й бота (бачиш лише ти як адміністратор).</p><a className="btn" href="/errors">Відкрити журнал</a></section>
      )}

      {canEdit && (
        <section className="card" id="import">
          <h2>Імпорт з календаря (.ics)</h2>
          <p className="small muted">Експортуй календар із Google Calendar (Налаштування → Імпорт і експорт), Apple чи Outlook і завантаж файл <code>.ics</code>. Дублікати пропускаються, повторювані події додаються одним заходом.</p>
          {sp.imp && (() => {
            const msg: Record<string, string> = { empty: "Оберіть файл .ics.", big: "Файл завеликий (до 2 МБ).", none: "У файлі не знайдено подій." };
            const [a, d, p] = sp.imp.split(":");
            return <div className={`notice small${msg[sp.imp] ? "" : " ok"}`}>{msg[sp.imp] ?? `Імпортовано: ${a}. Дублікатів пропущено: ${d}. Минулих пропущено: ${p}.`}</div>;
          })()}
          <form action={importIcs} className="grid">
            <input type="file" name="file" accept=".ics,text/calendar" required />
            <div className="row">
              <label className="toggle"><input type="checkbox" name="skip_past" defaultChecked /><span>Пропускати минулі події</span></label>
              <select name="status" defaultValue="registered" style={{ width: "auto" }}><option value="registered">Статус: Зареєстровано</option><option value="idea">Статус: Цікаво</option></select>
            </div>
            <div><button className="btn primary"><Icon n="upload" s={16} /> Імпортувати</button></div>
          </form>
        </section>
      )}

      <section className="card" id="export">
        <h2>Експорт усіх даних</h2>
        <p className="muted small">ZIP-архів: <code>data.json</code> (усі заходи, теми, посилання, журнал) і папка <code>files</code> з усіма сертифікатами та матеріалами цього простору.</p>
        <a className="btn" href="/api/export/all"><Icon n="download" s={16} /> Завантажити ZIP</a>
      </section>

      <section className="card" id="goals">
        <h2>Цілі та дайджест</h2>
        <form action={saveGoals} className="goalform">
          <div className="goalfield"><label>Ціль: годин навчання на рік</label><input type="number" name="goal_hours" min={1} max={5000} defaultValue={profile?.goal_hours ?? ""} placeholder="наприклад, 100" /></div>
          <div className="togglist">
            <label className="toggle"><input type="checkbox" name="weekly_digest" defaultChecked={profile?.weekly_digest ?? true} /><span>Щопонеділка надсилати в Telegram огляд тижня</span></label>
            <label className="toggle"><input type="checkbox" name="email_reminders" defaultChecked={(profile as any)?.email_reminders ?? false} /><span>Дублювати нагадування на пошту</span></label>
          </div>
          <div><button className="btn primary">Зберегти</button></div>
        </form>
        <p className="small muted" style={{ marginTop: 8 }}>Листи потребують <code>RESEND_API_KEY</code> і <code>supabase/v9.sql</code>. Прогрес до цілі видно на головній. Дайджест потребує підключеного Telegram і виконаного <code>supabase/v8.sql</code>.</p>
      </section>

      <section className="card" id="portfolio">
        <h2>Портфоліо</h2>
        <p className="muted small">Сторінка з усіма завершеними заходами (без файлів і нотаток). Можна поділитись посиланням — ним зможе скористатись кожен, хто його має.</p>
        <div className="row">
          <a className="btn" href="/portfolio">Відкрити моє портфоліо</a>
          {profile?.portfolio_token ? (
            <form action={disablePortfolio}><button className="btn sm danger">Вимкнути посилання</button></form>
          ) : (
            <form action={enablePortfolio}><button className="btn primary sm">Увімкнути публічне посилання</button></form>
          )}
        </div>
        {profile?.portfolio_token && (
          <>
            <code className="block" style={{ marginTop: 10 }}>{`${app}/p/${profile.portfolio_token}`}</code>
            <form action={enablePortfolio} style={{ marginTop: 8 }}><button className="btn sm">Згенерувати нове посилання (старе перестане працювати)</button></form>
          </>
        )}
      </section>

      <section className="card" id="privacy">
        <h2>Дані та приватність</h2>
        <div className="privgrid">
          <div><Icon n="shield" s={18} /><b>Твої дані — лише твої</b><span className="small muted">Заходи й файли бачать тільки учасники твого простору. Публічне портфоліо відкривається лише за секретним посиланням і без файлів та нотаток.</span></div>
          <div><Icon n="download" s={18} /><b>Експорт у будь-який момент</b><span className="small muted">Блок «Експорт усіх даних» вище дає ZIP з усіма заходами та файлами. Нічого не заблоковано.</span></div>
          <div><Icon n="trash" s={18} /><b>Кошик на 30 днів</b><span className="small muted">Видалений захід можна відновити протягом 30 днів. Повне видалення акаунта — за запитом на пошту з <Link href="/privacy">сторінки конфіденційності</Link>.</span></div>
        </div>
        <p className="small muted" style={{ marginTop: 10 }}><Link href="/privacy">Конфіденційність</Link> · <Link href="/terms">Умови</Link></p>
      </section>

      <section className="card" id="password">
        <h2>Пароль</h2>
        {sp.pw && PW_MSG[sp.pw] && (
          <div className={PW_MSG[sp.pw][1] ? "notice small" : "small"} style={PW_MSG[sp.pw][1] ? undefined : { color: "var(--danger)" }}>
            {PW_MSG[sp.pw][0]}{sp.msg && <span className="muted"> {sp.msg}</span>}
          </div>
        )}
        <form action={changePassword} className="grid g3" style={{ marginTop: 10 }}>
          <input name="password" type="password" required minLength={8} placeholder="Новий пароль (від 8 символів)" autoComplete="new-password" />
          <input name="password2" type="password" required minLength={8} placeholder="Повтори пароль" autoComplete="new-password" />
          <button className="btn primary">Зберегти пароль</button>
        </form>
        <p className="small muted" style={{ marginTop: 8 }}>Забула пароль? На сторінці входу натисни «Забув пароль?» — посилання прийде в Telegram-бот (його треба підключити заздалегідь).</p>
      </section>

      <section className="card">
        <h2>Підписка на календар</h2>
        <p className="muted small">Додай це посилання в Google Calendar («Інші календарі → За URL»), Apple або Outlook — усі заходи та дедлайни з'являться автоматично. Нікому не передавай посилання.</p>
        <code className="block">{icsUrl}</code>
        <div className="row" style={{ marginTop: 8 }}>
          {app.startsWith("https://") ? (
            <a className="btn primary sm" href={`https://calendar.google.com/calendar/r?cid=${webcal}`} target="_blank" rel="noopener noreferrer"><Icon n="cal" s={16} /> Підписатись у Google Calendar</a>
          ) : (
            <span className="small muted">Підписка запрацює після розгортання сайту в інтернеті (Google має мати доступ до посилання). Поки що додавай заходи кнопкою «Додати в Google Calendar» на картці заходу.</span>
          )}
          <form action={regenCalendarToken}><button className="btn sm danger">Згенерувати нове посилання</button></form>
        </div>
      </section>

      <section className="card">
        <h2>Теми — {workspace.name}</h2>
        <div className="row">
          {topics?.map((t) => (
            <form key={t.id} action={deleteTopic} className="row" style={{ gap: 4 }}>
              <input type="hidden" name="id" value={t.id} />
              <span className="chip dot" style={{ ["--c" as any]: t.color }}>{t.name}</span>
              {canEdit && <button className="btn sm danger" title="Видалити тему"><Icon n="x" s={14} /></button>}
            </form>
          ))}
        </div>
        {canEdit && (
          <form action={createTopic} className="row" style={{ marginTop: 12 }}>
            <input name="name" placeholder="Нова тема" required style={{ width: 200 }} />
            <input name="color" type="color" defaultValue="#6366f1" style={{ width: 48, padding: 2 }} />
            <button className="btn primary">Додати</button>
          </form>
        )}
      </section>

      <section className="card">
        <h2>Учасники простору</h2>
        <table>
          <tbody>
            {members?.map((m: any) => (
              <tr key={m.user_id}>
                <td>{m.profiles?.email}</td>
                <td>{m.role === "owner" ? "власник" : m.role === "editor" ? "редактор" : "перегляд"}</td>
                <td style={{ textAlign: "right" }}>
                  {isOwner && m.user_id !== user.id && (
                    <form action={removeMember}><input type="hidden" name="user_id" value={m.user_id} /><button className="btn sm danger">Прибрати</button></form>
                  )}
                </td>
              </tr>
            ))}
            {invites?.map((i: any) => (
              <tr key={i.id}>
                <td>{i.email} <span className="muted small">(запрошення)</span></td><td>{i.role}</td>
                <td style={{ textAlign: "right" }}><form action={cancelInvite}><input type="hidden" name="id" value={i.id} /><button className="btn sm">Скасувати</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
        {isOwner ? (
          <form action={inviteMember} className="row" style={{ marginTop: 12 }}>
            <input type="email" name="email" placeholder="email колеги" required style={{ width: 240 }} />
            <select name="role" style={{ width: "auto" }}>
              <option value="editor">Редактор</option>
              <option value="viewer">Лише перегляд</option>
            </select>
            <button className="btn primary">Запросити</button>
          </form>
        ) : <p className="muted small">Запрошувати може лише власник простору.</p>}
        <p className="muted small">Запрошена людина входить на сайт зі своєю поштою — і одразу бачить цей простір.</p>
      </section>

      <section className="card">
        <h2>Встановити як застосунок</h2>
        <p className="muted small" style={{ margin: "0 0 6px" }}>Сайт можна додати на головний екран телефона — він відкриватиметься як звичайний застосунок.</p>
        <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
          <li><b>Android (Chrome):</b> меню ⋮ → «Установити застосунок» (або «Додати на головний екран»).</li>
          <li><b>iPhone (Safari):</b> кнопка «Поділитися» → «На початковий екран».</li>
          <li><b>Комп'ютер (Chrome/Edge):</b> значок «Встановити» в адресному рядку.</li>
        </ul>
      </section>

      <section className="card">
        <h2>Новий спільний простір</h2>
        <form action={createWorkspace} className="row">
          <input name="name" placeholder="Напр.: Команда хакатону" required style={{ width: 260 }} />
          <button className="btn">Створити</button>
        </form>
      </section>

      <section className="card mobile-only">
        <h2>Акаунт</h2>
        <p className="small muted">Акаунт: {user.email}</p>
        <form action={signOut}><button className="btn">Вийти з акаунта</button></form>
      </section>
    </>
  );
}
