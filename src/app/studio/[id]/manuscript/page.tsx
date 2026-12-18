"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useStudio } from "@/components/studio/ProjectContext";
import { chaptersToRead } from "@/lib/ai/client";
import { countWords, readingMinutes } from "@/lib/manuscript";
import { ChapterBible, bibleCount } from "./ChapterBible";
import { ChapterEditor } from "./ChapterEditor";
import { ChapterList } from "./ChapterList";
import { FindModal } from "./FindModal";
import { ImportModal } from "./ImportModal";
import { chapterHeading, fmt, minutesLabel } from "./shared";
import "./manuscript.css";

export default function ManuscriptPage() {
  const { project } = useStudio();
  const router = useRouter();
  const params = useSearchParams();
  const [focus, setFocus] = useState(false);
  const [tab, setTab] = useState<"write" | "bible">("write");
  const [listOpen, setListOpen] = useState(false);
  // ?import=1 arrives from the overview's "Paste or import a draft"
  const [modal, setModal] = useState<null | "import" | "find">(() => (params.get("import") ? "import" : null));

  const selected = project.chapters.find((c) => c.id === params.get("ch")) || project.chapters[0];
  const base = `/studio/${project.id}/manuscript/`;
  const go = (id: string) => { setListOpen(false); router.replace(`${base}?ch=${id}`); };

  const totals = useMemo(() => {
    const words = project.chapters.reduce((n, c) => n + countWords(c.text), 0);
    return { words, published: project.chapters.filter((c) => c.published).length };
  }, [project.chapters]);

  // Escape leaves focus mode
  useEffect(() => {
    if (!focus) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !modal) setFocus(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [focus, modal]);

  const toRead = useMemo(() => chaptersToRead(project).length, [project]);
  if (!selected) return null;
  const n = bibleCount(project, selected.id);
  const at = params.get("at");

  return (
    <div className="page ms-page">
      <div className="page-head ms-head">
        <div>
          <h1>Manuscript</h1>
          <p className="ms-totals">
            <span>{project.chapters.length} {project.chapters.length === 1 ? "chapter" : "chapters"}</span>
            <span>{fmt(totals.words)} words</span>
            {totals.words > 0 && <span>{minutesLabel(readingMinutes(totals.words))} to read</span>}
            <span>{totals.published} published</span>
          </p>
        </div>
        <div className="page-actions">
          {toRead > 1 && <Link className="btn" href={`/studio/${project.id}/#read-book`}>Read the book with Claude</Link>}
          <button className="btn" onClick={() => setModal("find")}>Find</button>
          <button className="btn" onClick={() => setModal("import")}>Import</button>
          <button className="btn" onClick={() => setFocus(true)} aria-pressed={focus}>Focus mode</button>
        </div>
      </div>

      <div className="ms-wrap">
        <div className={`ms tab-${tab}${focus ? " focus" : ""}${listOpen ? " list-open" : ""}`}>
          <button type="button" className="ms-list-toggle" aria-expanded={listOpen} onClick={() => setListOpen((o) => !o)}>
            <span className="label">Chapters</span>
            <span className="grow">{chapterHeading(project, selected.id)}{selected.title && <span className="faint"> · {selected.title}</span>}</span>
            <span aria-hidden="true">{listOpen ? "▴" : "▾"}</span>
          </button>
          <ChapterList selected={selected} go={go} />

          <div className="tabs ms-tabs" role="tablist" aria-label="Chapter views">
            <button role="tab" aria-selected={tab === "write"} onClick={() => setTab("write")}>Write</button>
            <button role="tab" aria-selected={tab === "bible"} onClick={() => setTab("bible")}>In this chapter{n > 0 && <span className="tab-n">{n}</span>}</button>
          </div>

          <section className="ms-centre" aria-label="Chapter">
            <ChapterEditor key={selected.id} chapter={selected} go={go} jump={at ? { at: Number(at), len: Number(params.get("len") || 0) } : undefined} />
          </section>

          <ChapterBible key={selected.id} chapter={selected} />
        </div>
      </div>

      {focus && (
        <button className="btn small ms-unfocus" onClick={() => setFocus(false)}>
          Leave focus mode <span className="kbd">Esc</span>
        </button>
      )}
      {modal === "import" && <ImportModal onClose={() => setModal(null)} go={go} />}
      {modal === "find" && <FindModal onClose={() => setModal(null)} />}
    </div>
  );
}
