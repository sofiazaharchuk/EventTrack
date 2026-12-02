import Link from "next/link";
import { Icon } from "./Icon";

type Step = { done: boolean; icon: string; title: string; text: string; href: string; cta: string };

/** Старт для нових користувачів: прогрес і чіткі кроки. Зникає, коли все виконано. */
export function Onboarding({ steps }: { steps: Step[] }) {
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const nextIdx = steps.findIndex((s) => !s.done);
  return (
    <section className="card onb" aria-label="Початок роботи">
      <div className="onb-head">
        <div>
          <h2>Почни тут</h2>
          <p className="small muted">{done === 0 ? "Чотири короткі кроки — і застосунок працює на тебе." : `Виконано ${done} з ${steps.length}. Ще трохи.`}</p>
        </div>
        <div className="onb-ring" aria-hidden="true" style={{ ["--p" as any]: `${(done / steps.length) * 100}%` }}><b>{done}/{steps.length}</b></div>
      </div>
      <ol className="onb-list">
        {steps.map((s, i) => (
          <li key={s.title} className={`onb-step${s.done ? " done" : ""}${i === nextIdx ? " next" : ""}`}>
            <span className="onb-ic">{s.done ? <Icon n="check" s={16} /> : <Icon n={s.icon} s={16} />}</span>
            <div className="onb-t"><b>{s.title}</b><span className="small muted">{s.text}</span></div>
            {!s.done && <Link href={s.href} className={`btn sm${i === nextIdx ? " primary" : ""}`}>{s.cta}</Link>}
          </li>
        ))}
      </ol>
    </section>
  );
}
