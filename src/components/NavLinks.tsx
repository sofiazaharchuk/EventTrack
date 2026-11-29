"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS: [string, string, string][] = [
  ["/", "🏠", "Головна"],
  ["/events", "📋", "Заходи"],
  ["/calendar", "🗓", "Календар"],
  ["/reports", "📊", "Звіти"],
  ["/settings", "⚙️", "Налаштування"],
];

export function NavLinks() {
  const path = usePathname();
  return (
    <>
      {ITEMS.map(([href, icon, label]) => {
        const on = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} className={`nav${on ? " on" : ""}`}>
            <span className="ic-nav">{icon}</span>
            <span className="lbl">{label}</span>
          </Link>
        );
      })}
    </>
  );
}
