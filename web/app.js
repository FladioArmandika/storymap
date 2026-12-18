/* Kenning: a spoiler-safe, chapter-scrubbable story world. */
(function () {
  const status = document.getElementById("status");
  function fail(message) {
    status.textContent = message;
    status.classList.add("error");
    status.hidden = false;
  }
  // an error whose message is meant for the reader
  const readerError = (message) => Object.assign(new Error(message), { forReader: true });

  if (!window.d3 || !window.topojson) {
    fail("Kenning could not load its scripts. Reload the page to try again.");
    return;
  }
  main().then(() => { document.body.classList.add("ready"); }, (err) => {
    console.error(err);
    fail(err.forReader ? err.message : "Something went wrong drawing this story. Reload the page to try again.");
  });

// the studio's preview frame: wait for the studio to send the story it is editing
function previewStory() {
  return new Promise((resolve) => {
    window.addEventListener("message", function once(e) {
      if (e.origin !== location.origin || e.data?.type !== "kenning:story") return;
      window.removeEventListener("message", once);
      if (e.data.chapter) history.replaceState(null, "", `#ch=${e.data.chapter}`);
      resolve(e.data.story);
    });
    window.parent.postMessage({ type: "kenning:ready" }, location.origin);
  });
}

async function main() {
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const NUMERALS = [[100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  const roman = (n) => NUMERALS.reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, "");
  // story text goes into markup in a few places; none of it may become markup itself
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
  const load = (url, what) => d3.json(url).catch((err) => {
    console.error(err);
    throw readerError(`Kenning could not load ${what}. Check your connection and reload the page.`);
  });
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const dur = (ms) => (reduceMotion.matches ? 0 : ms);

  // ---------- which book and chapter: the page says (web/<book>/<n>/), a #ch=<n> in the address overrides ----------
  // ROOT leads from this page back to web/, so the site works from any folder of any host
  const page = document.body.dataset;
  const ROOT = page.root || "";
  const hashParams = () => new URLSearchParams(location.hash.slice(1));
  // Three ways in: a classic's own page (web/<book>/<n>/), a single published story (data-story-src), or the
  // studio's live preview (data-preview), which posts the story it is editing to this page.
  const SINGLE = page.storySrc || page.preview;
  const story0 = page.preview ? await previewStory()
    : page.storySrc ? await load(page.storySrc, "this story") : null;
  const books = story0 ? [{ slug: story0.slug, title: story0.title }] : await load(`${ROOT}stories/index.json`, "its list of books");
  if (!Array.isArray(books) || !books.length) throw readerError("There are no stories here yet.");
  const wanted = page.book || hashParams().get("book");
  const slug = books.some((b) => b.slug === wanted) ? wanted : books[0].slug;
  // a classic's chapters have pages of their own; a single story keeps its chapter in the address's #ch=
  const chapterUrl = (n) => (SINGLE ? `#ch=${n}` : `${ROOT}${slug}/${n}/`);

  const IMAGE = story0?.map?.mode === "image";
  const [story, world] = await Promise.all([
    story0 || load(`${ROOT}stories/${encodeURIComponent(slug)}.json`, "this story"),
    IMAGE ? null : load(`${ROOT}vendor/world-atlas-2.0.2-countries-50m.json`, "its map"),
  ]);
  // An invented world's map is the writer's picture, its places pinned by x and y (0..1 across and down).
  // They become stand-in coordinates on a flat projection: x across -150..150, y scaled to the picture's shape.
  const MAP_IMG = IMAGE ? story.map.image : null;
  const IMG_H = MAP_IMG ? 300 * (MAP_IMG.height / MAP_IMG.width) : 0;
  if (IMAGE) {
    for (const ch of story.chapters || []) {
      for (const p of ch.places || []) { p.lon = -150 + 300 * (p.x ?? 0.5); p.lat = (0.5 - (p.y ?? 0.5)) * IMG_H; }
    }
  }
  const chapters = story.chapters || [];
  if (!chapters.length) throw readerError(`${story.title || "This story"} has no chapters yet.`);
  const LAST = chapters.length;

  // Principal cast gets its own colour; everyone else is ink.
  const CAST = Object.fromEntries((story.cast || []).map((c) => [c.id, c.color]));
  const CAST_SHORT = Object.fromEntries((story.cast || []).filter((c) => c.short).map((c) => [c.id, c.short]));
  // a cast member's short label, once the name it shortens is known: Becky stays "The new girl" until the book names her
  const castShort = (id, name) => {
    const s = CAST_SHORT[id];
    return s && String(name).toLowerCase().includes(s.toLowerCase()) ? s : null;
  };
  // each book names its own conditions (bitten, captive...) and says how each one is drawn
  const STATE_STYLE = story.states || { alive: "normal", dead: "gone" };
  const styleOf = (state) => STATE_STYLE[state] || "normal";
  const MINOR = "#887d70";
  const REL = {
    love: { types: ["engaged", "married", "suitor"], color: "#e7a1b0", label: "love" },
    family: { types: ["family"], color: "#d4a55a", label: "family" },
    bond: { types: ["friend", "ally", "colleague", "mentor"], color: "#8a7f70", label: "friends & allies" },
    threat: { types: ["enemy", "prey", "rival"], color: "#c8323c", label: "hunter & prey" },
    servant: { types: ["servant"], color: "#8d6bc0", label: "servant" },
  };
  const relGroup = (t) => Object.values(REL).find((g) => g.types.includes(t)) || REL.bond;
  const colorOf = (id) => CAST[id] || MINOR;
  const isMajor = (id) => id in CAST;

  // the chapter as the book numbers it: Frankenstein's letters, "II.3" in a book of books, else a roman numeral
  const labelOf = (ch) => ch.label || roman(ch.chapter);

  // ---------- book header and picker ----------
  document.getElementById("bookTitle").textContent = story.title;
  document.getElementById("bookMeta").textContent = [story.author, story.year].filter(Boolean).join(" · ");
  if (books.length > 1) {
    const pick = d3.select("#bookPick").property("hidden", false);
    pick.selectAll("option").data(books).join("option").attr("value", (b) => b.slug).text((b) => b.title);
    // another book opens on its own page, which asks where the reader is in it
    pick.property("value", slug).on("change", function () { location.href = `${ROOT}${encodeURIComponent(this.value)}/`; });
    document.getElementById("book").classList.add("multi");
  }

  // ---------- derive state for "reader is at chapter N" ----------
  function placeAt(n, id) {
    for (let i = n - 1; i >= 0; i--) {
      const p = (chapters[i].places || []).find((p) => p.id === id);
      if (p) return p;
    }
    return null;
  }

  const reveals = story.reveals || [];
  function stateAt(n) {
    const known = new Map(reveals.filter((r) => r.chapter <= n).map((r) => [r.from, r.into]));
    const canon = (id) => known.get(id) || id;
    const chars = new Map();
    const pos = new Map();
    const trails = new Map();
    const edges = new Map();
    for (const ch of chapters.slice(0, n)) {
      for (const c of ch.characters || []) {
        const id = canon(c.id), merged = id !== c.id;
        const k = chars.get(id) || { id, name: merged ? "" : c.name, aliases: new Set(), blurb: "", onPage: false, state: "alive", stateNote: "" };
        (c.aliases || []).forEach((a) => k.aliases.add(a));
        if (merged) k.aliases.add(c.name);
        else { k.name = c.name; if (c.blurb) k.blurb = c.blurb; }
        if (c.onPage) { k.onPage = true; k.lastOnPage = ch.chapter; }
        chars.set(id, k);
      }
      const moves = [...(ch.movements || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      for (const m0 of moves) {
        const m = { ...m0, character: canon(m0.character) };
        const p = (ch.places || []).find((p) => p.id === m.place) || placeAt(ch.chapter, m.place);
        if (!p || !chars.has(m.character)) continue;
        pos.set(m.character, { place: m.place, lon: p.lon, lat: p.lat, ch: ch.chapter });
        const t = trails.get(m.character) || [];
        const last = t[t.length - 1];
        if (!last || last.place !== m.place || last.lon !== p.lon) t.push({ place: m.place, lon: p.lon, lat: p.lat, ch: ch.chapter });
        trails.set(m.character, t);
      }
      for (const r0 of ch.relationships || []) {
        const r = { ...r0, a: canon(r0.a), b: canon(r0.b) };
        if (!chars.has(r.a) || !chars.has(r.b) || r.a === r.b) continue;
        const key = [r.a, r.b].sort().join("|");
        edges.set(key, { key, source: r.a, target: r.b, type: r.type, note: r.note, ch: ch.chapter });
      }
      for (const s of ch.states || []) {
        const k = chars.get(canon(s.character));
        if (k) { k.state = s.state; k.stateNote = s.note || ""; }
      }
    }
    for (const k of chars.values()) if (!k.name) k.name = [...k.aliases][0] || k.id;
    return { chars, pos, trails, edges, canon, chapter: chapters[n - 1], reveal: reveals.filter((r) => r.chapter === n) };
  }

  // ---------- DOM refs ----------
  const $ = (id) => document.getElementById(id);
  const card = $("card");
  let current = 1;
  let S = null;

  // ---------- map ----------
  const mapSvg = d3.select("#map");
  const worldG = mapSvg.append("g");
  const landG = worldG.append("g");
  const trailG = worldG.append("g");
  const overlay = mapSvg.append("g");
  const ringG = overlay.append("g");
  const placeG = overlay.append("g");
  const tokenG = overlay.append("g");
  // The projection is fitted to every place the book's characters go. The map's edge (the antimeridian
  // after rotation) goes in the widest empty band of longitude, so a regional story sits mid-map and a
  // round-the-world one breaks across an ocean rather than through the action.
  const drawn = [];
  for (const ch of chapters) {
    for (const id of new Set([...(ch.movements || []).map((m) => m.place), ...(ch.events || []).map((e) => e.place).filter(Boolean)])) {
      const p = (ch.places || []).find((p) => p.id === id) || placeAt(ch.chapter, id);
      if (p) drawn.push(p);
    }
  }
  const lons = IMAGE ? [] : [...new Set(drawn.map((p) => ((p.lon % 360) + 540) % 360 - 180))].sort((a, b) => a - b);
  let gap = -1, cut = 180;
  lons.forEach((l, i) => {
    const next = i + 1 < lons.length ? lons[i + 1] : lons[0] + 360;
    if (next - l > gap) { gap = next - l; cut = l + gap / 2; }
  });
  const CENTER = lons.length ? ((cut + 360) % 360) - 180 : 0;
  const rel = (lon) => ((lon - CENTER + 540) % 360) - 180; // longitude measured from the map's centre
  const [latMin, latMax] = drawn.length ? d3.extent(drawn, (p) => p.lat) : [35, 60];
  const [relMin, relMax] = drawn.length ? d3.extent(drawn, (p) => rel(p.lon)) : [-20, 20];
  const WORLD = !IMAGE && (relMax - relMin > 120 || latMax - latMin > 70);
  const projection = IMAGE ? d3.geoIdentity().reflectY(true)
    : WORLD ? d3.geoNaturalEarth1()
    : latMin < 0 && latMax > 0 ? d3.geoMercator()
    : d3.geoConicConformal().parallels([latMin + (latMax - latMin) / 6, latMax - (latMax - latMin) / 6]);
  if (!IMAGE) projection.rotate([-CENTER, 0]);
  const padLon = Math.max(3, (relMax - relMin) * 0.08), padLat = Math.max(2, (latMax - latMin) * 0.12);
  const FIT = IMAGE ? { type: "MultiPoint", coordinates: [[-150, IMG_H / 2], [150, -IMG_H / 2]] }
    : WORLD ? { type: "Sphere" } : {
    type: "MultiPoint", coordinates: [[relMin - padLon, latMax + padLat], [relMax + padLon, latMax + padLat],
      [relMin - padLon, latMin - padLat], [relMax + padLon, latMin - padLat]].map(([x, y]) => [x + CENTER, y]),
  };
  const geoPath = d3.geoPath(projection);
  const land = IMAGE ? { features: [] } : topojson.feature(world, world.objects.countries);
  let mapW = 0, mapH = 0, zt = d3.zoomIdentity;

  const zoom = d3.zoom().scaleExtent([0.6, 1000]).on("zoom", (e) => {
    zt = e.transform;
    worldG.attr("transform", zt);
    positionOverlay();
  });
  mapSvg.call(zoom).on("dblclick.zoom", null)
    .on("click.card", (e) => { if (!e.target.closest("g.token")) unfocus(); });

  function sizeMap() {
    const r = mapSvg.node().getBoundingClientRect();
    mapW = r.width; mapH = r.height;
    projection.fitExtent([[30, 30], [mapW - 30, mapH - 30]], FIT);
    if (IMAGE) {
      const [x0, y0] = projection([-150, IMG_H / 2]), [x1, y1] = projection([150, -IMG_H / 2]);
      landG.selectAll("image.world-image").data([MAP_IMG]).join("image").attr("class", "world-image")
        .attr("href", (d) => d.src).attr("x", x0).attr("y", y0).attr("width", x1 - x0).attr("height", y1 - y0)
        .attr("preserveAspectRatio", "none");
      return;
    }
    landG.selectAll("path.sphere").data(WORLD ? [{ type: "Sphere" }] : []).join("path")
      .attr("class", "sphere").attr("d", geoPath);
    landG.selectAll("path.graticule").data([d3.geoGraticule().step(WORLD ? [15, 15] : [5, 5])()]).join("path")
      .attr("class", "graticule").attr("d", geoPath);
    landG.selectAll("path.land").data(land.features).join("path").attr("class", "land").attr("d", geoPath);
  }

  const P = (lon, lat) => zt.apply(projection([lon, lat]));
  // map labels drop the parenthetical gloss: "Carfax (the empty house)" -> "Carfax"
  const mapName = (name) => name.replace(/\s*\([^)]*\)\s*$/, "");
  let captionBox = null;

  function frameFor(ch) {
    const ids = new Set([...(ch.movements || []).map((m) => m.place), ...(ch.events || []).map((e) => e.place).filter(Boolean)]);
    const pts = [...ids].map((id) => (ch.places || []).find((p) => p.id === id) || placeAt(ch.chapter, id)).filter(Boolean);
    if (!pts.length) return d3.zoomIdentity;
    // longitudes from the map's centre, so a chapter near the map's edge doesn't span the whole world
    let [x0, x1] = d3.extent(pts, (p) => rel(p.lon));
    let [y0, y1] = d3.extent(pts, (p) => p.lat);
    // keep some geography around the action: wide for a lone place, tighter for a city cluster
    const minSpan = IMAGE ? (x1 - x0 < 1 && y1 - y0 < 1 ? 150 : 60) : x1 - x0 < 0.05 && y1 - y0 < 0.05 ? 3.2 : 1.1;
    if (x1 - x0 < minSpan) { const c = (x0 + x1) / 2; x0 = c - minSpan / 2; x1 = c + minSpan / 2; }
    if (y1 - y0 < minSpan / 2) { const c = (y0 + y1) / 2; y0 = c - minSpan / 4; y1 = c + minSpan / 4; }
    const a = projection([x0 + CENTER, y1]), b = projection([x1 + CENTER, y0]);
    const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
    const k = Math.max(0.9, Math.min(IMAGE ? 6 : 600, 0.7 * Math.min(mapW / dx, mapH / dy)));
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
    return d3.zoomIdentity.translate(mapW / 2 - k * cx, mapH / 2 - k * cy).scale(k);
  }

  function renderMap() {
    const ch = S.chapter;
    const activePlaces = new Set([...(ch.movements || []).map((m) => m.place), ...(ch.events || []).map((e) => e.place).filter(Boolean)]);

    // trails (principal cast only)
    // each leg of a journey fades with age, so the current chapter's movement reads first
    const legs = [];
    for (const [id, t] of S.trails) {
      if (!isMajor(id)) continue;
      for (let i = 1; i < t.length; i++) {
        const age = current - t[i].ch;
        if (age > 8) continue;
        legs.push({ key: `${id}:${i}`, id, a: t[i - 1], b: t[i], age });
      }
    }
    trailG.selectAll("path.trail").data(legs, (d) => d.key).join("path")
      .attr("class", "trail").attr("stroke", (d) => colorOf(d.id))
      .style("--o", (d) => [0.9, 0.5, 0.32, 0.2][d.age] ?? 0.1)
      .attr("d", (d) => {
        // a leg whose short way round crosses the map's edge is drawn as a great circle, which d3 cuts at the edge
        if (Math.abs(rel(d.a.lon) - rel(d.b.lon)) > 180) {
          return geoPath({ type: "LineString", coordinates: [[d.a.lon, d.a.lat], [d.b.lon, d.b.lat]] });
        }
        const [x0, y0] = projection([d.a.lon, d.a.lat]), [x1, y1] = projection([d.b.lon, d.b.lat]);
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = x1 - x0, dy = y1 - y0;
        return `M${x0},${y0}Q${mx - dy * 0.12},${my + dx * 0.12} ${x1},${y1}`;
      });

    // places seen so far
    const seen = new Map();
    for (const c of chapters.slice(0, current)) {
      for (const id of [...(c.movements || []).map((m) => m.place), ...(c.events || []).map((e) => e.place).filter(Boolean)]) {
        const p = placeAt(current, id);
        if (p) seen.set(id, p);
      }
    }
    const placeData = [...seen.values()].map((p) => ({ ...p, active: activePlaces.has(p.id) }));
    placeG.selectAll("g.place").data(placeData, (d) => d.id).join((enter) => {
      const g = enter.append("g").attr("class", "place");
      g.append("circle").attr("class", "place-dot").attr("r", 2.5);
      g.append("text").attr("class", "place-label").attr("dy", -7).attr("text-anchor", "middle");
      return g;
    }).each(function (d) {
      const g = d3.select(this);
      g.select("circle").classed("active", d.active).attr("r", d.active ? 3.5 : 2.5);
      g.select("text").classed("active", d.active).text(mapName(d.name));
    });

    // tokens: principal cast wherever they last were, plus anyone on-page this chapter
    const onPageNow = new Set((ch.characters || []).filter((c) => c.onPage).map((c) => S.canon(c.id)));
    const groups = d3.group([...S.pos].filter(([id]) => isMajor(id) || onPageNow.has(id)).map(([id, p]) => ({ id, ...p })), (d) => d.place + "@" + d.lon);
    const tokens = [];
    for (const list of groups.values()) {
      list.sort((a, b) => (isMajor(b.id) - isMajor(a.id)) || a.id.localeCompare(b.id));
      list.forEach((d, i) => tokens.push({ ...d, i, n: list.length, here: onPageNow.has(d.id) }));
    }
    tokenG.selectAll("g.token").data(tokens, (d) => d.id).join((enter) => {
      const g = enter.append("g").attr("class", "token").style("opacity", 0);
      g.append("circle");
      g.on("mouseenter click", (e, d) => focusChar(d.id, e)).on("mousemove", moveCard).on("mouseleave", unfocus);
      return g;
    }).each(function (d) {
      const g = d3.select(this);
      g.select("circle").attr("r", d.here ? 5.5 : 4).attr("fill", colorOf(d.id))
        .attr("fill-opacity", d.here ? 1 : 0.45);
    }).transition().duration(dur(400)).style("opacity", 1);

    const names = [...new Set([...activePlaces].map((id) => placeAt(current, id)?.name).filter(Boolean).map(mapName))];
    const caption = $("mapCaption");
    caption.textContent = names.slice(0, 4).join("  ·  ") + (names.length > 4 ? `  +${names.length - 4}` : "");
    caption.title = names.join(", ");
    const cr = caption.getBoundingClientRect(), mr = mapSvg.node().getBoundingClientRect();
    captionBox = names.length ? [cr.left - mr.left - 4, cr.top - mr.top - 4, cr.right - mr.left + 4, cr.bottom - mr.top + 4] : null;
    positionOverlay();
  }

  function positionOverlay() {
    const showMinorLabels = zt.k > 5;
    placeG.selectAll("g.place").attr("transform", (d) => `translate(${P(d.lon, d.lat)})`);
    // labels must not cover character tokens, other place dots or the caption
    const taken = captionBox ? [captionBox] : [];
    tokenG.selectAll("g.token").attr("transform", (d) => {
      const [x, y] = P(d.lon, d.lat);
      const step = 11, w = (d.n - 1) * step;
      const tx = x - w / 2 + d.i * step, ty = y + 10;
      taken.push([tx - 6, ty - 6, tx + 6, ty + 6]);
      return `translate(${tx},${ty})`;
    });
    const labels = placeG.selectAll("g.place").nodes().map((n) => ({ n, d: d3.select(n).datum(), xy: null }));
    for (const l of labels) {
      l.xy = P(l.d.lon, l.d.lat);
      taken.push([l.xy[0] - 3, l.xy[1] - 3, l.xy[0] + 3, l.xy[1] + 3]);
    }
    // greedy label placement: active places first, then cities; drop anything that would overlap or leave the map
    labels.sort((a, b) => (b.d.active - a.d.active) || ((b.d.kind === "city") - (a.d.kind === "city")));
    for (const { n, d, xy: [x, y] } of labels) {
      const t = n.querySelector("text");
      const w = mapName(d.name).length * 7.05 + 6, h = 14;
      const wanted = d.active || showMinorLabels || d.kind === "city";
      let placed = false;
      if (wanted) {
        for (const [ox, oy, anchor] of [[0, -8, "middle"], [8, 4, "start"], [-8, 4, "end"]]) {
          const x0 = anchor === "middle" ? x + ox - w / 2 : anchor === "start" ? x + ox : x + ox - w;
          const box = [x0, y + oy - 10, x0 + w, y + oy - 10 + h];
          if (box[0] < 2 || box[2] > mapW - 2 || box[1] < 2 || box[3] > mapH - 2) continue;
          if (!taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) {
            taken.push(box);
            t.setAttribute("x", ox); t.setAttribute("y", oy); t.setAttribute("dy", 0); t.setAttribute("text-anchor", anchor);
            placed = true;
            break;
          }
        }
      }
      t.style.display = placed ? null : "none";
    }
    ringG.selectAll("circle").attr("transform", (d) => `translate(${P(d.lon, d.lat)})`);
  }

  // ---------- graph ----------
  const gSvg = d3.select("#graph");
  const linkG = gSvg.append("g");
  const nodeG = gSvg.append("g");
  const nodeById = new Map();
  let gW = 0, gH = 0, gTop = 0, gBottom = 0;

  // Keeps each node's dot-plus-name box clear of every other one. forceCollide only sees circles,
  // so without this a neighbour can settle right on top of a name.
  function labelCollide() {
    let nodes = [];
    const box = (n) => {
      const h = Math.max(n.r, 7) + 3;
      return [n.x - n.r - 3, n.y - h, n.x + (n.lw ?? n.r) + 3, n.y + h];
    };
    function force() {
      const boxes = nodes.map(box);
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = boxes[i], b = boxes[j];
          const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
          const oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
          if (ox <= 0 || oy <= 0) continue;
          const A = nodes[i], B = nodes[j];
          // names are wide and short, so separating along the smaller overlap is usually vertical
          if (oy <= ox) { const s = (A.y <= B.y ? -1 : 1) * oy * 0.4; A.vy += s; B.vy -= s; }
          else { const s = (A.x <= B.x ? -1 : 1) * ox * 0.4; A.vx += s; B.vx -= s; }
        }
      }
    }
    force.initialize = (ns) => { nodes = ns; };
    return force;
  }

  // Recentres the whole drawing (dots and names) in the panel every tick. forceX/forceY alone are too
  // weak: as the cast changes chapter by chapter the cluster drifts into a corner and piles up on the edge.
  function boxCenter(strength) {
    let nodes = [];
    function force() {
      if (!nodes.length) return;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const n of nodes) {
        x0 = Math.min(x0, n.x - n.r); x1 = Math.max(x1, n.x + (n.lw ?? n.r));
        y0 = Math.min(y0, n.y - n.r); y1 = Math.max(y1, n.y + n.r);
      }
      const dx = (gW / 2 - (x0 + x1) / 2) * strength, dy = ((gTop + gBottom) / 2 - (y0 + y1) / 2) * strength;
      for (const n of nodes) { n.x += dx; n.y += dy; }
    }
    force.initialize = (ns) => { nodes = ns; };
    return force;
  }

  const sim = d3.forceSimulation()
    .force("link", d3.forceLink().id((d) => d.id).distance((l) => (isMajor(l.source.id) && isMajor(l.target.id) ? 95 : 60)).strength(0.35))
    .force("charge", d3.forceManyBody().strength(-420))
    .force("collide", d3.forceCollide().radius((d) => d.r + 16))
    .force("labels", labelCollide())
    .force("center", boxCenter(0.1))
    .force("x", d3.forceX().strength(0.05))
    .force("y", d3.forceY().strength(0.07))
    .on("tick", ticked);

  function sizeGraph() {
    const r = gSvg.node().getBoundingClientRect();
    gW = r.width; gH = r.height;
    // usable band: below the panel label, above the legend (which wraps on narrow panels)
    gTop = 44;
    gBottom = Math.max(gTop + 40, $("legend").getBoundingClientRect().top - r.top - 16);
    sim.force("x").x(gW / 2); sim.force("y").y((gTop + gBottom) / 2);
  }

  function renderGraph() {
    // principal cast always; minor characters only while they are part of the recent story
    const recent = (id) => isMajor(id) || (S.chars.get(id)?.lastOnPage ?? 0) >= current - 2;
    const links = [...S.edges.values()].filter((e) => recent(e.source) && recent(e.target)).map((e) => ({ ...e }));
    const degree = d3.rollup(links.flatMap((l) => [l.source, l.target]), (v) => v.length, (d) => d);
    const ids = [...new Set([...degree.keys(), ...[...S.chars.values()].filter((c) => isMajor(c.id) && c.onPage).map((c) => c.id)])];
    const nodes = ids.map((id) => {
      let n = nodeById.get(id);
      if (!n) {
        const nb = links.find((l) => l.source === id || l.target === id);
        const anchor = nb && nodeById.get(nb.source === id ? nb.target : nb.source);
        n = { id, x: (anchor?.x ?? gW / 2) + (Math.random() - 0.5) * 40, y: (anchor?.y ?? gH / 2) + (Math.random() - 0.5) * 40 };
        nodeById.set(id, n);
      }
      const c = S.chars.get(id);
      n.name = c.name; n.state = c.state;
      n.r = isMajor(id) ? 7 + Math.sqrt(degree.get(id) || 0) * 1.6 : 3.5 + Math.sqrt(degree.get(id) || 0);
      return n;
    });
    $("graphEmpty").hidden = nodes.length > 0;

    linkG.selectAll("line.link").data(links, (d) => d.key).join(
      (enter) => enter.append("line").attr("class", "link").style("opacity", 0).call((s) => s.transition().duration(dur(600)).style("opacity", 1)),
      (update) => update,
      (exit) => exit.remove()
    ).attr("stroke", (d) => relGroup(d.type).color)
      .attr("stroke-dasharray", (d) => (d.type === "servant" ? "3 3" : null))
      .classed("fresh", (d) => d.ch === current)
      .style("--o", (d) => (current - d.ch > 5 ? 0.3 : current - d.ch > 2 ? 0.6 : 1));

    const mergedNow = new Map(S.reveal.map((r) => [r.from, r.into]));
    nodeG.selectAll("g.node").data(nodes, (d) => d.id).join((enter) => {
      const g = enter.append("g").attr("class", "node");
      g.append("circle").attr("class", "halo");
      g.append("circle").attr("class", "body");
      g.append("text").attr("dy", 4);
      g.attr("tabindex", 0).attr("role", "button").attr("aria-describedby", "card");
      g.on("mouseenter", (e, d) => focusChar(d.id, e)).on("mousemove", moveCard).on("mouseleave", unfocus)
        .on("focus", function (e, d) { focusChar(d.id, beside(this)); })
        .on("blur", unfocus)
        .on("click", function () { this.focus(); })
        .on("keydown", function (e, d) {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          if (card.hidden) focusChar(d.id, beside(this)); else unfocus();
        });
      g.call(d3.drag()
        .on("start", (e, d) => { if (!e.active) sim.alphaTarget(0.2).restart(); d.fx = d.x; d.fy = d.y; })
        .on("drag", (e, d) => { d.fx = e.x; d.fy = e.y; })
        .on("end", (e, d) => { if (!e.active) sim.alphaTarget(0); d.fx = null; d.fy = null; }));
      return g;
    }, (update) => update, (exit) => {
      exit.each(function (d) {
        nodeById.delete(d.id);
        const target = nodeById.get(mergedNow.get(d.id));
        const g = d3.select(this).classed("node", false).attr("class", "node-leaving");
        if (target) {
          g.select("text").remove();
          g.transition().delay(dur(500)).duration(dur(1200)).ease(d3.easeCubicIn)
            .attrTween("transform", () => (t) => `translate(${d.x + (target.x - d.x) * t},${d.y + (target.y - d.y) * t}) scale(${1 - 0.7 * t})`)
            .remove();
        } else g.remove();
      });
    }).classed("major", (d) => isMajor(d.id)).each(function (d) {
      const g = d3.select(this);
      const style = styleOf(d.state);
      const gone = style === "gone", changed = style === "changed", marked = style === "marked";
      g.select(".body").attr("r", d.r)
        .attr("fill", gone ? "var(--bg)" : changed ? "#3a0d12" : colorOf(d.id))
        .attr("stroke", gone ? "var(--ink-3)" : changed ? "var(--blood)" : "var(--bg)")
        .attr("stroke-width", 1.5);
      g.select(".halo").attr("r", d.r + 4).attr("stroke", "var(--blood)")
        .attr("stroke-dasharray", marked ? "2 2" : null).style("display", marked || changed ? null : "none");
      const label = g.select("text").attr("x", d.r + 5).text(shortName(d.name, d.id) + (gone ? " †" : ""));
      g.attr("aria-label", `${d.name}, ${d.state}`);
      d.lw = d.r + 5 + label.node().getComputedTextLength(); // room the label needs to the right
    });

    // spread to fit: a crowded cast in a small panel gets weaker repulsion and shorter links,
    // otherwise everyone is shoved against the edges and the clamp stacks them on top of each other
    const room = Math.sqrt(((gBottom - gTop) * gW) / Math.max(nodes.length, 1));
    const fit = Math.max(0.5, Math.min(1, room / 150));
    sim.force("charge").strength(-420 * fit);
    sim.force("link").distance((l) => (isMajor(l.source.id) && isMajor(l.target.id) ? 95 : 60) * Math.max(0.75, fit));
    sim.nodes(nodes);
    sim.force("link").links(links);
    sim.alpha(0.55).restart();
  }

  function ticked() {
    const pad = 12;
    for (const n of sim.nodes()) {
      n.x = Math.max(pad + n.r, Math.min(gW - pad - (n.lw ?? 60), n.x));
      n.y = Math.max(gTop, Math.min(gBottom, n.y));
    }
    linkG.selectAll("line.link").attr("x1", (d) => d.source.x).attr("y1", (d) => d.source.y)
      .attr("x2", (d) => d.target.x).attr("y2", (d) => d.target.y);
    nodeG.selectAll("g.node").attr("transform", (d) => `translate(${d.x},${d.y})`);
  }

  const shortName = (n, id) => {
    return castShort(id, n) || (n.length > 22 ? n.slice(0, 21) + "…" : n);
  };

  function renderLegend() {
    $("legend").innerHTML = Object.values(REL).map((g) =>
      `<span>${g.label}<i style="border-color:${g.color}${g === REL.servant ? ";border-top-style:dashed" : ""}"></i></span>`).join("");
  }

  // ---------- chapter panel ----------
  const fmtDate = (md) => {
    if (!md) return "";
    const [m, d] = md.split("-").map(Number);
    return `${d} ${MONTHS[m - 1]}`;
  };

  function renderChapter() {
    const ch = S.chapter;
    $("chNum").textContent = labelOf(ch);
    $("chTitle").textContent = ch.title || "";
    const narrIds = (ch.narrators || []).map(S.canon);
    const fullName = (id) => S.chars.get(id)?.name || id;
    // a long list of narrators reads better with the principal cast's short names
    const narr = narrIds.map((id) => (narrIds.length > 2 && castShort(id, fullName(id))) || fullName(id)).join(", ");
    const dates = ch.dateStart ? (ch.dateEnd && ch.dateEnd !== ch.dateStart ? `${fmtDate(ch.dateStart)} – ${fmtDate(ch.dateEnd)}` : fmtDate(ch.dateStart)) : "";
    // dates first: when space runs out, the ellipsis eats the narrator list, not the dates
    $("chMeta").textContent = [dates, narr && `told by ${narr}`].filter(Boolean).join("  ·  ");
    $("chMeta").title = narrIds.length ? `Told by ${narrIds.map(fullName).join(", ")}` : "";
    $("shieldText").innerHTML = ch.chapter === 1 ? `<span class="shield-long">Spoiler-safe · chapter </span>1 of ${LAST}`
      : `<span class="shield-long">Spoiler-safe · chapters </span>1–${ch.chapter} of ${LAST}`;
    $("summary").textContent = ch.summary || "";
    $("reveal").innerHTML = S.reveal.map((r) => `<span>Revealed</span>${esc(r.text)}`).join("<br>");
    $("reveal").hidden = !S.reveal.length;

    // an event with a quote opens to show the passage it comes from
    const toggleQuote = function (e, d) {
      if (!d.quote || (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      const open = this.getAttribute("aria-expanded") !== "true";
      this.setAttribute("aria-expanded", open);
      this.querySelector(".ev-quote").hidden = !open;
    };
    const ol = d3.select("#events");
    ol.selectAll("li").data(ch.events || []).join((enter) => {
      const li = enter.append("li");
      li.append("span").attr("class", "ev-date");
      const t = li.append("span").attr("class", "ev-text");
      t.append("span").attr("class", "ev-body");
      t.append("span").attr("class", "ev-place");
      t.append("q").attr("class", "ev-quote");
      return li;
    }).attr("data-w", (d) => d.weight || 1)
      .attr("tabindex", 0)
      .classed("has-quote", (d) => !!d.quote)
      .attr("aria-expanded", (d) => (d.quote ? "false" : null))
      .attr("title", (d) => (d.quote ? "Show the passage" : null))
      .on("mouseenter focus", (e, d) => focusEvent(d))
      .on("mouseleave blur", unfocus)
      .on("click keydown", toggleQuote)
      .each(function (d) {
        const li = d3.select(this);
        li.select(".ev-date").text(fmtDate(d.date));
        li.select(".ev-body").text(d.text);
        li.select(".ev-place").text(d.place ? placeAt(current, d.place)?.name || "" : "");
        li.select(".ev-quote").text(d.quote || "").property("hidden", true);
      });

    // where "Spotted a mistake?" goes, for this chapter
    if (page.feedback) {
      const title = `${story.title}, chapter ${labelOf(ch)}: `;
      const body = `Page: ${new URL(chapterUrl(ch.chapter), location.href).href}\n\nWhat's wrong, and what does the book say?\n`;
      $("reportLink").href = page.feedback.replaceAll("{title}", encodeURIComponent(title)).replaceAll("{body}", encodeURIComponent(body))
        .replaceAll("{book}", encodeURIComponent(slug)).replaceAll("{chapter}", ch.chapter);
      $("report").hidden = false;
    }
  }

  const NOBODY = '<li class="ww-none">No one has come on stage yet.</li>';
  // ---------- recap: every chapter so far in a sentence, and everyone met (mirrors scripts/sitegen.py) ----------
  function renderRecap() {
    const n = current;
    $("recapTitle").textContent = `${story.title}, up to chapter ${labelOf(S.chapter)}`;
    $("soFar").innerHTML = chapters.slice(0, n).map((c) =>
      `<li${c.chapter === n ? ' class="now"' : ""}><span class="sf-num">${esc(labelOf(c))}</span>` +
      `<span class="sf-text"><span class="sf-title">${esc(c.title || "")}</span> ${esc(c.summary || "")}</span></li>`).join("");
    const castOrder = (story.cast || []).map((c) => c.id);
    const rank = (id) => (castOrder.includes(id) ? castOrder.indexOf(id) : castOrder.length);
    const people = [...S.chars.values()].sort((a, b) => rank(a.id) - rank(b.id) || (b.lastOnPage ?? 0) - (a.lastOnPage ?? 0) ||
      (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    $("whosWho").innerHTML = people.map((k, i) =>
      (i > 0 && !isMajor(k.id) && isMajor(people[i - 1].id) ? '<li class="ww-group">Everyone else</li>' : "") +
      `<li><span class="ww-dot" style="--c:${esc(colorOf(k.id))}"></span><span class="ww-text">` +
      `<span class="ww-name">${esc(k.name)}</span>` +
      (k.state !== "alive" ? ` <span class="ww-state" data-style="${esc(styleOf(k.state))}">${esc(k.state)}</span>` : "") +
      (k.blurb ? ` <span class="ww-blurb">${esc(k.blurb)}</span>` : "") + "</span></li>").join("") || NOBODY;
  }

  // ---------- scrubber ----------
  const track = $("track");
  track.setAttribute("aria-valuemax", LAST);
  const weights = chapters.map((c) => d3.sum(c.events || [], (e) => e.weight || 1));
  const wMax = d3.max(weights) || 1;
  // the ticks that keep their label when not all fit: the first, every fifth, and in a book of parts
  // ("II.3", Frankenstein's "L2") the first of each part, counting fives within it
  const partOf = (c) => /^(.*?)(\d*)$/.exec(c.label || "");
  const isMark = (c, i) => {
    if (!c.label) return c.chapter === 1 || c.chapter % 5 === 0;
    const [, part, num] = partOf(c);
    return i === 0 || part !== partOf(chapters[i - 1])[1] || Number(num) % 5 === 0;
  };
  chapters.forEach((c, i) => {
    const t = document.createElement("div");
    t.className = "tick";
    t.classList.toggle("mark", isMark(c, i));
    t.innerHTML = `<div class="bar" style="height:${8 + Math.round((weights[i] / wMax) * 36)}px"></div><div class="lab"><span>${esc(labelOf(c))}</span></div>`;
    track.appendChild(t);
  });
  const ticks = [...track.children];
  // long books on narrow screens: when numerals no longer fit their ticks, label only I, V, X, XV... and the current one
  function fitTickLabels() {
    const room = track.getBoundingClientRect().width / LAST;
    const widest = d3.max(ticks, (t) => t.querySelector(".lab span").getBoundingClientRect().width);
    track.classList.toggle("sparse", widest > room - 4);
  }

  function chapterFromX(x) {
    const r = track.getBoundingClientRect();
    return Math.max(1, Math.min(LAST, Math.floor(((x - r.left) / r.width) * LAST) + 1));
  }
  let dragging = false;
  track.addEventListener("pointerdown", (e) => { dragging = true; track.setPointerCapture(e.pointerId); go(chapterFromX(e.clientX)); });
  track.addEventListener("pointermove", (e) => { if (dragging) go(chapterFromX(e.clientX)); });
  track.addEventListener("pointerup", () => { dragging = false; });
  const TRACK_KEYS = {
    ArrowRight: () => current + 1, ArrowUp: () => current + 1, ArrowLeft: () => current - 1, ArrowDown: () => current - 1,
    PageUp: () => current + 5, PageDown: () => current - 5, Home: () => 1, End: () => LAST,
  };
  const modified = (e) => e.altKey || e.ctrlKey || e.metaKey;
  track.addEventListener("keydown", (e) => {
    if (modified(e) || !(e.key in TRACK_KEYS)) return;
    e.preventDefault();
    go(TRACK_KEYS[e.key]());
  });
  // anywhere else on the page: left and right turn the page, space plays, escape closes the card.
  // Keys meant for a control (the book picker, a button, a focused name) are left to it.
  document.addEventListener("keydown", (e) => {
    if (modified(e) || e.defaultPrevented) return;
    if (e.key === "Escape") { unfocus(); return; }
    const el = e.target instanceof Element ? e.target : null;
    if (el === track || el?.closest("input, select, textarea, [contenteditable]")) return;
    if (e.key === "ArrowRight") go(current + 1);
    else if (e.key === "ArrowLeft") go(current - 1);
    else if (e.key === " " && !el?.closest("button, [role=button], [tabindex]")) { e.preventDefault(); togglePlay(); }
  });

  let timer = null;
  function setPlaying(on) {
    $("play").textContent = on ? "❚❚" : "▶";
    $("play").setAttribute("aria-label", on ? "Pause" : "Play");
  }
  function togglePlay() {
    if (timer) { clearInterval(timer); timer = null; setPlaying(false); return; }
    if (current === LAST) go(1);
    setPlaying(true);
    timer = setInterval(() => { if (current >= LAST) togglePlay(); else go(current + 1); }, 3200);
  }
  $("play").addEventListener("click", togglePlay);

  // ---------- focus / hover ----------
  function focusChar(id, e) {
    const c = S.chars.get(id);
    if (!c) return;
    const connected = new Set([id]);
    for (const l of S.edges.values()) {
      if (l.source === id) connected.add(l.target);
      if (l.target === id) connected.add(l.source);
    }
    trailG.selectAll("path.trail").classed("dim", (d) => d.id !== id).classed("hot", (d) => d.id === id);
    tokenG.selectAll("g.token").classed("dim", (d) => d.id !== id);
    nodeG.selectAll("g.node").classed("dim", (d) => !connected.has(d.id));
    linkG.selectAll("line.link").classed("dim", (d) => d.source.id !== id && d.target.id !== id);
    const aka = [...c.aliases].filter((a) => a !== c.name).slice(0, 6);
    const stateColor = { normal: "var(--ink-3)", marked: "var(--blood-text)", changed: "var(--blood-text)", gone: "var(--ink-2)" }[styleOf(c.state)];
    const where = S.pos.get(id);
    card.innerHTML = `<h4 style="color:${esc(colorOf(id))}">${esc(c.name)}</h4>
      <div class="state" style="color:${stateColor}">${esc(c.state)}${c.stateNote ? " · " + esc(c.stateNote) : ""}</div>
      ${c.blurb ? `<p>${esc(c.blurb)}</p>` : ""}
      ${where ? `<div class="aka">last seen · ${esc(placeAt(current, where.place)?.name || where.place)} (ch. ${esc(labelOf(chapters[where.ch - 1]))})</div>` : ""}
      ${aka.length ? `<div class="aka">also called · ${esc(aka.join(", "))}</div>` : ""}`;
    card.hidden = false;
    moveCard(e);
  }
  // where the card goes for a keyboard focus: just right of the element
  function beside(el) {
    const r = el.getBoundingClientRect();
    return { clientX: r.right - 8, clientY: r.top + r.height / 2 - 8 };
  }
  function moveCard(e) {
    if (!e) return;
    const x = Math.min(window.innerWidth - 280, e.clientX + 14);
    const y = Math.min(window.innerHeight - card.offsetHeight - 10, e.clientY + 14);
    card.style.left = x + "px"; card.style.top = y + "px";
  }
  function focusEvent(ev) {
    const set = new Set((ev.characters || []).map(S.canon));
    tokenG.selectAll("g.token").classed("dim", (d) => !set.has(d.id));
    nodeG.selectAll("g.node").classed("dim", (d) => !set.has(d.id));
    linkG.selectAll("line.link").classed("dim", (d) => !(set.has(d.source.id) && set.has(d.target.id)));
    trailG.selectAll("path.trail").classed("dim", (d) => !set.has(d.id));
    const p = ev.place && placeAt(current, ev.place);
    ringG.selectAll("circle").data(p ? [p] : []).join("circle").attr("class", "place-ring pulse").attr("r", 12);
    positionOverlay();
  }
  function unfocus() {
    card.hidden = true;
    trailG.selectAll("path.trail").classed("dim", false).classed("hot", false);
    tokenG.selectAll("g.token").classed("dim", false);
    nodeG.selectAll("g.node").classed("dim", false);
    linkG.selectAll("line.link").classed("dim", false);
    ringG.selectAll("circle").remove();
  }

  // ---------- navigation ----------
  function go(n, opts = {}) {
    n = Math.max(1, Math.min(LAST, Math.round(n) || 1));
    if (n === current && !opts.force) return;
    current = n;
    S = stateAt(n);
    ticks.forEach((t, i) => {
      t.classList.toggle("read", i < n - 1);
      t.classList.toggle("now", i === n - 1);
      t.classList.toggle("near", Math.abs(i - (n - 1)) === 1);
      t.classList.toggle("future", i > n - 1);
    });
    track.setAttribute("aria-valuenow", n);
    track.setAttribute("aria-valuetext", `Chapter ${labelOf(S.chapter)}, ${n} of ${LAST}${S.chapter.title ? ": " + S.chapter.title : ""}`);
    // the address is this chapter's own page, so a reload or a shared link opens right here
    history.replaceState(null, "", chapterUrl(n));
    document.title = `${story.title}, chapter ${labelOf(S.chapter)}${S.chapter.title ? ": " + S.chapter.title : ""} · Kenning`;
    try { localStorage.setItem(`storymap:${slug}`, String(n)); } catch { /* storage off: nothing to remember */ }
    unfocus();
    renderChapter();
    renderRecap();
    renderMap();
    renderGraph();
    mapSvg.transition().duration(opts.instant ? 0 : dur(1100)).ease(d3.easeCubicInOut).call(zoom.transform, frameFor(S.chapter));
  }

  function resize() {
    sizeMap();
    sizeGraph();
    fitTickLabels();
    go(current, { force: true, instant: true });
  }
  window.addEventListener("resize", () => { clearTimeout(resize.t); resize.t = setTimeout(resize, 150); });

  renderLegend();
  sizeMap();
  sizeGraph();
  fitTickLabels();
  go(Number(hashParams().get("ch")) || Number(page.chapter) || 1, { force: true, instant: true });

  // #ch=<n> typed into the address turns to that chapter
  window.addEventListener("hashchange", () => { const n = Number(hashParams().get("ch")); if (n) go(n); });
}
})();
