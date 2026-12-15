/* Storymap's plain pages (the library, a book, About): "Continue" links, and old links from before each chapter had its own page. */
(function () {
  const root = document.body.dataset.root || "";

  // #book=dracula&ch=12 on the library page was the old way to link to a chapter
  const old = new URLSearchParams(location.hash.slice(1));
  if (old.get("book") && /^[a-z0-9-]+$/.test(old.get("book"))) {
    const ch = Number(old.get("ch"));
    location.replace(`${root}${old.get("book")}/${ch > 0 ? Math.round(ch) + "/" : ""}`);
    return;
  }

  // the viewer saves the last chapter read in each book; offer to go back to it
  document.querySelectorAll("[data-continue]").forEach((a) => {
    let n = 0;
    try { n = Number(localStorage.getItem(`storymap:${a.dataset.continue}`)) || 0; } catch { return; }
    const chapters = a.closest(".book-page") ? document.querySelectorAll(".chapter-grid a") : null;
    if (n < 1 || (chapters && n > chapters.length)) return;
    const label = chapters ? chapters[n - 1].textContent : n;
    a.href = `${root}${a.dataset.continue}/${n}/`;
    a.textContent = `Continue at chapter ${label}`;
    a.hidden = false;
    if (chapters) chapters[n - 1].parentElement.classList.add("here");
  });
})();
