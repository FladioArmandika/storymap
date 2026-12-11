#!/usr/bin/env node
// Browser smoke test for the viewer: serves web/ the way a static host would and drives it in headless Chromium.
//
//   npm ci && npx playwright install chromium-headless-shell   # once
//   npm run test:e2e
//
// For every built book it turns through every chapter and checks the promise the viewer makes: nothing from a later
// chapter is on screen, and a disguise is folded into the true character from the chapter that reveals it. It also
// checks the keyboard, the book picker, that story text can't inject markup, the error screen, that the page asks no
// other site for anything, and that nothing logs an error.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const WEB = fileURLToPath(new URL("../../web/", import.meta.url));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

function serve() {
  const server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (path.endsWith("/")) path += "index.html";
    const file = normalize(join(WEB, path));
    if (!file.startsWith(WEB.endsWith(sep) ? WEB : WEB + sep)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const server = await serve();
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let failed = 0;

// A page that records every error and every request that leaves this site.
async function open(viewport = { width: 1280, height: 800 }) {
  const page = await browser.newPage({ viewport });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`page error: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") page.problems.push(`console error: ${m.text()}`); });
  page.on("request", (r) => {
    if (!r.url().startsWith(ORIGIN) && !r.url().startsWith("data:")) page.problems.push(`request to another site: ${r.url()}`);
  });
  return page;
}

async function ready(page, url) {
  await page.goto(url);
  await page.waitForSelector("#status", { state: "hidden" });
  await page.waitForSelector("#graph g.node");
}

async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    console.log(`ok    ${name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}\n      ${String(err.stack || err).split("\n").join("\n      ")}`);
  }
}

const books = JSON.parse(await readFile(join(WEB, "stories/index.json"), "utf8"));
assert.ok(books.length, "web/stories/index.json lists no books");

for (const { slug, chapters: count } of books) {
  const story = JSON.parse(await readFile(join(WEB, `stories/${slug}.json`), "utf8"));
  const reveals = story.reveals || [];

  await test(`${slug}: every chapter shows nothing from later ones`, async () => {
    const page = await open();
    await ready(page, `${ORIGIN}/#book=${slug}&ch=1`);
    assert.equal(await page.locator(".tick").count(), count);
    for (let n = 1; n <= count; n++) {
      if (n > 1) await page.keyboard.press("ArrowRight");
      await page.waitForFunction((n) => location.hash.endsWith(`&ch=${n}`), n);
      const ch = story.chapters[n - 1];
      // everyone met so far, under the names the reader knows them by now
      const known = new Map(reveals.filter((r) => r.chapter <= n).map((r) => [r.from, r.into]));
      const met = new Set(story.chapters.slice(0, n).flatMap((c) => (c.characters || []).map((x) => known.get(x.id) || x.id)));

      const seen = await page.evaluate(() => ({
        nodes: [...document.querySelectorAll("#graph g.node")].map((g) => g.__data__.id),
        tokens: [...document.querySelectorAll("#map g.token")].map((g) => g.__data__.id),
        events: document.querySelectorAll("#events li").length,
        future: document.querySelectorAll(".tick.future").length,
        reveal: document.getElementById("reveal").hidden ? "" : document.getElementById("reveal").textContent,
        valuetext: document.getElementById("track").getAttribute("aria-valuetext"),
      }));
      for (const id of [...seen.nodes, ...seen.tokens]) {
        assert.ok(!known.has(id), `ch${n}: ${id} is still shown apart from ${known.get(id)}, though the text has revealed them`);
        assert.ok(met.has(id), `ch${n}: ${id} is on screen but hasn't been met yet`);
      }
      assert.equal(seen.events, (ch.events || []).length, `ch${n}: event list`);
      assert.equal(seen.future, count - n, `ch${n}: future ticks`);
      for (const r of reveals) {
        assert.equal(seen.reveal.includes(r.text), r.chapter === n, `ch${n}: reveal "${r.text}" (chapter ${r.chapter})`);
      }
      assert.match(seen.valuetext, new RegExp(`^Chapter ${n} of ${count}`));
    }
    assert.deepEqual(page.problems, []);
    await page.close();
  });
}

await test("keyboard: track keys, focusable names, escape", async () => {
  const page = await open();
  const { slug, chapters: count } = books[0];
  await ready(page, `${ORIGIN}/#book=${slug}&ch=3`);
  await page.focus("#track");
  await page.keyboard.press("End");
  await page.waitForFunction((c) => location.hash.endsWith(`&ch=${c}`), count);
  await page.keyboard.press("Home");
  await page.waitForFunction(() => location.hash.endsWith("&ch=1"));
  await page.keyboard.press("PageUp");
  await page.waitForFunction(() => location.hash.endsWith("&ch=6"));
  // modified arrows belong to the browser, not the viewer
  await page.keyboard.press("Control+ArrowLeft");
  assert.ok((await page.evaluate(() => location.hash)).endsWith("&ch=6"));

  // a name in the graph takes focus and shows its card; escape closes it
  const node = page.locator("#graph g.node").first();
  await node.focus();
  await page.waitForSelector("#card", { state: "visible" });
  const label = await node.getAttribute("aria-label");
  assert.ok((await page.textContent("#card h4")) && label.startsWith(await page.textContent("#card h4")), `card for ${label}`);
  await page.keyboard.press("Escape");
  await page.waitForSelector("#card", { state: "hidden" });
  await page.keyboard.press("Enter");
  await page.waitForSelector("#card", { state: "visible" });
  await page.keyboard.press("Enter");
  await page.waitForSelector("#card", { state: "hidden" });

  // space plays and pauses; the button says which
  await page.focus("#track");
  await page.keyboard.press("Space");
  assert.equal(await page.getAttribute("#play", "aria-label"), "Play", "space on the track does nothing");
  await page.click("#play");
  assert.equal(await page.getAttribute("#play", "aria-label"), "Pause");
  await page.keyboard.press("Space"); // the button has focus: its own activation, once
  assert.equal(await page.getAttribute("#play", "aria-label"), "Play");
  assert.deepEqual(page.problems, []);
  await page.close();
});

await test("links: a chapter in the address turns to it; the picker switches books", async () => {
  const page = await open();
  const [a, b] = books;
  await ready(page, `${ORIGIN}/#book=${a.slug}&ch=2`);
  await page.evaluate(() => { location.hash = location.hash.replace(/ch=\d+/, "ch=5"); });
  await page.waitForFunction(() => document.querySelector(".tick.now") === document.querySelectorAll(".tick")[4]);
  // nonsense chapters land on a real one
  await page.evaluate(() => { location.hash = location.hash.replace(/ch=\d+/, "ch=2.5"); });
  await page.waitForFunction(() => document.querySelectorAll(".tick.now").length === 1 && /&ch=\d+$/.test(location.hash));
  if (b) {
    assert.equal(await page.isVisible("#bookPick"), true);
    await Promise.all([page.waitForEvent("load"), page.selectOption("#bookPick", b.slug)]);
    await page.waitForSelector("#status", { state: "hidden" });
    assert.equal(await page.textContent("#bookTitle"), b.title);
    assert.match(await page.evaluate(() => location.hash), new RegExp(`^#book=${b.slug}&ch=1$`));
  }
  assert.deepEqual(page.problems, []);
  await page.close();
});

await test("story text can't inject markup", async () => {
  const page = await open();
  const { slug } = books[0];
  const evil = '<img src="x" onerror="window.__pwned=1">';
  await page.route(`**/stories/${slug}.json`, async (route) => {
    const res = await route.fetch();
    const story = await res.json();
    for (const ch of story.chapters) for (const c of ch.characters || []) { c.name += evil; c.blurb = evil; }
    for (const r of story.reveals || []) r.text += evil;
    await route.fulfill({ response: res, json: story });
  });
  page.on("request", (r) => { if (r.url().endsWith("/x")) page.problems.push("injected image was requested"); });
  await ready(page, `${ORIGIN}/#book=${slug}&ch=1`);
  await page.locator("#graph g.node").first().focus();
  await page.waitForSelector("#card", { state: "visible" });
  assert.equal(await page.locator("#card img, #reveal img").count(), 0);
  assert.ok((await page.textContent("#card h4")).includes("<img"), "the name is shown as text");
  for (const r of (JSON.parse(await readFile(join(WEB, `stories/${slug}.json`), "utf8")).reveals || []).slice(0, 1)) {
    await page.evaluate((n) => { location.hash = location.hash.replace(/ch=\d+/, `ch=${n}`); }, r.chapter);
    await page.waitForSelector("#reveal", { state: "visible" });
    assert.equal(await page.locator("#reveal img").count(), 0);
  }
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  assert.deepEqual(page.problems, []);
  await page.close();
});

await test("a missing story shows an error, not a blank page", async () => {
  const page = await open();
  const { slug } = books[0];
  await page.route(`**/stories/${slug}.json`, (route) => route.fulfill({ status: 404, body: "not found" }));
  await page.goto(`${ORIGIN}/#book=${slug}`);
  await page.waitForSelector("#status.error", { state: "visible" });
  assert.match(await page.textContent("#status"), /could not load this story/);
  await page.close();
});

await test("phone: no sideways scrolling and the scrubber fits", async () => {
  const page = await open({ width: 390, height: 844 });
  for (const { slug, chapters: count } of books) {
    for (const n of [1, count]) {
      await ready(page, `${ORIGIN}/?${slug}-${n}#book=${slug}&ch=${n}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, `${slug} ch${n}: sideways scroll`);
      const track = await page.locator("#track").boundingBox();
      assert.ok(track.x >= 0 && track.x + track.width <= 390, `${slug}: track inside the screen`);
    }
  }
  assert.deepEqual(page.problems, []);
  await page.close();
});

await browser.close();
server.close();
if (failed) {
  console.log(`\n${failed} failed`);
  process.exit(1);
}
console.log("\nall passed");
