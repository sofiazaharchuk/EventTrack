import Link from "next/link";
import { Cormorant_Garamond } from "next/font/google";
import { LandingFX } from "@/components/LandingFX";
import "./landing.css";

const serif = Cormorant_Garamond({ subsets: ["cyrillic", "latin"], weight: ["500", "600"], style: ["italic"], variable: "--f-serif", display: "swap" });

export const metadata = {
  title: "EventLog — усі твої заходи, курси й сертифікати в одному місці",
  description: "Кидай заходи боту в Telegram — вони самі потрапляють на сайт, у календар і в звіти. Безкоштовно.",
};

const P: Record<string, React.ReactNode> = {
  bot: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />,
  cal: <><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M8 3.5v3M16 3.5v3M3.5 10h17" /></>,
  cert: <><circle cx="12" cy="9" r="5.5" /><path d="m8.5 13.5-1.5 7 5-2.6 5 2.6-1.5-7" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.7.7 2.8 2.4 3 5.2" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>,
  img: <><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" /></>,
  file: <><path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8Z" /><path d="M14 3.5V8h4.5" /></>,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  pen: <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17Z" />,
  bell: <path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15ZM10 21a2.2 2.2 0 0 0 4 0" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  shield: <><path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6Z" /><path d="m9 12 2.2 2.2L15.5 10" /></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>,
  coin: <><circle cx="12" cy="12" r="9" /><path d="M9.2 9.6c0-1 1.2-1.7 2.8-1.7s2.8.7 2.8 1.8c0 2.3-5.6 1.1-5.6 3.7 0 1.2 1.2 1.9 2.8 1.9s2.8-.7 2.8-1.7M12 6.4v1.5M12 16.1v1.5" /></>,
  grad: <><path d="m2.5 9 9.5-4.5L21.5 9 12 13.5Z" /><path d="M6.5 11.2V16c0 1.2 2.5 2.5 5.5 2.5s5.5-1.3 5.5-2.5v-4.8" /></>,
  code: <path d="m8.5 8-4.5 4 4.5 4M15.5 8l4.5 4-4.5 4M13.2 5.5l-2.4 13" />,
};
const Ic = ({ n, s = 20 }: { n: string; s?: number }) => (
  <svg className="lic" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>
);

const TOPICS = ["Кібербезпека", "Python", "Штучний інтелект", "Веб-розробка", "Data Science", "Хакатони", "CTF", "Олімпіади", "Конференції", "Вебінари", "Soft skills", "Курси із сертифікатом", "DevOps", "UX-дизайн"];

const STEPS: [string, string, string][] = [
  ["Надішли", "Текст, посилання, фото афіші, PDF сертифіката чи голосове — боту в Telegram або просто на сайті.", "bot"],
  ["Перевір чернетку", "ШІ розбере назву, дату й місце. Ти підтверджуєш або виправляєш одним натиском. Статус «Відвідано» ставиш лише ти.", "pen"],
  ["Не пропусти", "Нагадування за день і за годину, попередження про дедлайн реєстрації та огляд тижня щопонеділка.", "bell"],
  ["Збери результат", "Сертифікати й матеріали в картці, звіт за будь-який період, портфоліо для резюме.", "cert"],
];

const FAQ: [string, string][] = [
  ["Скільки це коштує?", "Нічого. EventLog працює на безкоштовних тарифах, тому для невеликих команд (до кількох десятків людей) цього достатньо. Якщо ліміти ШІ вичерпаються, бот скаже про це прямо й підкаже, що робити."],
  ["Чи бачать інші мої заходи?", "Ні. Твої заходи бачиш лише ти та люди, яких ти запросила у спільний простір. Публічне портфоліо вмикається окремо й показує тільки завершені заходи, без файлів і нотаток."],
  ["Чи ставить ШІ статус «Відвідано» сам?", "Ніколи. ШІ лише готує чернетку, а статуси «Відвідано» й «Завершено» ти ставиш власноруч."],
  ["Чи потрібен Telegram?", "Ні, сайт працює повністю й без нього. Бот просто пришвидшує додавання: кинув фото афіші — і захід уже в списку."],
  ["Як встановити на телефон?", "Відкрий сайт у браузері й обери «Додати на головний екран» (iPhone) або «Встановити застосунок» (Android). Окремої установки з магазину не потрібно."],
  ["Що з моїми даними?", "Вони лежать у Supabase, доступ суворо розмежований. Усе можна вивантажити одним архівом у Налаштуваннях. Деталі — у політиці конфіденційності."],
];

const DAYS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31];

export default function Welcome() {
  return (
    <div className={`lp ${serif.variable}`}>
      <LandingFX />

      <header className="lp-nav">
        <div className="lp-nav-in">
          <Link href="/welcome" className="lp-brand"><img src="/icons/favicon-64.png" alt="" width={28} height={28} /><span>EventLog</span></Link>
          <nav className="lp-links" aria-label="Розділи">
            <a href="#features">Можливості</a>
            <a href="#how">Як це працює</a>
            <a href="#faq">Питання</a>
          </nav>
          <div className="lp-nav-cta">
            <Link className="lp-btn ghost sm" href="/login">Увійти</Link>
            <Link className="lp-btn solid sm" href="/login?mode=register">Почати</Link>
          </div>
        </div>
      </header>

      {/* ---------------- HERO ---------------- */}
      <section className="lp-hero">
        <svg className="lp-flow" viewBox="0 0 1440 820" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs>
            <linearGradient id="fl1" x1="0" x2="1"><stop offset="0" stopColor="#3b6bff" stopOpacity="0" /><stop offset=".45" stopColor="#5b8cff" /><stop offset="1" stopColor="#8b7bff" stopOpacity="0" /></linearGradient>
            <linearGradient id="fl2" x1="0" x2="1"><stop offset="0" stopColor="#5eead4" stopOpacity="0" /><stop offset=".5" stopColor="#4aa3ff" stopOpacity=".8" /><stop offset="1" stopColor="#5b8cff" stopOpacity="0" /></linearGradient>
          </defs>
          <g className="fl a"><path d="M-40 520C180 430 300 640 560 560S900 330 1160 420s240 120 340 40" stroke="url(#fl1)" strokeWidth="1.6" fill="none" /><path d="M-40 560C200 480 320 690 580 610S920 380 1180 470s240 120 340 40" stroke="url(#fl1)" strokeWidth="1" fill="none" opacity=".6" /></g>
          <g className="fl b"><path d="M-60 650C160 560 380 760 640 690S980 470 1240 560s220 100 300 30" stroke="url(#fl2)" strokeWidth="1.4" fill="none" /><path d="M-60 700C180 620 400 800 660 740S1000 520 1260 610s220 100 300 30" stroke="url(#fl2)" strokeWidth=".9" fill="none" opacity=".55" /></g>
          <g className="fl c"><path d="M-40 420C220 320 420 500 700 420S1060 220 1300 300s200 90 260 40" stroke="url(#fl1)" strokeWidth="1" fill="none" opacity=".5" /></g>
        </svg>

        <div className="lp-wrap lp-hero-grid">
          <div className="lp-copy">
            <a className="lp-pill hx hx1" href="#bot"><span className="live" />Бот у Telegram читає фото, PDF і голосові</a>
            <h1 className="hx hx2">Усі твої заходи, курси й <em>сертифікати</em> в одному місці</h1>
            <p className="lp-lead hx hx3">Кидай заходи боту — вони самі з’являються на сайті, у календарі та у звітах. Нагадування, матеріали й портфоліо вже всередині. Безкоштовно.</p>
            <div className="lp-cta hx hx4">
              <Link className="lp-btn solid" href="/login?mode=register">Почати безкоштовно</Link>
              <a className="lp-btn ghost" href="#how">Як це працює</a>
            </div>
            <ul className="lp-trust hx hx5">
              <li><Ic n="coin" />Безкоштовно</li>
              <li><Ic n="shield" />Дані лише твої</li>
              <li><Ic n="phone" />Як застосунок на телефоні</li>
            </ul>
          </div>

          <div className="lp-stage hx hx3" aria-hidden="true">
            <div className="glass dash spot">
              <div className="dash-top">
                <div><span className="k">Прогрес року</span><div className="big">64<small> з 100 год</small></div></div>
                <span className="tag">Ціль на рік</span>
              </div>
              <div className="meter"><i style={{ ["--w" as string]: "64%" }} /></div>
              <svg className="spark" viewBox="0 0 320 120" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="sa" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5b8cff" stopOpacity=".35" /><stop offset="1" stopColor="#5b8cff" stopOpacity="0" /></linearGradient>
                  <linearGradient id="sl" x1="0" x2="1"><stop offset="0" stopColor="#7aa2ff" /><stop offset="1" stopColor="#7ef0dc" /></linearGradient>
                </defs>
                <path className="area" d="M0 98C30 94 40 72 70 76S120 100 150 66 210 32 240 46 290 22 320 14V120H0Z" fill="url(#sa)" />
                <path className="line" d="M0 98C30 94 40 72 70 76S120 100 150 66 210 32 240 46 290 22 320 14" fill="none" stroke="url(#sl)" strokeWidth="2.4" strokeLinecap="round" pathLength="1" />
                <circle className="pt" cx="320" cy="14" r="4.5" fill="#7ef0dc" />
              </svg>
              <div className="months"><span>Лип</span><span>Серп</span><span>Вер</span><span>Жов</span><span>Лис</span><span>Гру</span></div>
              <div className="mini3">
                <div><b>18</b><span>заходів</span></div>
                <div><b>7</b><span>сертифікатів</span></div>
                <div><b>5</b><span>тем</span></div>
              </div>
            </div>

            <div className="phone">
              <div className="ph-bar"><span className="ph-av"><Ic n="bot" s={14} /></span><div><b>EventLog</b><small>бот</small></div></div>
              <div className="ph-chat">
                <div className="msg u m1">Реєстрація на BSides Kyiv, 14 грудня о 18:00</div>
                <div className="msg b typing m2"><i /><i /><i /></div>
                <div className="msg b card m3">
                  <b>BSides Kyiv</b><span>14.12 · 18:00 · Київ</span>
                  <div className="bt"><i>Зберегти</i><i>Змінити</i></div>
                </div>
                <div className="msg u m4">Зберегти</div>
                <div className="msg b m5">Збережено. Нагадаю за день і за годину.</div>
              </div>
              <div className="ph-in"><span>Повідомлення…</span><Ic n="mic" s={15} /></div>
            </div>

            <div className="glass toast float-a"><span className="tic"><Ic n="bell" s={16} /></span><div><b>Завтра о 18:00</b><small>BSides Kyiv · нагадування за день</small></div></div>
            <div className="glass filechip float-b"><span className="tic ok"><Ic n="check" s={15} /></span><div><b>python-certificate.pdf</b><small>додано до заходу</small></div></div>
          </div>
        </div>
      </section>

      {/* ---------------- ТЕМИ ---------------- */}
      <div className="lp-marquee" aria-hidden="true">
        <div className="track">
          {[0, 1].map((k) => (
            <ul key={k}>{TOPICS.map((t) => <li key={t + k}>{t}</li>)}</ul>
          ))}
        </div>
      </div>

      {/* ---------------- МОЖЛИВОСТІ (світла секція з хвилями) ---------------- */}
      <section className="lp-paper" id="features">
        <svg className="wave top" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true"><path d="M0 90V52C220 6 430 8 700 40s560 40 740-14V90Z" /></svg>
        <div className="lp-wrap">
          <div className="lp-head rv">
            <h2>Усе для заходів — без таблиць і нотаток у голові</h2>
            <p>Один простір, де заходи, файли, нагадування й звіти працюють разом, а додавати їх можна з телефону за кілька секунд.</p>
          </div>

          <div className="bento">
            <article className="tile t-bot spot rv" id="bot">
              <div className="tx"><span className="tic"><Ic n="bot" /></span><h3>Бот у Telegram</h3><p>Надішли що завгодно — отримаєш охайну чернетку. Усе, що бот не зрозумів, можна виправити кнопкою «Змінити».</p></div>
              <div className="inputs">
                <span><Ic n="pen" s={15} />Текст</span><span><Ic n="link" s={15} />Посилання</span><span><Ic n="img" s={15} />Фото афіші</span><span><Ic n="file" s={15} />PDF</span><span><Ic n="mic" s={15} />Голосове</span>
              </div>
              <div className="flow">
                <div className="bub">Хакатон з ШІ, 20 грудня, Львів</div>
                <div className="draft"><b>Хакатон зі штучного інтелекту</b><span>20.12 · Львів · очно</span><div className="bt"><i>Зберегти</i><i>Змінити</i></div></div>
              </div>
            </article>

            <article className="tile t-cal spot rv">
              <div className="tx"><span className="tic"><Ic n="cal" /></span><h3>Календар і нагадування</h3><p>Додавай у Google Calendar одним кліком. За день і за годину тобі нагадає бот.</p></div>
              <div className="mcal">
                {DAYS.map((d) => <span key={d} className={[d === 14 ? "hit" : "", d === 20 ? "hit2" : "", d === 9 ? "now" : ""].join(" ").trim()}>{d}</span>)}
              </div>
            </article>

            <article className="tile t-file spot rv">
              <div className="tx"><span className="tic"><Ic n="cert" /></span><h3>Сертифікати й матеріали</h3><p>Кілька файлів за раз, презентації, фото, посилання на Диск і на сайт коледжу.</p></div>
              <div className="files">
                <div><Ic n="cert" s={16} /><span>certificate.pdf</span><i style={{ ["--w" as string]: "100%" }} /></div>
                <div><Ic n="file" s={16} /><span>slides.pptx</span><i style={{ ["--w" as string]: "72%" }} /></div>
                <div><Ic n="img" s={16} /><span>photo-1.jpg</span><i style={{ ["--w" as string]: "46%" }} /></div>
              </div>
            </article>

            <article className="tile t-rep spot rv">
              <div className="tx"><span className="tic"><Ic n="chart" /></span><h3>Звіти й портфоліо</h3><p>Витяг за місяць чи рік, друк у PDF і публічна сторінка для резюме.</p></div>
              <div className="bars">
                {[34, 52, 40, 68, 58, 86].map((h, i) => <span key={i} style={{ ["--h" as string]: `${h}%`, ["--d" as string]: `${i * 90}ms` }} />)}
              </div>
            </article>

            <article className="tile t-team spot rv">
              <div className="tx"><span className="tic"><Ic n="users" /></span><h3>Спільні простори</h3><p>Для групи чи клубу: коментарі, «Я йду» й ролі. Кожен бачить лише своє та запрошене.</p></div>
              <div className="team">
                <div className="avs"><b>С</b><b>О</b><b>М</b><b>+4</b></div>
                <div className="cm">Хто їде на CTF у суботу?</div>
                <div className="going"><i>Я йду</i><span>5 ідуть</span></div>
              </div>
            </article>

            <article className="tile t-find spot rv">
              <div className="tx"><span className="tic"><Ic n="search" /></span><h3>Пошук заходів</h3><p>Не знаєш, куди піти? Попроси бота знайти конференції, хакатони чи курси за темою — він додасть знайдене на сайт.</p></div>
              <div className="finder">
                <div className="q"><Ic n="search" s={16} />знайти хакатон з ШІ<span className="caret" /></div>
                <div className="res"><b>AI Hackathon Kyiv</b><span>20 грудня · Київ · безкоштовно</span></div>
                <div className="res"><b>Applied AI Challenge</b><span>онлайн · реєстрація до 15 грудня</span></div>
                <div className="res"><b>Hack the Future</b><span>11 січня · Львів</span></div>
              </div>
            </article>
          </div>
        </div>
        <svg className="wave bot" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0V36C240 84 520 80 760 46S1220 -6 1440 40V0Z" /></svg>
      </section>

      {/* ---------------- ЯК ЦЕ ПРАЦЮЄ ---------------- */}
      <section className="lp-how" id="how">
        <div className="lp-wrap">
          <div className="lp-head dark rv">
            <h2>Від афіші до сертифіката <em>за чотири кроки</em></h2>
            <p>Ти робиш лише два з них: надсилаєш і підтверджуєш. Решта відбувається сама.</p>
          </div>
          <ol className="steps">
            {STEPS.map(([t, d, ic], i) => (
              <li key={t} className="step spot rv" style={{ ["--i" as string]: i }}>
                <span className="num">{i + 1}</span>
                <span className="sic"><Ic n={ic} s={22} /></span>
                <h3>{t}</h3>
                <p>{d}</p>
              </li>
            ))}
          </ol>

          <div className="facts rv">
            <div><b>0 ₴</b><span>безкоштовно</span></div>
            <div><b>25 МБ</b><span>на один файл</span></div>
            <div><b>3 хв</b><span>голосове для бота</span></div>
            <div><b>30 днів</b><span>кошик для видалених заходів</span></div>
          </div>
        </div>
      </section>

      {/* ---------------- ДЛЯ КОГО ---------------- */}
      <section className="lp-who">
        <div className="lp-wrap">
          <div className="lp-head dark rv"><h2>Для тих, хто постійно кудись їде, реєструється чи вчиться</h2></div>
          <div className="who">
            {([
              ["grad", "Студентам і школярам", "Курси, олімпіади, гуртки, відкриті лекції. У резюме чи на співбесіді все це можна показати одним посиланням."],
              ["code", "Учасникам хакатонів і CTF", "Дедлайни реєстрації, команди, презентації з виступів і результати — на одній сторінці, а нагадування приходять у Telegram."],
              ["users", "Командам і клубам", "Спільний простір для всіх: хто їде, що взяти, де матеріали. Права доступу — власник, редактор чи глядач."],
            ] as const).map(([ic, t, d]) => (
              <article key={t} className="glass wcard spot rv"><span className="tic"><Ic n={ic} s={20} /></span><h3>{t}</h3><p>{d}</p></article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- FAQ ---------------- */}
      <section className="lp-faq" id="faq">
        <div className="lp-wrap faq-grid">
          <div className="lp-head dark left rv"><h2>Часті питання</h2><p>Лишились питання? Реєстрація займає хвилину, а решту видно прямо в застосунку.</p></div>
          <div className="faq rv">
            {FAQ.map(([q, a]) => (
              <details key={q}><summary>{q}<span className="pm" aria-hidden="true" /></summary><p>{a}</p></details>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- ФІНАЛЬНИЙ CTA ---------------- */}
      <section className="lp-paper final">
        <svg className="wave top" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true"><path d="M0 90V40C260 90 520 84 800 48S1280 -4 1440 36V90Z" /></svg>
        <div className="lp-wrap final-in rv">
          <h2>Наведи лад у заходах за п’ять хвилин</h2>
          <p>Створи акаунт, підключи бота й надішли перший захід. Далі EventLog все підхопить.</p>
          <div className="lp-cta"><Link className="lp-btn solid dark" href="/login?mode=register">Створити акаунт</Link><Link className="lp-btn line" href="/login">Я вже тут</Link></div>
        </div>
        <svg className="wave bot" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0V44C220 -4 480 8 740 46S1240 86 1440 34V0Z" /></svg>
      </section>

      <footer className="lp-foot">
        <div className="lp-wrap foot-grid">
          <div>
            <Link href="/welcome" className="lp-brand"><img src="/icons/favicon-64.png" alt="" width={28} height={28} /><span>EventLog</span></Link>
            <p className="small">Трекер заходів, курсів і сертифікатів із Telegram-ботом.</p>
          </div>
          <div><b>Розділи</b><a href="#features">Можливості</a><a href="#how">Як це працює</a><a href="#faq">Питання</a></div>
          <div><b>Правове</b><Link href="/privacy">Конфіденційність</Link><Link href="/terms">Умови користування</Link><Link href="/status">Стан сервісу</Link></div>
          <div><b>Акаунт</b><Link href="/login">Увійти</Link><Link href="/login?mode=register">Створити акаунт</Link></div>
        </div>
        <div className="lp-wrap lp-copy2"><span>© {new Date().getFullYear()} EventLog</span></div>
      </footer>
    </div>
  );
}
