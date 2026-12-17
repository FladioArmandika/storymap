import { readFileSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import { Mark } from "@/components/Mark";
import { PlayOnView } from "@/components/PlayOnView";
import "./landing.css";

interface Classic { slug: string; title: string; author?: string; year?: number; chapters?: number }
const classics: Classic[] = JSON.parse(readFileSync(path.join(process.cwd(), "web", "stories", "index.json"), "utf8"));
const REPO = "https://github.com/FladioArmandika/storymap";
const DEMO = "/studio/?try=hound-of-the-baskervilles";

const SECTIONS = [
  { name: "Manuscript", text: "Bring in a Word file or paste a draft, and it splits into chapters. Write in a quiet editor; find anything across the book." },
  { name: "Outline", text: "Plan chapters before you write them and move them until the order is right. Claude tells you what a draft left out of its plan." },
  { name: "Characters", text: "Who they are to readers, and the notes only you see. Eyes, scars and ages, each from the chapter that states it." },
  { name: "Appearances", text: "Who is on the page in every chapter, who tells it, and who has been gone too long." },
  { name: "Places", text: "Pinned on a real map, or on your own map of an invented world. Who was where, chapter by chapter." },
  { name: "Relationships", text: "A graph of who is what to whom, and when each bond begins and ends." },
  { name: "Timeline", text: "Every event in story time, turning points marked, with the line from the text it rests on." },
  { name: "Plot threads", text: "Every mystery, subplot and promise: where it opens, moves on and pays off, across the whole book on one chart." },
  { name: "Lore", text: "Magic systems, histories, rules of the world. Linked to the people and places they touch." },
  { name: "Story map", text: "The map your readers will see, drawn live as you build, scrubbed chapter by chapter." },
  { name: "Continuity", text: "Checks that catch the bible contradicting itself, and the threads you left hanging." },
];

export default function Home() {
  return (
    <div className="land">
      <header className="land-top">
        <Link href="/" className="land-brand" aria-label="Storymap"><Mark size={24} /><span>Storymap</span></Link>
        <nav aria-label="Site">
          <a href="/classics/">The classics</a>
          <a href={REPO} rel="noopener">Source</a>
          <Link href="/studio/" className="btn small primary">Open the studio</Link>
        </nav>
      </header>

      <main>
        <section className="hero">
          <p className="eyebrow">A story bible for novelists</p>
          <h1>Keep the whole book <em>in your head</em>, without keeping it in your head.</h1>
          <p className="lede">
            Storymap is where the bible of your novel lives: every character, place, relationship and event, chapter by chapter.
            Claude reads your chapters and fills it in, then checks the book against itself. When it’s ready, publish a map readers follow without spoilers.
          </p>
          <div className="hero-cta">
            <Link href="/studio/" className="btn primary">Start a story</Link>
            <Link href={DEMO} className="btn">Open a finished bible</Link>
          </div>
          <p className="hero-note">Free, no account. Your book stays in your browser.</p>
          <figure className="hero-shot">
            <picture>
              <img src="/landing/studio-1440.jpg" srcSet="/landing/studio-1440.jpg 1440w, /landing/studio-2880.jpg 2880w" sizes="(max-width: 1240px) 100vw, 1180px" width={1440} height={900}
                alt="The studio open on chapter 7 of The Hound of the Baskervilles: the chapter list, the chapter’s text, and beside it what the bible records as happening in it." />
            </picture>
          </figure>
        </section>

        <section className="band" aria-labelledby="l-bible">
          <div className="band-head">
            <p className="eyebrow">The bible</p>
            <h2 id="l-bible">Everything about the book, in one place, in order.</h2>
            <p>Every entry is filed under the chapter it belongs to, so the bible can tell you what was true at any point in the story, and what wasn’t yet.</p>
          </div>
          <ol className="sections">
            {SECTIONS.map((s, i) => (
              <li key={s.name}>
                <span className="sec-n">{String(i + 1).padStart(2, "0")}</span>
                <h3>{s.name}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="band split-band" aria-labelledby="l-claude">
          <div>
            <p className="eyebrow">Claude, reading along</p>
            <h2 id="l-claude">It reads the chapter. You decide what goes in the bible.</h2>
            <p>Ask Claude to read a chapter and it proposes who appears, where they go, what happens and who learns what. Nothing changes until you tick it. Before anything is added, the bible is saved, so one click takes it back.</p>
            <ul className="ticks">
              <li><b>Or the whole book.</b> Paste a draft and let Claude build the bible, chapter after chapter, each read knowing what came before. One step undoes it all.</li>
              <li><b>Continuity, checked twice.</b> Rules catch the bible contradicting itself: a dead man walking, a scar that moves to the other cheek. Claude catches what only a reader would: a letter answered before it was sent, a journey made too fast.</li>
              <li><b>Ask the bible.</b> “What does Beryl know by chapter 9?” Answers come from your book, with the chapters to look in.</li>
            </ul>
          </div>
          <PlayOnView className="mock" aria-label="An example: Claude’s suggestions for chapter 7 of The Hound of the Baskervilles">
            <div className="mock-head">
              <span className="mock-mark">✦</span>
              <div>
                <b>Read with Claude</b>
                <span className="mock-status">
                  <span className="mock-reading" aria-hidden="true"><i /> Reading chapter 7…</span>
                  <span className="mock-found">9 suggestions from chapter 7 to review.</span>
                </span>
              </div>
            </div>
            <div className="mock-group" style={{ "--i": 0 } as React.CSSProperties}>Characters</div>
            <label className="mock-item" style={{ "--i": 1 } as React.CSSProperties}><input type="checkbox" defaultChecked tabIndex={-1} /> <span>Jack Stapleton <i>naturalist, neighbour of the Hall</i><em>new</em></span></label>
            <label className="mock-item" style={{ "--i": 2 } as React.CSSProperties}><input type="checkbox" defaultChecked tabIndex={-1} /> <span>Beryl Stapleton <i>introduced as his sister</i><em>new</em></span></label>
            <div className="mock-group" style={{ "--i": 3 } as React.CSSProperties}>Events</div>
            <label className="mock-item" style={{ "--i": 4 } as React.CSSProperties}><input type="checkbox" defaultChecked tabIndex={-1} /> <span>Stapleton warns Watson of the Grimpen Mire<q>A false step yonder means death to man or beast.</q></span></label>
            <label className="mock-item off" style={{ "--i": 5 } as React.CSSProperties}><input type="checkbox" tabIndex={-1} /> <span>A pony is lost in the bog</span></label>
            <div className="mock-group" style={{ "--i": 6 } as React.CSSProperties}>Relationships</div>
            <label className="mock-item" style={{ "--i": 7 } as React.CSSProperties}><input type="checkbox" defaultChecked tabIndex={-1} /> <span>Beryl Stapleton is family of Jack Stapleton</span></label>
            <div className="mock-actions" style={{ "--i": 8 } as React.CSSProperties}><span className="btn small primary">Add 4 to the bible</span><span className="btn small ghost">Dismiss all</span></div>
          </PlayOnView>
        </section>

        <section className="band split-band flip" aria-labelledby="l-pub">
          <div>
            <p className="eyebrow">Publishing</p>
            <h2 id="l-pub">Give readers the map. Never the ending.</h2>
            <p>Publish the chapters that are out and readers get a map of your book: where everyone is, who knows whom, what just happened. It stops at the chapter they’ve reached. A character introduced in chapter 9 doesn’t exist for them until they get there.</p>
            <p>Private notes, lore and the manuscript itself are never published.</p>
            <p><a href="/classics/call-of-the-wild/1/" className="text-link">See a published map →</a></p>
          </div>
          <figure className="shot">
            <img src="/classics/preview/viewer-1440.jpg" width={1440} height={900} loading="lazy"
              alt="A reader’s map of The Call of the Wild at chapter one: Buck’s journey north, the people he has met, and the chapter’s events." />
          </figure>
        </section>

        <section className="band" aria-labelledby="l-classics">
          <div className="band-head">
            <p className="eyebrow">Eleven classics, mapped</p>
            <h2 id="l-classics">See finished bibles first.</h2>
            <p>Storymap began as spoiler-free maps of classic novels. Each opens in the studio as a complete example to explore and take apart, or read as a published map.</p>
          </div>
          <ul className="classics">
            {classics.map((c) => (
              <li key={c.slug}>
                {/* the classics are a static site beside the app, so a plain link, not a prefetching <Link> */}
                <a href={`/classics/${c.slug}/`} className="classic-card">
                  <img src={`/classics/${c.slug}/preview.jpg`} width={1440} height={900} loading="lazy" alt="" />
                  <span className="cc-title">{c.title}</span>
                  <span className="cc-meta">{[c.author, c.year].filter(Boolean).join(" · ")}{c.chapters ? ` · ${c.chapters} chapters` : ""}</span>
                </a>
                <Link href={`/studio/?try=${c.slug}`} className="cc-open">Open its bible in the studio</Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="band closing" aria-labelledby="l-private">
          <h2 id="l-private">Your book is yours.</h2>
          <p>
            Projects live in your browser, not on a server. Nothing leaves it until you ask Claude something or publish, and then only what that needs.
            Bring your own Anthropic key, or use the few requests an hour this site lends. Export the bible to Word or PDF, or download a backup, any time.
          </p>
          <div className="hero-cta">
            <Link href="/studio/" className="btn primary">Start a story</Link>
            <Link href={DEMO} className="btn">Open a finished bible</Link>
          </div>
        </section>
      </main>

      <footer className="land-foot">
        <span><Mark size={18} /> Storymap</span>
        <span>Code under MIT, story data under CC BY 4.0 · <a href={REPO} rel="noopener">GitHub</a> · Texts from <a href="https://www.gutenberg.org/" rel="noopener">Project Gutenberg</a></span>
      </footer>
    </div>
  );
}
