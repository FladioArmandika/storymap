"use client";
// A character's lasting details: eyes, scars, age. Each holds from the chapter that states it; a later value that
// differs is flagged unless the writer says the story changes it there.
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { chapterLabel, useStudio } from "@/components/studio/ProjectContext";
import { SaveText } from "@/components/studio/fields";
import { clashes, factsOf, labelKey } from "@/lib/facts";
import { newId } from "@/lib/ids";
import type { Character, Fact } from "@/lib/types";
import "./characters.css";

const COMMON = ["Age", "Eyes", "Hair", "Height", "Build", "Scar", "Voice", "Occupation", "Title", "Always carries"];

export function Details({ c, firstChapter }: { c: Character; firstChapter?: string }) {
  const { project, update } = useStudio();
  const [fresh, setFresh] = useState<string | null>(null);
  // in story order, except that one just added stays at the bottom, by the button, while it's filled in
  const facts = useMemo(() => {
    const all = factsOf(project, c.id);
    const last = (f: Fact) => f.id === fresh || !f.label.trim();
    return [...all.filter((f) => !last(f)), ...all.filter(last)];
  }, [project, c.id, fresh]);
  const clash = useMemo(() => new Map(clashes(project).filter((x) => x.later.character === c.id).map((x) => [x.later.id, x.earlier])), [project, c.id]);
  // earlier details with the same label, so a change can be marked only where there is something to change from
  const hasEarlier = useMemo(() => {
    const seen = new Set<string>();
    const out = new Set<string>();
    for (const f of facts) { const k = labelKey(f.label); if (k && seen.has(k)) out.add(f.id); seen.add(k); }
    return out;
  }, [facts]);
  const labels = useMemo(() => [...new Set([...(project.facts || []).map((f) => f.label.trim()).filter(Boolean), ...COMMON])], [project.facts]);
  const list = useRef<HTMLUListElement>(null);

  const set = (id: string, fn: (f: Fact) => void) => update((p) => { const f = p.facts?.find((x) => x.id === id); if (f) fn(f); });
  const add = async () => {
    const id = newId();
    const chapter = firstChapter || project.chapters[0]?.id;
    if (!chapter) return;
    await update((p) => { (p.facts ||= []).push({ id, character: c.id, label: "", value: "", chapter }); });
    setFresh(id);
    requestAnimationFrame(() => list.current?.querySelector<HTMLInputElement>(`[data-fact="${id}"] input`)?.focus());
  };
  const remove = (id: string) => update((p) => { p.facts = (p.facts || []).filter((f) => f.id !== id); });

  return (
    <section className="detail-block" aria-labelledby={`details-${c.id}`}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 id={`details-${c.id}`} className="section-label">Details</h2>
        <span className="faint" style={{ fontSize: 12.5 }}>Private. Continuity checks each one against the one before.</span>
      </div>
      {facts.length === 0 ? (
        <p className="faint" style={{ margin: "0 0 12px" }}>No details yet: eyes, a scar, an age. Claude records them as it reads, or add them here.</p>
      ) : (
        <ul className="fact-list" ref={list}>
          {facts.map((f, i) => {
            const was = clash.get(f.id);
            // details stated by one sentence show it once, under the last of them
            const next = facts[i + 1];
            const quote = f.quote && !(next && next.quote === f.quote && next.chapter === f.chapter) ? f.quote : "";
            return (
              <li key={f.id} data-fact={f.id} className={`fact${was ? " clash" : ""}${fresh === f.id ? " fresh" : ""}`}>
                <select className="select fact-ch" aria-label="Chapter that states it" value={f.chapter} onChange={(e) => { const v = e.target.value; set(f.id, (x) => { x.chapter = v; }); }}>
                  {!project.chapters.some((ch) => ch.id === f.chapter) && <option value={f.chapter}>deleted</option>}
                  {project.chapters.map((ch) => <option key={ch.id} value={ch.id}>ch {chapterLabel(project, ch.id)}</option>)}
                </select>
                <SaveText className="input fact-label" value={f.label} placeholder="Detail" list="fact-labels" aria-label="Detail"
                  onSave={(v) => set(f.id, (x) => { x.label = v.trim(); })} />
                <SaveText className="input fact-value" value={f.value} placeholder="As the book has it" aria-label={`${f.label || "Detail"}: value`}
                  onSave={(v) => set(f.id, (x) => { x.value = v.trim(); })} />
                <button className="icon-btn fact-del" aria-label={`Delete ${f.label || "this detail"}`} onClick={() => remove(f.id)}>×</button>
                {(was || f.change || quote) && (
                  <div className="fact-more">
                    {was && (
                      <p className="fact-warn">
                        Chapter {chapterLabel(project, was.chapter)} has “{was.value}”.{" "}
                        <button className="linkish" onClick={() => set(f.id, (x) => { x.change = true; })}>The story changes it here</button>
                      </p>
                    )}
                    {f.change && hasEarlier.has(f.id) && (
                      <p className="fact-changed">Changes here <button className="linkish" onClick={() => set(f.id, (x) => { delete x.change; })}>Undo</button></p>
                    )}
                    {quote && <q className="ai-quote">{quote}</q>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <datalist id="fact-labels">{labels.map((l) => <option key={l} value={l} />)}</datalist>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn small" onClick={add} disabled={!project.chapters.length}>Add a detail</button>
        {clash.size > 0 && <Link className="ov-more" href={`/studio/${project.id}/continuity/`}>See it in Continuity →</Link>}
      </div>
    </section>
  );
}
