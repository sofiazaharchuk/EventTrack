"use client";
import { useEffect } from "react";
import Link from "next/link";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="card" style={{ textAlign: "center", padding: "36px 20px" }}>
      <div style={{ fontSize: 40 }}>😕</div>
      <h2 style={{ marginTop: 8 }}>Щось пішло не так</h2>
      <p className="muted">Сторінка не завантажилась. Це може бути тимчасовий збій — спробуй ще раз.</p>
      <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
        <button className="btn primary" onClick={() => reset()}>Спробувати знову</button>
        <Link className="btn" href="/">На головну</Link>
      </div>
      {error.digest && <p className="small muted" style={{ marginTop: 14 }}>Код помилки: {error.digest}</p>}
    </div>
  );
}
