#!/usr/bin/env node
// Photographs the viewer for the front page (and the README): web/preview/*.jpg.
// The pictures show The Call of the Wild at chapter I, so they give away nothing past the first chapter.
//   node scripts/preview.mjs      (needs `npm ci` and `npx playwright install chromium-headless-shell`)
// It rebuilds the site afterwards so the front page picks the pictures up.
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile } from "node:fs/promises";
import { join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const WEB = fileURLToPath(new URL("../web/", import.meta.url));
const PAGE = "call-of-the-wild/1/";
const SHOTS = [
  { file: "viewer-1440.jpg", width: 1440, height: 900, scale: 1 },
  { file: "viewer-2880.jpg", width: 1440, height: 900, scale: 2 },
  { file: "viewer-phone.jpg", width: 390, height: 600, scale: 2 },
];

const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path.endsWith("/")) path += "index.html";
  try {
    const type = { html: "text/html", css: "text/css", js: "text/javascript", json: "application/json", svg: "image/svg+xml" }[path.split(".").pop()];
    res.writeHead(200, type ? { "Content-Type": type } : {}).end(await readFile(normalize(join(WEB, path))));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
await mkdir(join(WEB, "preview"), { recursive: true });
const browser = await chromium.launch();
for (const s of SHOTS) {
  const page = await browser.newPage({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale });
  await page.goto(`http://127.0.0.1:${server.address().port}/${PAGE}`);
  await page.waitForSelector("body.ready");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500); // let the graph settle and the map finish drawing
  await page.screenshot({ path: join(WEB, "preview", s.file), type: "jpeg", quality: 82 });
  console.log(`wrote web/preview/${s.file}`);
  await page.close();
}
await browser.close();
server.close();
execFileSync("python3", [fileURLToPath(new URL("build.py", import.meta.url))], { stdio: "inherit" });
