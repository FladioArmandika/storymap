"use client";
import { useEffect, useRef } from "react";

/**
 * Plays a CSS sequence once, when the element is first scrolled into view.
 * The content is fully visible without script: the hidden starting state ("armed") is only
 * set once this runs, and never when the reader asks for less motion.
 */
export function PlayOnView({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    el.classList.add("armed");
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      el.classList.add("play");
      io.disconnect();
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={className} {...rest}>{children}</div>;
}
