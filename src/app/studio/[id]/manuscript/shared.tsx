"use client";
import { useEffect, useId, useRef } from "react";
import { chapterLabel } from "@/components/studio/ProjectContext";
import type { Chapter, Project } from "@/lib/types";

/** "Chapter 3", "Chapter II.3", or the label itself when it's a word: "Prologue", "Part Two" */
export function chapterHeading(p: Project, id: string): string {
  const l = chapterLabel(p, id);
  return /^[\divxlc.]+$/i.test(l) ? `Chapter ${l}` : l;
}

/** "Chapter 3: The Problem" */
export function chapterName(p: Project, c: Chapter): string {
  return c.title ? `${chapterHeading(p, c.id)}: ${c.title}` : chapterHeading(p, c.id);
}

export const fmt = (n: number) => n.toLocaleString("en-GB");

export function minutesLabel(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** a dialog over the page: closes on Escape and on a click outside, and gives focus back when it closes */
export function Modal({ title, onClose, children, className = "", wide }: { title: string; onClose: () => void; children: React.ReactNode; className?: string; wide?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>("[data-autofocus]") || box.current?.querySelector<HTMLElement>("input, textarea, button");
    first?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); }
      // keep Tab inside the dialog
      if (e.key === "Tab" && box.current) {
        const all = [...box.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input, textarea, select")].filter((el) => el.offsetParent !== null);
        if (!all.length) return;
        const [a, z] = [all[0], all[all.length - 1]];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener("keydown", key, true);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", key, true);
      document.body.style.overflow = "";
      before?.focus?.();
    };
  }, []);
  return (
    <div className="modal-back ms-modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className={`modal ms-modal${wide ? " wide" : ""} ${className}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <div className="ms-modal-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
