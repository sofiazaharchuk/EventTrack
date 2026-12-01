"use client";
import { useEffect } from "react";

/** Живі ефекти лендингу: поява блоків при прокрутці, підсвітка під курсором, непрозора шапка після прокрутки.
 *  Без JS сторінка повністю читається — приховування вмикається лише класом .js. */
export function LandingFX() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".lp");
    if (!root) return;
    root.classList.add("js");

    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }),
      { threshold: 0.16, rootMargin: "0px 0px -6% 0px" },
    );
    root.querySelectorAll(".rv").forEach((el) => io.observe(el));

    const nav = root.querySelector<HTMLElement>(".lp-nav");
    const onScroll = () => nav?.classList.toggle("solid", window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const onMove = (e: PointerEvent) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>(".spot");
      if (!t) return;
      const r = t.getBoundingClientRect();
      t.style.setProperty("--mx", `${e.clientX - r.left}px`);
      t.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    root.addEventListener("pointermove", onMove);

    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      root.removeEventListener("pointermove", onMove);
      root.classList.remove("js");
    };
  }, []);
  return null;
}
