#!/usr/bin/env node
// Photographs the studio for the front page: public/landing/studio-*.jpg, The Hound of the Baskervilles demo
// open at chapter 7 of the manuscript, with the chapter's bible beside the text.
//   npm run dev, then: node scripts/studio-shots.mjs [http://localhost:3000]
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const OUT = fileURLToPath(new URL("../public/landing/", import.meta.url));
await mkdir(OUT, { recursive: true });

const browser = await chromium.launch();
for (const scale of [1, 2]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale });
  await page.goto(`${BASE}/studio/?try=hound-of-the-baskervilles`);
  await page.waitForURL(/\/studio\/[a-z0-9]+\/$/, { timeout: 30000 });
  const project = page.url();
  await page.goto(`${project}manuscript/?ch=ch-7`);
  await page.waitForTimeout(2500);
  // the dev server's own badge isn't part of the studio
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.screenshot({ path: `${OUT}studio-${1440 * scale}.jpg`, type: "jpeg", quality: 84 });
  console.log(`public/landing/studio-${1440 * scale}.jpg`);
  await page.close();
}
await browser.close();
