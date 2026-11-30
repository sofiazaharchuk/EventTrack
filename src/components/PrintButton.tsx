"use client";
export function PrintButton({ label = "🖨 Друк / PDF" }: { label?: string }) {
  return <button type="button" className="btn" onClick={() => window.print()}>{label}</button>;
}
