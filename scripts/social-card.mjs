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
  .brand { position: absolute; left: 88px; top: 70px; height: 44px; color: #e9e1d3; }
  .brand svg { position: static; display: block; height: 100%; width: auto; }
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
<div class="brand"><svg class="wordmark" viewBox="2 -725 3200 1006" role="img" aria-label="Kenning"><path fill="currentColor" d="M24 0Q22 0 22 -6Q22 -12 24 -12Q61 -12 72.5 -25.5Q84 -39 84 -81V-595Q84 -630 77.5 -646Q71 -662 54 -662Q39 -662 10 -649Q7 -647 4 -653Q1 -659 4 -660L136 -724Q139 -725 141 -725Q144 -725 148 -722Q152 -719 152 -715V-81Q152 -39 164 -25.5Q176 -12 213 -12Q216 -12 216 -6Q216 0 213 0Q194 0 170 -1Q146 -2 119 -2Q92 -2 67.5 -1Q43 0 24 0ZM276 0Q273 0 273 -6Q273 -12 276 -12Q309 -12 318 -22.5Q327 -33 313 -53L188 -220L241 -260L374 -81Q402 -43 430.5 -27.5Q459 -12 488 -12Q490 -12 490 -6Q490 0 488 0Q469 0 445 -1Q421 -2 393 -2Q355 -2 327 -1Q299 0 276 0ZM129 -162 124 -174 274 -302Q309 -331 303 -352.5Q297 -374 252 -374Q250 -374 250 -380Q250 -386 252 -386Q277 -386 302 -385Q327 -384 370 -384Q409 -384 432 -385Q455 -386 476 -386Q478 -386 478 -380Q478 -374 476 -374Q452 -374 422 -366.5Q392 -359 359.5 -342Q327 -325 295 -298ZM721 12Q659 12 617 -15.5Q575 -43 553.5 -87Q532 -131 532 -181Q532 -241 560.5 -289.5Q589 -338 638 -366.5Q687 -395 747 -395Q805 -395 836.5 -366Q868 -337 868 -281Q868 -268 865.5 -260.5Q863 -253 856 -253H787Q791 -313 771.5 -344Q752 -375 713 -375Q664 -375 636.5 -333Q609 -291 609 -220Q609 -163 627 -119.5Q645 -76 680 -52Q715 -28 765 -28Q798 -28 819.5 -37Q841 -46 864 -59Q866 -61 869.5 -56.5Q873 -52 871 -49Q835 -16 798 -2Q761 12 721 12ZM586 -252 585 -267 809 -271V-253ZM1226 0Q1223 0 1223 -6Q1223 -12 1226 -12Q1262 -12 1273.5 -25.5Q1285 -39 1285 -81V-238Q1285 -295 1264 -322.5Q1243 -350 1197 -350Q1162 -350 1126.5 -329.5Q1091 -309 1066 -273L1062 -285Q1103 -341 1146.5 -370Q1190 -399 1238 -399Q1293 -399 1323.5 -367Q1354 -335 1354 -276V-81Q1354 -39 1365.5 -25.5Q1377 -12 1414 -12Q1417 -12 1417 -6Q1417 0 1414 0Q1395 0 1371 -1Q1347 -2 1320 -2Q1293 -2 1268.5 -1Q1244 0 1226 0ZM957 0Q954 0 954 -6Q954 -12 957 -12Q993 -12 1004.5 -25.5Q1016 -39 1016 -81V-276Q1016 -308 1008.5 -323Q1001 -338 983 -338Q973 -338 960 -334.5Q947 -331 930 -324Q926 -322 924 -327.5Q922 -333 925 -335L1048 -394Q1052 -395 1054 -395Q1063 -395 1074 -373Q1085 -351 1085 -310V-81Q1085 -39 1096.5 -25.5Q1108 -12 1145 -12Q1148 -12 1148 -6Q1148 0 1145 0Q1126 0 1102 -1Q1078 -2 1051 -2Q1024 -2 999.5 -1Q975 0 957 0ZM1752 0Q1749 0 1749 -6Q1749 -12 1752 -12Q1788 -12 1799.5 -25.5Q1811 -39 1811 -81V-238Q1811 -295 1790 -322.5Q1769 -350 1723 -350Q1688 -350 1652.5 -329.5Q1617 -309 1592 -273L1588 -285Q1629 -341 1672.5 -370Q1716 -399 1764 -399Q1819 -399 1849.5 -367Q1880 -335 1880 -276V-81Q1880 -39 1891.5 -25.5Q1903 -12 1940 -12Q1943 -12 1943 -6Q1943 0 1940 0Q1921 0 1897 -1Q1873 -2 1846 -2Q1819 -2 1794.5 -1Q1770 0 1752 0ZM1483 0Q1480 0 1480 -6Q1480 -12 1483 -12Q1519 -12 1530.5 -25.5Q1542 -39 1542 -81V-276Q1542 -308 1534.5 -323Q1527 -338 1509 -338Q1499 -338 1486 -334.5Q1473 -331 1456 -324Q1452 -322 1450 -327.5Q1448 -333 1451 -335L1574 -394Q1578 -395 1580 -395Q1589 -395 1600 -373Q1611 -351 1611 -310V-81Q1611 -39 1622.5 -25.5Q1634 -12 1671 -12Q1674 -12 1674 -6Q1674 0 1671 0Q1652 0 1628 -1Q1604 -2 1577 -2Q1550 -2 1525.5 -1Q1501 0 1483 0ZM2015 0Q2012 0 2012 -6Q2012 -12 2015 -12Q2051 -12 2063 -25.5Q2075 -39 2075 -81V-265Q2075 -300 2068 -316Q2061 -332 2043 -332Q2035 -332 2024.5 -329Q2014 -326 2000 -319Q1996 -318 1993.5 -323.5Q1991 -329 1995 -331L2131 -394Q2134 -395 2135 -395Q2138 -395 2141.5 -392Q2145 -389 2145 -385Q2145 -376 2144 -346Q2143 -316 2143 -267V-81Q2143 -39 2154.5 -25.5Q2166 -12 2203 -12Q2206 -12 2206 -6Q2206 0 2203 0Q2185 0 2160.5 -1Q2136 -2 2109 -2Q2082 -2 2058 -1Q2034 0 2015 0ZM2554 0Q2551 0 2551 -6Q2551 -12 2554 -12Q2590 -12 2601.5 -25.5Q2613 -39 2613 -81V-238Q2613 -295 2592 -322.5Q2571 -350 2525 -350Q2490 -350 2454.5 -329.5Q2419 -309 2394 -273L2390 -285Q2431 -341 2474.5 -370Q2518 -399 2566 -399Q2621 -399 2651.5 -367Q2682 -335 2682 -276V-81Q2682 -39 2693.5 -25.5Q2705 -12 2742 -12Q2745 -12 2745 -6Q2745 0 2742 0Q2723 0 2699 -1Q2675 -2 2648 -2Q2621 -2 2596.5 -1Q2572 0 2554 0ZM2285 0Q2282 0 2282 -6Q2282 -12 2285 -12Q2321 -12 2332.5 -25.5Q2344 -39 2344 -81V-276Q2344 -308 2336.5 -323Q2329 -338 2311 -338Q2301 -338 2288 -334.5Q2275 -331 2258 -324Q2254 -322 2252 -327.5Q2250 -333 2253 -335L2376 -394Q2380 -395 2382 -395Q2391 -395 2402 -373Q2413 -351 2413 -310V-81Q2413 -39 2424.5 -25.5Q2436 -12 2473 -12Q2476 -12 2476 -6Q2476 0 2473 0Q2454 0 2430 -1Q2406 -2 2379 -2Q2352 -2 2327.5 -1Q2303 0 2285 0ZM2948 281Q2879 281 2838.5 249.5Q2798 218 2798 170Q2798 127 2833 85.5Q2868 44 2940 2L2951 14Q2927 26 2907.5 41.5Q2888 57 2876.5 78Q2865 99 2865 130Q2865 168 2881.5 195Q2898 222 2927.5 236Q2957 250 2996 250Q3058 250 3098 215.5Q3138 181 3138 121Q3138 78 3118 59.5Q3098 41 3063 36.5Q3028 32 2981 32Q2940 31 2904.5 27Q2869 23 2846.5 7.5Q2824 -8 2824 -42Q2824 -77 2846.5 -104.5Q2869 -132 2913 -161L2924 -153Q2901 -136 2891 -120.5Q2881 -105 2881 -85Q2881 -62 2895.5 -50Q2910 -38 2940.5 -33.5Q2971 -29 3020 -29Q3047 -29 3077.5 -27.5Q3108 -26 3135.5 -17Q3163 -8 3180.5 13.5Q3198 35 3198 75Q3198 117 3178 154Q3158 191 3123 219.5Q3088 248 3042.5 264.5Q2997 281 2948 281ZM2974 -133Q2926 -133 2891.5 -151.5Q2857 -170 2838.5 -200.5Q2820 -231 2820 -265Q2820 -303 2842.5 -332Q2865 -361 2902.5 -377Q2940 -393 2985 -393Q3036 -393 3069.5 -374.5Q3103 -356 3120 -327Q3137 -298 3137 -266Q3137 -229 3115.5 -199Q3094 -169 3057 -151Q3020 -133 2974 -133ZM2995 -149Q3023 -149 3043 -170.5Q3063 -192 3063 -242Q3063 -286 3048 -316Q3033 -346 3009 -361.5Q2985 -377 2958 -377Q2928 -377 2910.5 -356Q2893 -335 2893 -290Q2893 -245 2908.5 -213Q2924 -181 2947.5 -165Q2971 -149 2995 -149ZM3069 -316 3070 -349Q3102 -371 3131.5 -383Q3161 -395 3197 -395Q3200 -395 3201.5 -387.5Q3203 -380 3203 -371Q3203 -359 3200 -345Q3197 -331 3193 -333Q3181 -339 3163 -344Q3145 -349 3124 -349Q3111 -349 3100 -347Q3089 -345 3077 -341Z"/><path fill="#c8323c" d="M2101.5 -696.2 L2184.1 -590.3 L2101.5 -484.4 L2018.9 -590.3 Z"/></svg></div>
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
