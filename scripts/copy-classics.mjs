#!/usr/bin/env node
// Copies the classics' static site (web/, built by scripts/build.py) into public/classics/, where the
// Next.js app serves it, and each classic's chapter texts into public/classics/texts/<book>/NN.txt, which the
// studio loads when it opens a classic as a demo project. public/classics/ is a build product, not checked in.
import { cpSync, existsSync, readFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const to = root("public/classics/");
rmSync(to, { recursive: true, force: true });
cpSync(root("web/"), to, { recursive: true });
const books = JSON.parse(readFileSync(root("web/stories/index.json"), "utf8"));
for (const { slug } of books) {
  if (existsSync(root(`books/${slug}/chapters`))) cpSync(root(`books/${slug}/chapters`), `${to}texts/${slug}`, { recursive: true });
}
console.log(`copied web/ and ${books.length} books' chapter texts to public/classics/`);
