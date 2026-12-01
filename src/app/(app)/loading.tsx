export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Завантаження">
      <div className="sk sk-search" />
      <div className="sk sk-hero" />
      <div className="grid g3" style={{ marginBottom: 18 }}>
        {[0, 1, 2, 3].map((i) => <div key={i} className="sk sk-stat" />)}
      </div>
      <div className="sk sk-card" />
    </div>
  );
}
