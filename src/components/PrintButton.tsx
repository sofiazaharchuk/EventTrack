"use client";
import { Icon } from "./Icon";
export function PrintButton({ label = "Зберегти як PDF" }: { label?: string }) {
  return <button type="button" className="btn" onClick={() => window.print()}><Icon n="download" s={16} />{label}</button>;
}
