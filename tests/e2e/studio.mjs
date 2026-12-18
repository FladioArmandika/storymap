#!/usr/bin/env node
// Browser smoke test for the studio: runs the built app (npm run build first) and drives it in headless Chromium.
//
//   npm run build && npm run test:studio
//
// It opens a classic as a demo project, visits every section of its bible, checks the live reader preview draws
// the project, then publishes the first chapters, reads them as a reader would (and nothing past them), updates
// and unpublishes. Nothing may log an error. Claude isn't called: that needs a key.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { chromium } from "playwright";

// STUDIO_URL=https://… runs the same checks against a deployed studio (publishing to its real storage) instead
// of a local `next start`.
let server = null;
let BASE = process.env.STUDIO_URL?.replace(/\/$/, "");
if (!BASE) {
  const port = await new Promise((resolve) => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  server = spawn("npx", ["next", "start", "-p", String(port)], { env: { ...process.env, KENNING_LOCAL_PUBLISH: "1", BLOB_READ_WRITE_TOKEN: "" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    server.stdout.on("data", (d) => { if (/Ready|started server/i.test(String(d))) resolve(); });
    server.on("exit", (code) => reject(new Error(`next start exited (${code})`)));
  });
  BASE = `http://localhost:${port}`;
}
const browser = await chromium.launch();
const errors = [];
let failed = false;

async function check(name, fn) {
  const t = Date.now();
  try { await fn(); console.log(`ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`); }
  catch (e) { failed = true; console.log(`FAIL  ${name}\n      ${e.message.split("\n").join("\n      ")}`); }
}
const watch = (page, who) => {
  page.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`${who}: ${m.text()}`); });
};

try {
  // one browser profile throughout: the project lives in its IndexedDB
  const profile = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await profile.newPage();
  watch(page, "studio");
  let project = "";

  await check("the front page leads to the studio", async () => {
    await page.goto(`${BASE}/`);
    assert.match(await page.locator("h1").innerText(), /chapter by chapter/);
    await page.getByRole("link", { name: "Open a finished bible" }).first().click();
    await page.waitForURL(/\/studio\/[a-z0-9]+\/$/, { timeout: 30000 });
    project = page.url();
    assert.match(await page.locator(".sidebar").innerText(), /The Hound of the Baskervilles/);
  });

  await check("every section of the bible opens", async () => {
    for (const [path, heading] of [["", /Hound/], ["manuscript/", /Manuscript/], ["characters/", /Characters/], ["places/", /Places/],
      ["relationships/", /Relationships/], ["timeline/", /Timeline/], ["threads/", /Plot threads/], ["lore/", /Lore/], ["continuity/", /Continuity/],
      ["appearances/", /Appearances/], ["outline/", /Outline/], ["ask/", /Ask the bible/], ["publish/", /Publish/], ["export/", /Export/], ["settings/", /Settings/]]) {
      await page.goto(project + path);
      await page.locator(".studio-main").waitFor();
      const text = path ? await page.locator("h1").first().innerText() : await page.locator(".ov-title").inputValue();
      assert.match(text, heading, `${path || "overview"} shows its heading`);
    }
  });

  await check("the bible exports as Word and Markdown, and the manuscript goes out to Word and back in", async () => {
    await page.goto(project + "export/");
    const paper = page.locator(".paper");
    await paper.locator(".doc-h1").first().waitFor();
    assert.match(await paper.innerText(), /Sherlock Holmes/);
    const sections = () => paper.locator(".doc-h1").allInnerTexts();
    assert.ok((await sections()).includes("Timeline"));
    await page.getByRole("checkbox", { name: /Timeline/ }).uncheck();
    assert.ok(!(await sections()).includes("Timeline"), "an unticked section leaves the document");

    const fetch = async (button) => {
      const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
      const file = await download.path();
      return { name: download.suggestedFilename(), file, bytes: readFileSync(file) };
    };
    const bible = await fetch(page.getByRole("button", { name: "Download for Word" }));
    assert.match(bible.name, /Story bible\.docx$/);
    assert.equal(bible.bytes.subarray(0, 2).toString(), "PK", "a zip, as .docx files are");
    const md = await fetch(page.getByRole("button", { name: "Markdown" }));
    assert.match(md.bytes.toString(), /^# The Hound of the Baskervilles/);

    const chapters = Number((await page.locator(".exp-block").nth(1).innerText()).match(/All (\d+) chapters/)[1]);
    const ms = await fetch(page.locator(".exp-block").nth(1).getByRole("button", { name: "Word" }));
    // into a new story, through the manuscript's import
    await page.goto(`${BASE}/studio/`);
    await page.getByRole("button", { name: "New story" }).click();
    await page.waitForURL(/\/studio\/[a-z0-9]+\/$/);
    const fresh = page.url();
    await page.goto(fresh + "manuscript/");
    await page.getByRole("button", { name: "Import" }).click();
    await page.locator(".ms-drop input[type=file]").setInputFiles({ name: ms.name, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: ms.bytes });
    await page.getByText(`${chapters} chapters found`).waitFor();
    assert.match(await page.locator(".ms-preview-list li").first().innerText(), /Mr\. Sherlock Holmes/);
    await page.getByRole("button", { name: `Import ${chapters} chapters` }).click();
    await page.waitForURL(/manuscript\/\?ch=/);
    assert.match(await page.locator(".sidebar").innerText(), new RegExp(`Manuscript\\s*${chapters}`));
  });

  await check("Claude reads a new book into the bible, and the read can be undone", async () => {
    // Claude is stood in for: each chapter's reading is made up here, and what the studio sends is kept to check
    const book = await profile.newPage();
    watch(book, "book");
    const sent = [];
    await book.route("**/api/ai/", async (route) => {
      const req = route.request().postDataJSON();
      sent.push(req);
      const n = req.chapter.number;
      const mara = { id: "mara", name: "Mara", aliases: [], description: "A cartographer", role: "protagonist", isNew: n === 1 };
      await route.fulfill({ json: { result: {
        title: null, summary: `What happens in chapter ${n}.`, pov: ["mara"], dateStart: null, dateEnd: null,
        characters: [mara, ...(n > 1 ? [{ id: `guest-${n}`, name: `Guest ${n}`, aliases: [], description: "", role: "minor", isNew: true }] : [])],
        places: [{ id: "harbour", name: "The harbour", kind: "town", description: "", lat: null, lon: null, isNew: n === 1 }],
        presence: [{ character: "mara", place: "harbour", date: null }], relationships: [], states: [], reveals: [],
        events: [{ text: `Something happens in chapter ${n}`, characters: ["mara"], place: "harbour", date: null, weight: 2, quote: "" }],
        facts: n === 1 ? [{ character: "mara", label: "Eyes", value: "grey", change: false, quote: "" }]
          : n === 3 ? [{ character: "mara", label: "Eye colour", value: "green", change: false, quote: "" }] : [],
        threads: n === 1 ? [{ id: "the-map", title: "Who drew the map", kind: "mystery", move: "opens", text: "A map with no maker", characters: ["mara"], quote: "" }]
          : n === 3 ? [{ id: "the-map", title: "Who drew the map", kind: "mystery", move: "resolves", text: "Her mother drew it", characters: ["mara"], quote: "" }] : [],
      } } });
    });
    await book.goto(`${BASE}/studio/`);
    await book.getByRole("button", { name: "New story" }).click();
    await book.waitForURL(/\/studio\/[a-z0-9]+\/$/);
    const mine = book.url();
    await book.goto(mine + "manuscript/");
    await book.getByRole("button", { name: "Import" }).click();
    await book.getByLabel("Manuscript text").fill(["Chapter 1", "Mara finds a map with no maker's mark.", "Chapter 2", "A guest arrives at the harbour.", "Chapter 3", "Her mother's hand is on every line."].join("\n\n"));
    await book.getByRole("button", { name: "Import 3 chapters" }).click();
    await book.waitForURL(/manuscript\/\?ch=/);
    await book.goto(mine);
    await book.getByRole("button", { name: "Read 3 chapters" }).click();
    await book.getByRole("heading", { name: "Claude has read the book" }).waitFor({ timeout: 30000 });
    assert.equal(sent.length, 3, "one request a chapter");
    // each chapter is read knowing what the ones before it added
    assert.ok(sent[1].roster.characters.some((c) => c.id === "mara"), "chapter 2 is read knowing Mara");
    assert.deepEqual(sent[1].roster.threads.map((t) => t.id), ["the-map"], "chapter 2 is read knowing the open thread");
    assert.match(await book.locator(".rb").innerText(), /Added 3 characters, 1 place, 3 events, 1 plot thread and 2 character details/);
    assert.deepEqual(sent[2].roster.characters.find((c) => c.id === "mara").details, ["Eyes: grey (chapter 1)"], "chapter 3 is read knowing Mara's eyes");
    // moving between sections keeps the run's card: it lives in the project's layout
    await book.locator(".sidebar").getByRole("link", { name: /Plot threads/ }).click();
    await book.locator(".th-row").first().waitFor();
    assert.match(await book.locator(".th-row").first().getAttribute("aria-label"), /Who drew the map.*paid off in chapter 3/);
    await book.locator(".sidebar").getByRole("link", { name: /Overview/ }).click();
    book.once("dialog", (d) => d.accept());
    await book.getByRole("button", { name: "Undo the whole read" }).click();
    await book.getByRole("heading", { name: "The read was undone" }).waitFor();
    await book.locator(".sidebar").getByRole("link", { name: /Plot threads/ }).click();
    await book.getByRole("heading", { name: "Every promise your book makes" }).waitFor();
    assert.match(await book.locator(".sidebar").innerText(), /Characters\s*0/);
    await book.close();
  });

  await check("the story map draws this project, not a classic", async () => {
    await page.goto(project + "map/");
    const frame = page.frameLocator("iframe");
    await page.locator(".map-frame.ready").waitFor({ timeout: 15000 });
    await assert.doesNotReject(frame.locator("#bookTitle", { hasText: "Hound" }).waitFor({ timeout: 15000 }));
  });

  await check("a character detail that changes is caught, until the story says it changes", async () => {
    await page.goto(project + "characters/?c=stapleton");
    const details = page.locator("section", { has: page.locator("#details-stapleton") });
    await details.getByText("flaxen").first().waitFor();
    assert.equal(await details.locator(".fact").count(), 4, "Stapleton starts with the book's four details");
    await details.getByRole("button", { name: "Add a detail" }).click();
    await details.locator(".fact").nth(4).waitFor();
    const row = details.locator(".fact").last();
    await row.getByLabel("Chapter that states it").selectOption({ label: "ch 12" });
    await row.getByLabel("Detail", { exact: true }).fill("Hair");
    await row.locator(".fact-value").fill("jet black");
    await row.locator(".fact-value").blur();
    await details.locator(".fact-warn", { hasText: "Chapter 7 has “flaxen”" }).waitFor();
    await page.goto(project + "continuity/");
    await page.getByText("Jack Stapleton’s hair is “flaxen” in chapter 7, and “jet black” in chapter 12").waitFor();
    await page.goto(project + "characters/?c=stapleton");
    await page.getByRole("button", { name: "The story changes it here" }).click();
    await page.locator(".fact-changed").waitFor();
    await page.goto(project + "continuity/");
    await page.locator(".studio-main h1").waitFor();
    assert.equal(await page.getByText("“jet black” in chapter 12").count(), 0, "a marked change isn't a slip");
    // and the chart shows who is where
    await page.goto(project + "appearances/");
    const watson = page.locator(".ap-grid tbody tr", { hasText: "Dr. Watson" });
    await watson.locator(".ap-m3").first().waitFor();
    assert.equal(await watson.locator(".ap-m3").count(), 15, "Watson tells all fifteen chapters");
  });

  await check("dropdowns and checkboxes save what was picked", async () => {
    // they once saved the old value: the save ran after React had put the control back
    await page.goto(project + "characters/?c=frankland");
    const role = page.locator("article.detail select").first();
    await role.selectOption("supporting");
    await page.waitForTimeout(600);
    await page.reload();
    assert.equal(await page.locator("article.detail select").first().inputValue(), "supporting", "a character's role");
    await page.goto(project + "threads/");
    const kind = page.locator(".page select").first();
    const was = await kind.inputValue();
    await kind.selectOption(was === "arc" ? "subplot" : "arc");
    await page.waitForTimeout(600);
    await page.reload();
    assert.equal(await page.locator(".page select").first().inputValue(), was === "arc" ? "subplot" : "arc", "a thread's kind");
  });

  await check("continuity is quiet on a finished book", async () => {
    await page.goto(project + "continuity/");
    const n = Number(await page.locator(".tabs [role=tab]").first().locator(".cont-n").innerText());
    assert.ok(n <= 3, `${n} open issues`);
  });

  await check("publish, read without spoilers, update, unpublish", async () => {
    await page.goto(project + "publish/");
    await page.locator("select").first().selectOption("3");
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    const url = await page.locator(".pub-url").getAttribute("href", { timeout: 15000 });
    const reader = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(reader, "reader");
    await reader.goto(url);
    await reader.locator("#track").waitFor();
    await reader.waitForFunction(() => document.body.classList.contains("ready"));
    assert.equal(await reader.locator("#track").getAttribute("aria-valuemax"), "3", "readers get 3 chapters");
    const story = await (await fetch(url.replace("/read/", "/api/stories/"))).json();
    assert.equal(story.chapters.length, 3);
    // everyone the book introduces after chapter 3 is missing from what readers were sent
    const classic = await (await fetch(`${BASE}/classics/stories/hound-of-the-baskervilles.json`)).json();
    const early = new Set(classic.chapters.slice(0, 3).flatMap((c) => c.characters.map((x) => x.id)));
    const later = classic.chapters.slice(3).flatMap((c) => c.characters).filter((x) => !early.has(x.id));
    assert.ok(later.length > 5, "the book has characters still to come");
    const sent = JSON.stringify(story);
    for (const c of later) assert.ok(!sent.includes(`"${c.id}"`) && !sent.includes(c.name), `${c.name} is in the published story`);
    await reader.close();

    await page.locator("select").first().selectOption("4");
    await page.getByRole("button", { name: /Update the published story/ }).click();
    await page.locator(".pub-live:not(.behind)").waitFor();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Unpublish" }).click();
    await page.locator(".pub-live").waitFor({ state: "detached" });
    assert.equal((await fetch(url)).status, 404);
  });

  await check("a chapter planned in the outline, and a draft checked against its plan", async () => {
    const plan = await profile.newPage();
    watch(plan, "plan");
    const sent = [];
    await plan.route("**/api/ai/", async (route) => {
      const req = route.request().postDataJSON();
      sent.push(req);
      await route.fulfill({ json: { result: {
        beats: [
          { beat: req.plan[0], status: "done", note: "She finds it in the first scene.", quote: "Mara finds a map" },
          { beat: req.plan[1], status: "missing", note: "The map is never burned.", quote: "" },
        ],
        extra: ["A guest arrives at the harbour."],
      } } });
    });
    await plan.goto(`${BASE}/studio/`);
    await plan.getByRole("button", { name: "New story" }).click();
    await plan.waitForURL(/\/studio\/[a-z0-9]+\/$/);
    const mine = plan.url();
    await plan.goto(mine + "manuscript/");
    await plan.getByRole("button", { name: "Import" }).click();
    await plan.getByLabel("Manuscript text").fill(["Chapter 1", "Mara finds a map with no maker's mark.", "Chapter 2", "A guest arrives at the harbour."].join("\n\n"));
    await plan.getByRole("button", { name: "Import 2 chapters" }).click();
    await plan.waitForURL(/manuscript\/\?ch=/);

    await plan.goto(mine + "outline/");
    await plan.getByRole("button", { name: "Plan a chapter", exact: true }).click();
    const third = plan.locator(".ol-card").nth(2);
    await third.waitFor();
    await third.getByLabel("Title of chapter 3").fill("The fire");
    await third.getByLabel("Plan for chapter 3").fill("Mara burns the map\nThe guest sees her do it");
    await third.getByLabel("Plan for chapter 3").blur();
    await third.locator(".ol-stage", { hasText: "Planned" }).waitFor();
    // moved ahead of chapter 2, it becomes chapter 2
    await third.getByRole("button", { name: "Move chapter 3 earlier" }).click();
    await plan.locator(".ol-card").nth(1).getByLabel("Title of chapter 2").and(plan.locator("[value='The fire']")).waitFor();
    assert.match(await plan.locator(".ol-card").nth(2).innerText(), /Drafted/i);

    const first = plan.locator(".ol-card").first();
    await first.getByLabel("Plan for chapter 1").fill("- Mara finds the map\n- She burns it");
    await first.getByLabel("Plan for chapter 1").blur();
    await first.getByRole("button", { name: "Check the draft against the plan" }).click();
    await first.locator(".plan-tally", { hasText: "leaves out 1" }).waitFor();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].task, "plan");
    assert.deepEqual(sent[0].plan, ["Mara finds the map", "She burns it"], "list markers come off the beats");
    assert.match(await first.locator(".plan-beats").innerText(), /She burns it/);

    // the chapter's own page shows the whole reading, and notices when the draft changes
    await first.getByRole("link", { name: "Open" }).click();
    await plan.waitForURL(/manuscript\/\?ch=/);
    await plan.locator(".plan-note", { hasText: "never burned" }).waitFor();
    assert.match(await plan.locator(".plan-extra").innerText(), /A guest arrives/);
    await plan.getByLabel(/^Text of chapter/).fill("Mara finds a map with no maker's mark, and burns it.");
    await plan.locator(".plan-stale").waitFor();
    await plan.close();
  });

  await check("a series: a second book shares the bible, numbered and exported on its own", async () => {
    const tab = await profile.newPage();
    watch(tab, "series");
    await tab.goto(`${BASE}/studio/`);
    await tab.getByRole("button", { name: "New story" }).click();
    await tab.waitForURL(/\/studio\/[a-z0-9]+\/$/);
    const mine = tab.url();
    await tab.goto(mine + "manuscript/");
    await tab.getByRole("button", { name: "Import" }).click();
    await tab.getByLabel("Manuscript text").fill(["Chapter 1", "Mara finds a map.", "Chapter 2", "Oren lies to her."].join("\n\n"));
    await tab.getByRole("button", { name: "Import 2 chapters" }).click();
    await tab.waitForURL(/manuscript\/\?ch=/);

    await tab.goto(mine);
    await tab.getByRole("button", { name: "Start book 2" }).click();
    const title = tab.getByLabel("Title of book 2");
    await title.fill("The Return");
    await title.blur();
    await tab.locator(".bk-row").nth(1).getByText("1 chapter").waitFor();

    // a second manuscript into book 2, after its empty first chapter
    await tab.goto(mine + "manuscript/");
    await tab.getByRole("button", { name: "Import" }).click();
    await tab.getByLabel("Manuscript text").fill(["Chapter 1", "Mara comes home.", "Chapter 2", "The map burns."].join("\n\n"));
    await tab.getByLabel("Where the chapters go").selectOption({ label: "At the end of book 2, The Return" });
    await tab.getByRole("button", { name: "Import 2 chapters" }).click();
    await tab.waitForURL(/manuscript\/\?ch=/);
    const list = tab.locator(".ms-chapters");
    await list.locator(".ms-book-head", { hasText: "The Return" }).waitFor();
    assert.deepEqual(await list.locator(".ms-ch-n").allInnerTexts(), ["1.1", "1.2", "2.1", "2.2", "2.3"]);
    // book 2's empty first chapter moved up becomes the last of book 1
    await list.locator(".ms-ch").nth(2).click();
    await list.locator(".ms-ch").nth(2).and(tab.locator("[aria-current='true']")).waitFor();
    await tab.getByRole("button", { name: "Move chapter up" }).click();
    await tab.waitForFunction(() => [...document.querySelectorAll(".ms-ch-n")].map((x) => x.textContent).join() === "1.1,1.2,1.3,2.1,2.2");
    assert.match(await tab.locator(".ms-kicker").innerText(), /Chapter 1\.3 · Untitled story · 3 of 5/i);

    await tab.goto(mine + "outline/");
    await tab.locator(".ol-book").nth(1).waitFor();
    assert.equal(await tab.locator(".ol-book").count(), 2);
    assert.match(await tab.locator(".ol-book").nth(1).innerText(), /Book 2\s+The Return\s+2 chapters/i);

    await tab.goto(mine + "export/");
    await tab.getByLabel("Which book").selectOption({ label: "Book 2: The Return" });
    await tab.getByText("All 2 chapters of The Return").waitFor();
    const [download] = await Promise.all([tab.waitForEvent("download"), tab.getByRole("button", { name: "Plain text" }).click()]);
    const text = readFileSync(await download.path(), "utf8");
    assert.match(text, /^The Return\n\n\nChapter 1\n\nMara comes home\./);
    assert.equal(download.suggestedFilename(), "The Return.txt");
    await tab.close();
  });

  await check("a phone gets the studio without sideways scrolling", async () => {
    const phone = await profile.newPage();
    await phone.setViewportSize({ width: 390, height: 844 });
    watch(phone, "phone");
    for (const path of ["", "characters/", "appearances/", "outline/", "timeline/", "threads/", "publish/", "export/"]) {
      await phone.goto(project + path);
      await phone.locator(".studio-main").waitFor();
      const over = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(over <= 1, `${path || "overview"} is ${over}px too wide`);
    }
    await phone.close();
  });

  await check("nothing logged an error", async () => { assert.deepEqual(errors, []); });
} finally {
  await browser.close();
  server?.kill();
}
console.log(failed ? "\nsome checks failed" : "\nall passed");
process.exit(failed ? 1 : 0);
