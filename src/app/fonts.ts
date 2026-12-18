import localFont from "next/font/local";

// The same self-hosted fonts as the classics (SIL Open Font License, see web/vendor/fonts/OFL-*.txt)
export const display = localFont({
  variable: "--font-display",
  display: "swap",
  src: [
    { path: "../fonts/cormorant-garamond-500-latin.woff2", weight: "500", style: "normal" },
    { path: "../fonts/cormorant-garamond-500-italic-latin.woff2", weight: "500", style: "italic" },
  ],
});

export const body = localFont({
  variable: "--font-body",
  display: "swap",
  src: [
    { path: "../fonts/spectral-400-latin.woff2", weight: "400", style: "normal" },
    { path: "../fonts/spectral-400-italic-latin.woff2", weight: "400", style: "italic" },
    { path: "../fonts/spectral-500-latin.woff2", weight: "500", style: "normal" },
    { path: "../fonts/spectral-600-latin.woff2", weight: "600", style: "normal" },
  ],
});

export const mono = localFont({
  variable: "--font-mono",
  display: "swap",
  src: [{ path: "../fonts/jetbrains-mono-400-latin.woff2", weight: "400", style: "normal" }],
});
