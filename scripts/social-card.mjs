#!/usr/bin/env node
// Draws the 1200x630 pictures link previews show (og:image), with the site's own fonts: web/social.png for
// the site, and web/<book>/social.png for each built book, which its book and chapter pages then use.
// The book cards carry only the title, author and year, never anything from inside the story.
//   node scripts/social-card.mjs      (needs `npm ci` and `npx playwright install chromium-headless-shell`)
// It rebuilds the site afterwards so the pages point at the new cards.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const WEB = fileURLToPath(new URL("../web/", import.meta.url));

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const card = (title, line) => `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/vendor/fonts.css"><style>
  html, body { margin: 0; width: 1200px; height: 630px; background: #0b0908; color: #e9e1d3; overflow: hidden; }
  body { position: relative; font-family: "Spectral", Georgia, serif; }
  svg { position: absolute; inset: 0; }
  .brand { position: absolute; left: 88px; top: 76px; font: 500 22px "JetBrains Mono", monospace; letter-spacing: .2em; text-transform: uppercase; color: #a89c8a; }
  h1 { position: absolute; left: 84px; top: 150px; width: 700px; margin: 0; font: 500 104px/0.98 "Cormorant Garamond", Georgia, serif; letter-spacing: -.01em; text-wrap: balance; }
  p { position: absolute; left: 88px; bottom: 78px; margin: 0; font-size: 28px; color: #a89c8a; width: 640px; line-height: 1.35; }
</style></head><body>
<svg viewBox="0 0 1200 630" aria-hidden="true">
  <g stroke="#2a2320" stroke-width="1" fill="none">
    ${Array.from({ length: 9 }, (_, i) => `<path d="M${640 + i * 70} 0 Q ${700 + i * 70} 315 ${640 + i * 70} 630"/>`).join("")}
    ${Array.from({ length: 7 }, (_, i) => `<path d="M640 ${40 + i * 92} Q 920 ${20 + i * 92} 1200 ${40 + i * 92}"/>`).join("")}
  </g>
  <path d="M760 470 Q 860 250 1010 300 T 1110 140" fill="none" stroke="#c8323c" stroke-width="4" stroke-linecap="round"/>
  <path d="M800 540 Q 930 420 1060 470" fill="none" stroke="#d4a55a" stroke-width="3" stroke-linecap="round" opacity=".7"/>
  <circle cx="760" cy="470" r="9" fill="#e9e1d3"/><circle cx="1010" cy="300" r="7" fill="#8fa8d8"/>
  <circle cx="1110" cy="140" r="14" fill="#c8323c"/><circle cx="1060" cy="470" r="9" fill="#d4a55a"/>
</svg>
<div class="brand">Storymap</div>
<h1>${esc(title)}</h1>
<p>${esc(line)}</p>
</body></html>`;

const books = JSON.parse(await readFile(join(WEB, "stories/index.json"), "utf8"));
const cards = [
  { path: "social.png", html: card("The story so far, on a map.", "Maps, recaps and characters for classic novels, stopping where you stopped reading.") },
  ...books.map((b) => ({
    path: `${b.slug}/social.png`,
    html: card(b.title, `${[b.author, b.year].filter(Boolean).join(", ")}. A map and recap of every chapter, with no spoilers.`),
  })),
];

const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  const n = /^\/card\/(\d+)$/.exec(path);
  if (n && cards[n[1]]) return res.writeHead(200, { "Content-Type": "text/html" }).end(cards[n[1]].html);
  try {
    res.writeHead(200).end(await readFile(normalize(join(WEB, path))));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [i, c] of cards.entries()) {
  await page.goto(`http://127.0.0.1:${server.address().port}/card/${i}`);
  await page.evaluate(async () => {
    await document.fonts.ready;
    // a long title steps down in size until it ends above the line under it
    const h1 = document.querySelector("h1"), p = document.querySelector("p");
    for (let size = 104; size > 56 && h1.getBoundingClientRect().bottom > p.getBoundingClientRect().top - 36; size -= 4) h1.style.fontSize = `${size - 4}px`;
  });
  await page.screenshot({ path: join(WEB, c.path) });
  console.log(`wrote web/${c.path}`);
}
await browser.close();
server.close();
execFileSync("python3", [fileURLToPath(new URL("build.py", import.meta.url))], { stdio: "inherit" });
