export default function Loading() {
  return (
    <div aria-busy="true">
      <div className="skel" style={{ height: 120, borderRadius: 16, marginBottom: 18 }} />
      <div className="grid g3" style={{ marginBottom: 18 }}>
        {[0, 1, 2].map((i) => <div key={i} className="skel" style={{ height: 78, borderRadius: 14 }} />)}
      </div>
      <div className="grid g2">
        <div className="skel" style={{ height: 240, borderRadius: 14 }} />
        <div className="skel" style={{ height: 240, borderRadius: 14 }} />
      </div>
    </div>
  );
}
