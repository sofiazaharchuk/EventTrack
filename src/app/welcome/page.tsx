import Link from "next/link";

export const metadata = { title: "EventLog — усі твої заходи, курси й сертифікати" };

const FEATURES: [string, string, string][] = [
  ["🤖", "Telegram-бот із ШІ", "Надішли афішу, посилання, PDF сертифіката чи голосове — бот сам розбере й додасть захід після твого підтвердження."],
  ["📆", "Календар і нагадування", "Додавай у Google Calendar одним кліком, отримуй нагадування за день і за годину та попередження про дедлайни реєстрації."],
  ["🎓", "Сертифікати й матеріали", "Усе в одній картці заходу: файли (кілька за раз), презентації, посилання на Диск і на сайт коледжу."],
  ["📊", "Звіти й портфоліо", "Витяг за місяць чи рік, ціль у годинах, друк у PDF і публічна сторінка для резюме."],
  ["👥", "Спільні простори", "Для групи чи команди: коментарі, «хто йде» й різні ролі. Кожен бачить лише своє та запрошене."],
  ["🔎", "Пошук заходів", "Бот шукає в інтернеті конференції, хакатони й курси за твоєю темою і додає знайдене на сайт."],
];

export default function Welcome() {
  return (
    <main className="landing">
      <header className="lhead">
        <span className="authlogo"><img src="/icons/favicon-64.png" alt="" width={30} height={30} /><b>EventLog</b></span>
        <Link className="btn" href="/login">Увійти</Link>
      </header>

      <section className="lhero">
        <h1>Усі твої заходи, курси й сертифікати — в одному місці</h1>
        <p>Кидай заходи боту в Telegram — вони самі потрапляють на сайт, у календар і в звіти. Безкоштовно й без зайвих налаштувань.</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <Link className="btn primary" href="/login?mode=register">Почати безкоштовно</Link>
          <Link className="btn" href="/login">Вже є акаунт</Link>
        </div>

        <div className="lmock" aria-hidden="true">
          <div className="mrow"><span>🏆 BSides Kyiv</span><span className="badge registered">Зареєстровано</span></div>
          <div className="mrow"><span>🐍 Python для початківців</span><span className="badge completed">Завершено</span></div>
          <div className="mrow"><span>🧠 Хакатон зі штучного інтелекту</span><span className="badge idea">Цікаво</span></div>
          <div className="mbot">🤖 Бот: «Додала захід на 14 грудня о 18:00. Нагадаю за день» ✅</div>
        </div>
      </section>

      <section className="lgrid">
        {FEATURES.map(([icon, title, text]) => (
          <div key={title} className="card">
            <div style={{ fontSize: 28 }}>{icon}</div>
            <h2>{title}</h2>
            <p className="muted small" style={{ margin: 0 }}>{text}</p>
          </div>
        ))}
      </section>

      <section className="lcta">
        <h2>Готова навести лад у заходах?</h2>
        <Link className="btn primary" href="/login?mode=register">Створити акаунт</Link>
      </section>

      <footer className="lfoot small muted">
        <Link href="/privacy">Конфіденційність</Link> · <Link href="/terms">Умови</Link> · <Link href="/status">Стан сервісу</Link>
      </footer>
    </main>
  );
}
