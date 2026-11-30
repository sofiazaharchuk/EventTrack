export type DoneEvent = { hours: number | null; type: string; my_role: string; event_files?: { kind: string }[] | null };
export type Achievement = { id: string; icon: string; title: string; desc: string; done: boolean; progress: string };

/** Прості досягнення за завершеними заходами (чиста функція). */
export function achievements(done: DoneEvent[]): Achievement[] {
  const n = done.length;
  const hours = done.reduce((s, e) => s + (Number(e.hours) || 0), 0);
  const certs = done.filter((e) => e.event_files?.some((f) => f.kind === "certificate")).length;
  const speaker = done.filter((e) => e.my_role === "speaker").length;
  const winner = done.filter((e) => e.my_role === "winner").length;
  const types = new Set(done.map((e) => e.type)).size;
  const mk = (id: string, icon: string, title: string, desc: string, cur: number, goal: number): Achievement => ({
    id, icon, title, desc, done: cur >= goal, progress: `${Math.min(cur, goal)}/${goal}`,
  });
  return [
    mk("first", "🌱", "Перший крок", "Заверши перший захід", n, 1),
    mk("n5", "⭐", "П'ятірка", "5 завершених заходів", n, 5),
    mk("n10", "🏅", "Десятка", "10 завершених заходів", n, 10),
    mk("n25", "🏆", "Чверть сотні", "25 завершених заходів", n, 25),
    mk("c1", "🎓", "Перший сертифікат", "Додай сертифікат до заходу", certs, 1),
    mk("c5", "📜", "Колекціонерка", "5 заходів із сертифікатом", certs, 5),
    mk("h10", "⏱", "10 годин", "10 годин навчання", hours, 10),
    mk("h50", "🔥", "50 годин", "50 годин навчання", hours, 50),
    mk("h100", "💎", "100 годин", "100 годин навчання", hours, 100),
    mk("sp", "🎤", "На сцені", "Виступи як спікерка", speaker, 1),
    mk("win", "🥇", "Переможниця", "Перемога на заході", winner, 1),
    mk("var", "🧭", "Різноманіття", "3 різні типи заходів", types, 3),
  ];
}
