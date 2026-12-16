"use client";
// A map of the story's places: the real world (D3 projection of the world atlas) or the writer's own picture.
// It zooms and pans, shows every place as a dot with the selected one marked, and can either select a place
// (the overview) or set a place's position from a click (the editor).
import * as d3 from "d3";
import { useEffect, useId, useRef, useState } from "react";
import type { FeatureCollection, Geometry } from "geojson";
import type { Id, MapImage, MapMode, Place } from "@/lib/types";
import { formatLatLon, loadWorld } from "./world";
import "./maps.css";

export type MapPick = { lat: number; lon: number } | { x: number; y: number };

export function isPlaced(p: Place, mode: MapMode): boolean {
  return mode === "image" ? p.x != null && p.y != null : p.lat != null && p.lon != null;
}

/** map labels drop a parenthetical gloss: "Carfax (the empty house)" -> "Carfax" */
export const mapName = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, "") || name;

interface Props {
  mode: MapMode;
  image?: MapImage;
  places: Place[];
  selected?: Id;
  /** clicking a place's dot selects it (the overview) */
  onSelect?: (id: Id) => void;
  /** clicking the map sets the selected place's position (the editor) */
  onPick?: (pos: MapPick) => void;
  /** change it to fly to the selected place */
  centreKey?: number;
  /** which names win when labels collide: higher first */
  priority?: Map<Id, number>;
  label: string;
  className?: string;
}

interface Api {
  draw(): void;
  centre(id: Id | undefined, close: boolean): void;
  follow(id: Id | undefined): void;
  zoomBy(f: number): void;
  fit(): void;
}

const round = (v: number, d = 4) => Math.round(v * 10 ** d) / 10 ** d;
const norm = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function PlaceMap({ mode, image, places, selected, onSelect, onPick, centreKey, priority, label, className }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [world, setWorld] = useState<FeatureCollection<Geometry> | null>(null);
  const [failed, setFailed] = useState(false);
  const helpId = useId();

  // the latest props, for D3's handlers, which are set up once
  const placesRef = useRef(places), selRef = useRef(selected), prioRef = useRef(priority);
  const onSelectRef = useRef(onSelect), onPickRef = useRef(onPick);
  const imageRef = useRef(image);
  imageRef.current = image;
  placesRef.current = places; selRef.current = selected; prioRef.current = priority;
  onSelectRef.current = onSelect; onPickRef.current = onPick;
  const picking = !!onPick, selecting = !!onSelect;

  useEffect(() => {
    if (mode !== "world") return;
    let live = true;
    loadWorld().then((w) => live && setWorld(w)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [mode]);

  useEffect(() => {
    const svgEl = svgRef.current, wrap = wrapRef.current;
    if (!svgEl || !wrap) return;
    if (mode === "world" && !world) return;
    const image = imageRef.current;
    if (mode === "image" && !image) return;

    const svg = d3.select(svgEl);
    const base = svg.append("g").attr("class", "pm-base");
    const over = svg.append("g").attr("class", "pm-over");
    const dotG = over.append("g");
    const labelG = over.append("g").attr("aria-hidden", "true");
    let W = 0, H = 0, zt = d3.zoomIdentity, sized = false;

    // ---- the ground: world or picture, in base coordinates (zoom 1) ----
    let project: (p: Place) => [number, number] | null;
    let invert: (pt: [number, number]) => MapPick | null;
    let layout: () => void;
    let closeK: number, maxK: number;

    if (mode === "world") {
      const placed = placesRef.current.filter((p) => p.lat != null && p.lon != null);
      // the map's edge goes in the widest empty band of longitude, so the story sits mid-map (as in the reader)
      const lons = [...new Set(placed.map((p) => norm(p.lon!)))].sort((a, b) => a - b);
      let gap = -1, cut = 180;
      lons.forEach((l, i) => {
        const next = i + 1 < lons.length ? lons[i + 1] : lons[0] + 360;
        if (next - l > gap) { gap = next - l; cut = l + gap / 2; }
      });
      const centre = lons.length ? norm(cut + 180) : 0;
      const rel = (lon: number) => norm(lon - centre);
      const [la0, la1] = placed.length ? d3.extent(placed, (p) => p.lat!) as [number, number] : [0, 0];
      const [lo0, lo1] = placed.length ? d3.extent(placed, (p) => rel(p.lon!)) as [number, number] : [0, 0];
      const wide = !placed.length || lo1 - lo0 > 120 || la1 - la0 > 70;
      const proj = (wide ? d3.geoNaturalEarth1() : d3.geoMercator()).rotate([-centre, 0]);
      const path = d3.geoPath(proj);
      const grat = d3.geoGraticule().step([10, 10])();
      layout = () => {
        proj.fitExtent([[14, 14], [W - 14, H - 14]], { type: "Sphere" });
        base.selectAll("path.pm-sphere").data([{ type: "Sphere" } as d3.GeoPermissibleObjects]).join("path").attr("class", "pm-sphere").attr("d", path);
        base.selectAll("path.pm-grat").data([grat]).join("path").attr("class", "pm-grat").attr("d", path);
        base.selectAll("path.pm-land").data(world!.features).join("path").attr("class", "pm-land").attr("d", path);
      };
      project = (p) => (p.lat == null || p.lon == null ? null : proj([p.lon, p.lat]));
      invert = (pt) => {
        const g = proj.invert?.(pt);
        if (!g || !isFinite(g[0]) || !isFinite(g[1])) return null;
        const back = proj(g);
        if (!back || Math.hypot(back[0] - pt[0], back[1] - pt[1]) > 0.5) return null; // off the edge of the world
        return { lat: round(Math.max(-90, Math.min(90, g[1]))), lon: round(norm(g[0])) };
      };
      closeK = 26; maxK = 4000;
    } else {
      const img = image!;
      let r = { x: 0, y: 0, w: 1, h: 1 };
      layout = () => {
        const s = Math.min((W - 28) / img.width, (H - 28) / img.height);
        r = { w: img.width * s, h: img.height * s, x: (W - img.width * s) / 2, y: (H - img.height * s) / 2 };
        base.selectAll("image.pm-image").data([img]).join("image").attr("class", "pm-image")
          .attr("href", (d) => d.src).attr("x", r.x).attr("y", r.y).attr("width", r.w).attr("height", r.h).attr("preserveAspectRatio", "none");
        base.selectAll("rect.pm-frame").data([r]).join("rect").attr("class", "pm-frame")
          .attr("x", r.x).attr("y", r.y).attr("width", r.w).attr("height", r.h);
      };
      project = (p) => (p.x == null || p.y == null ? null : [r.x + p.x * r.w, r.y + p.y * r.h]);
      invert = ([x, y]) => {
        const u = (x - r.x) / r.w, v = (y - r.y) / r.h;
        if (u < 0 || u > 1 || v < 0 || v > 1) return null;
        return { x: round(u), y: round(v) };
      };
      closeK = 3; maxK = 16;
    }

    const screen = (p: Place) => { const q = project(p); return q ? zt.apply(q) : null; };

    // ---- the places ----
    type Item = { p: Place; x: number; y: number };
    const draw = () => {
      if (!sized) return;
      const sel = selRef.current, prio = prioRef.current;
      const items: Item[] = [];
      for (const p of placesRef.current) {
        const q = screen(p);
        if (q) items.push({ p, x: q[0], y: q[1] });
      }
      const interactive = !!onSelectRef.current && !onPickRef.current;
      dotG.selectAll<SVGGElement, Item>("g.pm-place").data(items, (d) => d.p.id).join((enter) => {
        const g = enter.append("g").attr("class", "pm-place");
        g.append("circle").attr("class", "pm-ring").attr("r", 11);
        g.append("circle").attr("class", "pm-hit").attr("r", 10);
        g.append("circle").attr("class", "pm-dot");
        return g;
      })
        .attr("transform", (d) => `translate(${d.x},${d.y})`)
        .attr("data-id", (d) => d.p.id)
        .classed("on", (d) => d.p.id === sel)
        .attr("tabindex", interactive ? 0 : null)
        .attr("role", interactive ? "button" : null)
        .attr("aria-label", interactive ? (d) => `${d.p.name}${d.p.id === sel ? ", selected" : ""}` : null)
        .attr("aria-pressed", interactive ? (d) => String(d.p.id === sel) : null)
        .each(function (d) { d3.select(this).select(".pm-dot").attr("r", d.p.id === sel ? 4.5 : 2.6); })
        .filter((d) => d.p.id === sel).raise();

      // names, most important first, skipping any that would overlap one already placed
      const order = [...items].sort((a, b) =>
        Number(b.p.id === sel) - Number(a.p.id === sel) || (prio?.get(b.p.id) ?? 0) - (prio?.get(a.p.id) ?? 0) || a.p.name.localeCompare(b.p.name));
      // keep clear of the zoom buttons in the top right corner
      const boxes: [number, number, number, number][] = [[W - 50, 0, W, 120]];
      const shown: (Item & { text: string })[] = [];
      for (const d of order) {
        if (d.x < -40 || d.x > W + 40 || d.y < -20 || d.y > H + 20) continue;
        const text = mapName(d.p.name);
        const on = d.p.id === sel;
        const w = text.length * (on ? 7.2 : 6.6) + 6;
        const box: [number, number, number, number] = [d.x - w / 2, d.y - (on ? 25 : 21), d.x + w / 2, d.y - 6];
        if (!on && (box[0] < 2 || box[2] > W - 2 || box[1] < 2)) continue; // a name cut by the edge reads as noise
        if (!on && boxes.some((b) => b[0] < box[2] && box[0] < b[2] && b[1] < box[3] && box[1] < b[3])) continue;
        boxes.push(box);
        shown.push({ ...d, text });
      }
      labelG.selectAll<SVGTextElement, Item & { text: string }>("text.pm-label").data(shown, (d) => d.p.id).join("text")
        .attr("class", (d) => `pm-label${d.p.id === sel ? " on" : ""}`)
        .attr("x", (d) => d.x).attr("y", (d) => d.y - (d.p.id === sel ? 12 : 9)).attr("text-anchor", "middle")
        .text((d) => d.text);
    };

    // ---- zoom and pan ----
    // the map sits in a scrolling page: plain scrolling scrolls the page, a pinch or Ctrl/⌘ + scroll zooms
    const zoom = d3.zoom<SVGSVGElement, unknown>().scaleExtent([0.8, maxK])
      .filter((e: Event) => (e.type === "wheel" ? (e as WheelEvent).ctrlKey || (e as WheelEvent).metaKey : !(e as MouseEvent).ctrlKey && !(e as MouseEvent).button))
      .on("zoom", (e: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
      zt = e.transform;
      base.attr("transform", zt.toString());
      draw();
    });
    svg.call(zoom).on("dblclick.zoom", null);

    const transformTo = (cx: number, cy: number, k: number) => d3.zoomIdentity.translate(W / 2 - k * cx, H / 2 - k * cy).scale(k);
    const fitT = () => {
      // a region's dot is only a rough middle, and one far-off region would shrink the story to a speck: fit the rest
      const all = placesRef.current.filter((p) => project(p));
      const core = all.filter((p) => p.kind !== "region");
      const pts = (core.length ? core : all).map(project) as [number, number][];
      if (!pts.length) return d3.zoomIdentity;
      const [x0, x1] = d3.extent(pts, (q) => q[0]) as [number, number];
      const [y0, y1] = d3.extent(pts, (q) => q[1]) as [number, number];
      const k = Math.max(1, Math.min(x1 - x0 || y1 - y0 ? 0.78 * Math.min(W / (x1 - x0 || 1e-9), H / (y1 - y0 || 1e-9)) : closeK, closeK * 25, maxK));
      return transformTo((x0 + x1) / 2, (y0 + y1) / 2, k);
    };
    const go = (t: d3.ZoomTransform, ms = 650) => svg.transition().duration(ms).ease(d3.easeCubicInOut).call(zoom.transform, t);

    api.current = {
      draw,
      centre(id, close) {
        const p = placesRef.current.find((x) => x.id === id);
        const q = p && project(p);
        if (!q) return;
        go(transformTo(q[0], q[1], close ? Math.max(zt.k, closeK) : zt.k));
      },
      follow(id) {
        const p = placesRef.current.find((x) => x.id === id);
        const q = p && screen(p);
        if (!q) return;
        const mx = W * 0.15, my = H * 0.15;
        if (q[0] < mx || q[0] > W - mx || q[1] < my || q[1] > H - my) this.centre(id, false);
      },
      zoomBy(f) { svg.transition().duration(250).call(zoom.scaleBy, f); },
      fit() { go(fitT()); },
    };

    // ---- clicks ----
    svg.on("click", (e: MouseEvent) => {
      const hit = (e.target as Element).closest?.("[data-id]");
      if (hit && onSelectRef.current && !onPickRef.current) { onSelectRef.current(hit.getAttribute("data-id")!); return; }
      if (!onPickRef.current) return;
      const pos = invert(zt.invert(d3.pointer(e, svgEl)));
      if (pos) onPickRef.current(pos);
    });
    svg.on("keydown", (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const hit = (e.target as Element).closest?.("[data-id]");
      if (!hit || !onSelectRef.current) return;
      e.preventDefault();
      onSelectRef.current(hit.getAttribute("data-id")!);
    });
    svg.on("mousemove", (e: MouseEvent) => {
      const el = readoutRef.current;
      if (!el || !onPickRef.current) return;
      const pos = invert(zt.invert(d3.pointer(e, svgEl)));
      el.textContent = !pos ? "" : "lat" in pos ? formatLatLon(pos.lat, pos.lon) : `${(pos.x * 100).toFixed(1)}% across · ${(pos.y * 100).toFixed(1)}% down`;
    });
    svg.on("mouseleave", () => { if (readoutRef.current) readoutRef.current.textContent = ""; });

    // ---- size ----
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      const first = !sized;
      W = r.width; H = r.height; sized = true;
      layout();
      if (first) {
        let t = fitT();
        const sel = placesRef.current.find((p) => p.id === selRef.current);
        const q = sel && project(sel);
        if (q && onPickRef.current) t = transformTo(q[0], q[1], Math.max(t.k, Math.min(closeK, t.k * 2)));
        svg.call(zoom.transform, t);
      } else draw();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    return () => {
      ro.disconnect();
      svg.interrupt();
      svg.on(".zoom", null).on("click", null).on("keydown", null).on("mousemove", null).on("mouseleave", null);
      svg.selectAll("*").remove();
      api.current = null;
    };
    // the project is a fresh copy after every save, so depend on the picture's contents, not the object
  }, [mode, image?.src, image?.width, image?.height, world]);

  // redraw when the places or the selection change; glide to a newly selected place if it's out of view
  const prevSel = useRef(selected);
  useEffect(() => {
    api.current?.draw();
    if (prevSel.current !== selected) { prevSel.current = selected; api.current?.follow(selected); }
  }, [places, selected, priority]);

  useEffect(() => { if (centreKey) api.current?.centre(selRef.current, true); }, [centreKey]);

  const loading = mode === "world" && !world && !failed;
  return (
    <div ref={wrapRef} className={`pm${picking ? " picking" : ""}${selecting ? " selecting" : ""}${className ? " " + className : ""}`}>
      <svg ref={svgRef} role="group" aria-label={label} aria-describedby={helpId} />
      <p id={helpId} className="sr-only">
        {picking ? "Click the map to set the position. Pinch, or hold Ctrl or ⌘ and scroll, to zoom; drag to move. The fields beside the map do the same from the keyboard."
          : "Pinch, or hold Ctrl or ⌘ and scroll, to zoom; drag to move. Each place is a button: Tab to it and press Enter to select it."}
      </p>
      {loading && <div className="pm-status">Drawing the world…</div>}
      {failed && <div className="pm-status">The world map didn’t load. Positions can still be typed in.</div>}
      <div className="pm-hint" aria-hidden="true">Pinch or ⌘/Ctrl + scroll to zoom</div>
      <div className="pm-zoom">
        <button type="button" className="pm-zbtn" aria-label="Zoom in" title="Zoom in" onClick={() => api.current?.zoomBy(1.8)}>+</button>
        <button type="button" className="pm-zbtn" aria-label="Zoom out" title="Zoom out" onClick={() => api.current?.zoomBy(1 / 1.8)}>−</button>
        <button type="button" className="pm-zbtn fit" aria-label="Show every place" title="Show every place" onClick={() => api.current?.fit()}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
        </button>
      </div>
      {picking && <div ref={readoutRef} className="pm-readout" aria-hidden="true" />}
    </div>
  );
}
