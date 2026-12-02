"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

const ITEMS: [string, string, string][] = [
  ["/", "home", "Головна"],
  ["/events", "list", "Заходи"],
  ["/calendar", "cal", "Календар"],
  ["/reports", "chart", "Звіти"],
  ["/settings", "sliders", "Налаштування"],
];

export function NavLinks() {
  const path = usePathname();
  return (
    <>
      {ITEMS.map(([href, icon, label]) => {
        const on = href === "/" ? path === "/" : path.startsWith(href);
        return (
          <Link key={href} href={href} className={`nav${on ? " on" : ""}`}>
            <span className="ic-nav"><Icon n={icon} s={20} /></span>
            <span className="lbl">{label}</span>
          </Link>
        );
      })}
    </>
  );
}
