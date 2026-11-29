"use client";
import type { ReactNode } from "react";

/** Кнопка форми з підтвердженням (щоб випадково не видалити). */
export function ConfirmButton({ message, className, children }: { message: string; className?: string; children: ReactNode }) {
  return (
    <button className={className} onClick={(e) => { if (!confirm(message)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
