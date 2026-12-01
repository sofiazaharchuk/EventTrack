import Link from "next/link";

export const metadata = { title: "Сторінку не знайдено — EventLog" };

export default function NotFound() {
  return (
    <main className="doc" style={{ textAlign: "center", paddingTop: 90 }}>
      <div style={{ fontSize: 64, fontWeight: 700, letterSpacing: "-.05em", color: "var(--brand)" }}>404</div>
      <h1>Такої сторінки нема</h1>
      <p className="muted">Можливо, посилання застаріло або захід перенесено в кошик.</p>
      <p style={{ marginTop: 18 }}><Link className="btn primary" href="/">На головну</Link></p>
    </main>
  );
}
