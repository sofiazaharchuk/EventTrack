import Link from "next/link";
import { signInPassword, signUpPassword } from "../actions";

const ERRORS: Record<string, string> = {
  creds: "Невірна пошта або пароль.",
  email: "Перевір адресу пошти.",
  short: "Пароль має містити щонайменше 8 символів.",
  exists: "Акаунт з такою поштою вже існує — увійди.",
  signup: "Не вдалося створити акаунт.",
  link: "Посилання застаріло.",
};

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; error?: string; msg?: string }>;
}) {
  const sp = await searchParams;
  const register = sp.mode === "register";
  return (
    <main className="auth">
      <div className="card">
        <h1>📅 EventLog</h1>
        <p className="muted">Усі твої заходи, курси та сертифікати в одному місці.</p>

        <form action={register ? signUpPassword : signInPassword} className="grid">
          <div>
            <label htmlFor="email">Електронна пошта</label>
            <input id="email" name="email" type="email" required autoFocus placeholder="you@example.com" />
          </div>
          <div>
            <label htmlFor="password">Пароль{register ? " (від 8 символів)" : ""}</label>
            <input id="password" name="password" type="password" required minLength={register ? 8 : 1} autoComplete={register ? "new-password" : "current-password"} />
          </div>
          {sp.error && (
            <div className="small" style={{ color: "var(--danger)" }}>
              {ERRORS[sp.error] ?? "Помилка."}
              {sp.msg && <div className="muted">Деталі: {sp.msg}</div>}
            </div>
          )}
          <button className="btn primary">{register ? "Створити акаунт" : "Увійти"}</button>
        </form>

        <p className="small muted" style={{ marginTop: 12 }}>
          {register ? (
            <>Вже є акаунт? <Link href="/login">Увійти</Link></>
          ) : (
            <>Немає акаунта? <Link href="/login?mode=register">Зареєструватись</Link></>
          )}
        </p>
      </div>
    </main>
  );
}
