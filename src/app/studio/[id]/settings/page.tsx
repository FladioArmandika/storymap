"use client";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useStudio } from "@/components/studio/ProjectContext";
import { Field, SaveText } from "@/components/studio/fields";
import { db, deleteProject, exportProject, restoreSnapshot, setSetting, snapshot, useSetting } from "@/lib/db";
import type { MapImage, StateStyle } from "@/lib/types";

const STYLES: { value: StateStyle; label: string }[] = [
  { value: "normal", label: "as usual" },
  { value: "marked", label: "marked" },
  { value: "gone", label: "gone from the map" },
];

/** the writer's map picture, made small enough to keep in the browser and publish: at most 2400px wide */
async function loadMap(file: File): Promise<MapImage> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 2400 / img.naturalWidth);
    const width = Math.round(img.naturalWidth * scale), height = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
    return { src: canvas.toDataURL("image/jpeg", 0.86), width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function SettingsPage() {
  const { project, update } = useStudio();
  const router = useRouter();
  const key = useSetting<string>("anthropicKey", "");
  const [keyDraft, setKeyDraft] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [newState, setNewState] = useState("");
  const [mapError, setMapError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const versions = useLiveQuery(() => db.snapshots.where("projectId").equals(project.id).reverse().sortBy("at"), [project.id]);

  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(exportProject(project));
    a.download = `${(project.title || "story").replace(/[^\w\- ]+/g, "").trim() || "story"}.kenning.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const pickMap = async (f?: File) => {
    if (!f) return;
    setMapError("");
    try {
      const image = await loadMap(f);
      await snapshot(project.id, "Before changing the map picture");
      await update((p) => { p.mapImage = image; p.mapMode = "image"; });
    } catch {
      setMapError("That picture couldn’t be opened. Try a PNG or JPEG.");
    }
  };
  const remove = async () => {
    if (!window.confirm(`Delete “${project.title || "this story"}” and all its versions from this browser? This can’t be undone.${project.publication ? " The published map stays online until you unpublish it." : ""}`)) return;
    await deleteProject(project.id);
    router.replace("/studio/");
  };

  return (
    <div className="page settings">
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>The story’s details, its map, the states characters can be in, Claude, backups and earlier versions.</p>
        </div>
      </div>

      <section className="set-block" aria-labelledby="s-story">
        <h2 id="s-story" className="section-label">The story</h2>
        <div className="detail-grid">
          <Field label="Title"><SaveText value={project.title} onSave={(v) => update((p) => { p.title = v; })} /></Field>
          <Field label="Author"><SaveText value={project.author} onSave={(v) => update((p) => { p.author = v; })} placeholder="As readers will see it" /></Field>
          <Field label="Genre"><SaveText value={project.genre} onSave={(v) => update((p) => { p.genre = v; })} placeholder="Gothic horror, space opera…" /></Field>
        </div>
        <Field label="Logline" hint="One or two sentences. Readers see it on the published map.">
          <SaveText multiline rows={2} value={project.logline} onSave={(v) => update((p) => { p.logline = v; })} />
        </Field>
      </section>

      <section className="set-block" aria-labelledby="s-map">
        <h2 id="s-map" className="section-label">The map</h2>
        <div className="map-modes" role="radiogroup" aria-label="Kind of map">
          <button role="radio" aria-checked={project.mapMode === "world"} className={`map-mode${project.mapMode === "world" ? " on" : ""}`} onClick={() => update((p) => { p.mapMode = "world"; })}>
            <b>The real world</b><span>Places have a latitude and longitude, on a map of the Earth.</span>
          </button>
          <button role="radio" aria-checked={project.mapMode === "image"} className={`map-mode${project.mapMode === "image" ? " on" : ""}`} onClick={() => update((p) => { p.mapMode = "image"; })}>
            <b>An invented world</b><span>Your own map picture. Places are pinned on it.</span>
          </button>
        </div>
        {project.mapMode === "image" && (
          <div className="map-pic">
            {project.mapImage ? (
              // eslint-disable-next-line @next/next/no-img-element -- a data: URL the writer uploaded
              <img src={project.mapImage.src} alt="Your map" width={project.mapImage.width} height={project.mapImage.height} />
            ) : (
              <div className="map-pic-empty">No picture yet. Until there is one, places sit on a plain parchment.</div>
            )}
            <div className="row">
              <button className="btn small" onClick={() => fileRef.current?.click()}>{project.mapImage ? "Replace the picture" : "Upload a map picture"}</button>
              {project.mapImage && <button className="btn small ghost" onClick={() => update((p) => { delete p.mapImage; })}>Remove</button>}
              <span className="faint" style={{ fontSize: 13 }}>PNG or JPEG. Pins keep their place if the new picture has the same shape.</span>
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { pickMap(e.target.files?.[0]); e.target.value = ""; }} />
            {mapError && <p className="form-error" role="alert">{mapError}</p>}
          </div>
        )}
      </section>

      <section className="set-block" aria-labelledby="s-states">
        <h2 id="s-states" className="section-label">What can happen to a character</h2>
        <p className="set-help">For a change that lasts, like being cursed, captured or killed. You record it in the chapter where it happens. On the reader’s map, <em>marked</em> draws a ring around the character; <em>gone</em> takes them off the map from that chapter on.</p>
        <table className="table" style={{ maxWidth: 560 }}>
          <thead><tr><th>State</th><th>On the map</th><th aria-label="Remove" /></tr></thead>
          <tbody>
            {Object.entries(project.states).map(([name, style]) => {
              const used = project.stateChanges.some((s) => s.state === name);
              return (
                <tr key={name}>
                  <td style={{ color: "var(--ink)" }}>{name}</td>
                  <td>
                    <select className="select" style={{ height: 32 }} value={style} aria-label={`How ${name} shows`} onChange={(e) => { const v = e.target.value as StateStyle; update((p) => { p.states[name] = v; }); }}>
                      {STYLES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                    </select>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <button className="btn small ghost" disabled={used} title={used ? "A character is in this state somewhere in the story" : undefined} onClick={() => update((p) => { delete p.states[name]; })}>Remove</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <form className="row" style={{ marginTop: 10, maxWidth: 560 }} onSubmit={(e) => {
          e.preventDefault();
          const n = newState.trim().toLowerCase();
          if (!n || n in project.states) return;
          update((p) => { p.states[n] = "marked"; });
          setNewState("");
        }}>
          <input className="input" value={newState} onChange={(e) => setNewState(e.target.value)} placeholder="cursed, turned, in disguise…" aria-label="New state" />
          <button className="btn small" type="submit" disabled={!newState.trim()}>Add</button>
        </form>
      </section>

      <section className="set-block" id="ai" aria-labelledby="s-ai">
        <h2 id="s-ai" className="section-label">Claude</h2>
        <p className="set-help">
          Claude reads chapters, checks continuity and answers questions about the bible. This site lends a few requests an hour;
          with your own <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">Anthropic API key</a> there’s no limit and you pay Anthropic directly.
          The key stays in this browser and goes only to this site’s server, to call Claude; it is never stored there.
        </p>
        {key ? (
          <div className="row">
            <code className="key">{showKey ? key : `${key.slice(0, 10)}…${key.slice(-4)}`}</code>
            <button className="btn small ghost" onClick={() => setShowKey((s) => !s)}>{showKey ? "Hide" : "Show"}</button>
            <button className="btn small ghost danger" onClick={() => setSetting("anthropicKey", "")}>Forget the key</button>
          </div>
        ) : (
          <form className="row" style={{ maxWidth: 560 }} onSubmit={(e) => { e.preventDefault(); if (keyDraft.trim()) { setSetting("anthropicKey", keyDraft.trim()); setKeyDraft(""); } }}>
            <input className="input" type="password" autoComplete="off" spellCheck={false} value={keyDraft} onChange={(e) => setKeyDraft(e.target.value)} placeholder="sk-ant-…" aria-label="Anthropic API key" />
            <button className={`btn small${keyDraft.trim().startsWith("sk-") ? " primary" : ""}`} type="submit" disabled={!keyDraft.trim().startsWith("sk-")}>Save the key</button>
          </form>
        )}
        <p className="faint" style={{ fontSize: 13, marginTop: 8 }}>The key is shared by every story in this browser.</p>
      </section>

      <section className="set-block" aria-labelledby="s-backup">
        <h2 id="s-backup" className="section-label">Backup</h2>
        <p className="set-help">Everything lives in this browser. Download a copy now and then; import it from the studio’s front page to bring it back, or to move to another computer.</p>
        <div className="row">
          <button className="btn small" onClick={download}>Download this story</button>
          <Link className="btn small ghost" href={`/studio/${project.id}/export/`}>Export the bible as Word or PDF</Link>
        </div>
      </section>

      <section className="set-block" id="versions" aria-labelledby="s-versions">
        <h2 id="s-versions" className="section-label">Earlier versions</h2>
        <p className="set-help">Saved before anything big: Claude’s suggestions, deletions, restores. The last 30 are kept.</p>
        <div className="row" style={{ marginBottom: 12 }}>
          <button className="btn small" onClick={() => snapshot(project.id, "Saved by hand")}>Save a version now</button>
        </div>
        {versions?.length ? (
          <ul className="versions">
            {versions.map((v) => (
              <li key={v.id}>
                <span className="grow">{v.label}<span className="faint"> · {v.data.chapters.length} chapters, {v.data.characters.length} characters</span></span>
                <time className="faint mono" dateTime={new Date(v.at).toISOString()}>{new Date(v.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
                <button className="btn small ghost" onClick={() => { if (window.confirm("Go back to this version? The story as it is now is saved first, so you can come back to it.")) restoreSnapshot(v.id!); }}>Restore</button>
              </li>
            ))}
          </ul>
        ) : <p className="faint" style={{ fontSize: 14 }}>None yet.</p>}
      </section>

      <section className="set-block" aria-labelledby="s-danger">
        <h2 id="s-danger" className="section-label">Delete</h2>
        <button className="btn small danger" onClick={remove}>Delete this story</button>
      </section>
    </div>
  );
}
