import Link from "next/link";
import { requestPasswordReset, signIn, signInGoogle, signInPassword, signUpPassword } from "../actions";

const ERRORS: Record<string, string> = {
  creds: "Невірна пошта або пароль.",
  email: "Перевір адресу пошти.",
  short: "Пароль має містити щонайменше 8 символів.",
  exists: "Акаунт з такою поштою вже існує — увійди.",
  signup: "Не вдалося створити акаунт.",
  send: "Не вдалося надіслати лист. Спробуй пізніше або увійди з паролем чи через Google.",
  link: "Посилання застаріло або вже використане. Запроси нове.",
  google: "Вхід через Google не вдався або ще не налаштований (інструкція — у README, розділ «Вхід через Google»).",
};

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; error?: string; msg?: string; info?: string }>;
}) {
  const sp = await searchParams;
  const register = sp.mode === "register";
  const reset = sp.mode === "reset";
  const magic = sp.mode === "magic";

  const Error_ = sp.error ? (
    <div className="small" style={{ color: "var(--danger)" }}>
      {ERRORS[sp.error] ?? "Помилка."}
      {sp.msg && <div className="muted">Деталі: {sp.msg}</div>}
    </div>
  ) : null;

  return (
    <main className="auth">
      <div className="card">
        <h1 className="authlogo"><img src="/icons/favicon-64.png" alt="" width={34} height={34} /><span>EventLog</span></h1>
        <p className="muted">Усі твої заходи, курси та сертифікати в одному місці.</p>

        {sp.info === "reset" && (
          <div className="notice small" style={{ marginBottom: 12 }}>
            Якщо до цього акаунта підключено Telegram, ми надіслали туди посилання для скидання пароля.
            Якщо Telegram не підключено — увійди через Google або зареєструйся заново з іншою поштою.
          </div>
        )}

        {magic ? (
          <form action={signIn} className="grid">
            <p className="small muted">Вкажи пошту — ми надішлемо посилання, яке входить в акаунт без пароля.</p>
            {sp.info === "sent" && <div className="notice small">Лист надіслано. Відкрий його на цьому ж пристрої й натисни посилання (перевір «Спам»).</div>}
            <div>
              <label htmlFor="email">Електронна пошта</label>
              <input id="email" name="email" type="email" required autoFocus placeholder="you@example.com" />
            </div>
            {Error_}
            <button className="btn primary">Надіслати посилання</button>
            <p className="small"><Link href="/login">← Назад до входу</Link></p>
          </form>
        ) : reset ? (
          <form action={requestPasswordReset} className="grid">
            <p className="small muted">Вкажи пошту акаунта — посилання для нового пароля прийде в підключений Telegram-бот.</p>
            <div>
              <label htmlFor="email">Електронна пошта</label>
              <input id="email" name="email" type="email" required autoFocus placeholder="you@example.com" />
            </div>
            {Error_}
            <button className="btn primary">Надіслати посилання в Telegram</button>
            <p className="small"><Link href="/login">← Назад до входу</Link></p>
          </form>
        ) : (
          <>
            <form action={register ? signUpPassword : signInPassword} className="grid">
              <div>
                <label htmlFor="email">Електронна пошта</label>
                <input id="email" name="email" type="email" required autoFocus placeholder="you@example.com" />
              </div>
              <div>
                <label htmlFor="password">Пароль{register ? " (від 8 символів)" : ""}</label>
                <input id="password" name="password" type="password" required minLength={register ? 8 : 1} autoComplete={register ? "new-password" : "current-password"} />
              </div>
              {Error_}
              <button className="btn primary">{register ? "Створити акаунт" : "Увійти"}</button>
            </form>

            <div className="or small muted"><span>або</span></div>
            <form action={signInGoogle}>
              <button className="btn google" style={{ width: "100%" }}>
                <b style={{ color: "#4285f4" }}>G</b>&nbsp; Увійти через Google
              </button>
            </form>

            <p className="small muted" style={{ marginTop: 12 }}>
              {register ? (
                <>Вже є акаунт? <Link href="/login">Увійти</Link></>
              ) : (
                <>
                  Немає акаунта? <Link href="/login?mode=register">Зареєструватись</Link>
                  {" · "}
                  <Link href="/login?mode=reset">Забув пароль?</Link>
                  {" · "}
                  <Link href="/login?mode=magic">Вхід за посиланням з пошти</Link>
                </>
              )}
            </p>
          </>
        )}
        <p className="small muted" style={{ marginTop: 14, textAlign: "center" }}>
          Входячи, ти погоджуєшся з <Link href="/terms">умовами</Link> та <Link href="/privacy">політикою конфіденційності</Link>.
        </p>
      </div>
    </main>
  );
}
