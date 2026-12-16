"use client";
// The cast as a force-directed graph, drawn like the reader's viewer. Nodes keep their positions between
// updates, so stepping through chapters only moves the people who arrive or whose ties change.
import * as d3 from "d3";
import { useEffect, useMemo, useRef } from "react";
import type { Id } from "@/lib/types";
import { REL_GROUPS, relGroup } from "./relationships";
import "./maps.css";

export interface GraphNode {
  id: Id;
  /** the full name, for screen readers */
  name: string;
  /** what the graph prints beside the dot */
  label: string;
  color: string;
  r: number;
  major: boolean;
}

export interface GraphLink {
  id: Id;
  a: Id;
  b: Id;
  type: string;
  /** new in the chapter shown */
  fresh?: boolean;
}

interface SimNode extends d3.SimulationNodeDatum, GraphNode {
  /** the room the label takes to the right of the dot */
  lw: number;
}

interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  id: Id;
  type: string;
  fresh: boolean;
  /** this link's place among the links between the same two people, for curving parallel links apart */
  k: number;
  n: number;
}

interface Api {
  update(nodes: GraphNode[], links: GraphLink[]): void;
  highlight(sel: Id | null | undefined): void;
  refit(): void;
}

interface Props {
  nodes: GraphNode[];
  links: GraphLink[];
  selected?: Id | null;
  onSelect: (id: Id | null) => void;
  label: string;
  empty?: React.ReactNode;
  /** pixels on the right to keep clear, for a card over the graph */
  reserveRight?: number;
  children?: React.ReactNode;
}

export function RelationshipGraph({ nodes, links, selected, onSelect, label, empty, reserveRight = 0, children }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const legendRef = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selRef = useRef(selected);
  selRef.current = selected;
  const reserveRef = useRef(reserveRight);
  reserveRef.current = reserveRight;
  const data = useRef({ nodes, links });
  data.current = { nodes, links };

  useEffect(() => {
    const svgEl = svgRef.current, wrapEl = wrapRef.current;
    if (!svgEl || !wrapEl) return;
    const wrap: HTMLDivElement = wrapEl;
    const svg = d3.select(svgEl);
    const linkG = svg.append("g");
    const nodeG = svg.append("g");
    const byId = new Map<Id, SimNode>();
    let W = 0, H = 0, top = 16, bottom = 0, signature = "";
    // the width the drawing may use: on a wide panel, an open card keeps its side clear
    const U = () => (W >= 820 ? W - reserveRef.current : W);

    // Keeps each dot-plus-name box clear of every other one: forceCollide only sees circles,
    // so without this a neighbour settles right on top of a name. (Ported from the viewer.)
    const labelCollide = () => {
      let ns: SimNode[] = [];
      const box = (n: SimNode) => { const h = Math.max(n.r, 7) + 3; return [n.x! - n.r - 3, n.y! - h, n.x! + n.lw + 3, n.y! + h]; };
      const force = () => {
        const boxes = ns.map(box);
        for (let i = 0; i < ns.length; i++) {
          for (let j = i + 1; j < ns.length; j++) {
            const a = boxes[i], b = boxes[j];
            const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
            const oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
            if (ox <= 0 || oy <= 0) continue;
            const A = ns[i], B = ns[j];
            if (oy <= ox) { const s = (A.y! <= B.y! ? -1 : 1) * oy * 0.4; A.vy! += s; B.vy! -= s; }
            else { const s = (A.x! <= B.x! ? -1 : 1) * ox * 0.4; A.vx! += s; B.vx! -= s; }
          }
        }
      };
      force.initialize = (n: SimNode[]) => { ns = n; };
      return force;
    };
    // recentres the whole drawing, names included, so a changing cast doesn't drift into a corner
    const boxCenter = (strength: number) => {
      let ns: SimNode[] = [];
      const force = () => {
        if (!ns.length) return;
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const n of ns) { x0 = Math.min(x0, n.x! - n.r); x1 = Math.max(x1, n.x! + n.lw); y0 = Math.min(y0, n.y! - n.r); y1 = Math.max(y1, n.y! + n.r); }
        const dx = (U() / 2 - (x0 + x1) / 2) * strength, dy = ((top + bottom) / 2 - (y0 + y1) / 2) * strength;
        for (const n of ns) { n.x! += dx; n.y! += dy; }
      };
      force.initialize = (n: SimNode[]) => { ns = n; };
      return force;
    };

    const linkForce = d3.forceLink<SimNode, SimLink>().id((d) => d.id).strength(0.35);
    const sim = d3.forceSimulation<SimNode>()
      .force("link", linkForce)
      .force("charge", d3.forceManyBody<SimNode>().strength(-420))
      .force("collide", d3.forceCollide<SimNode>().radius((d) => d.r + 14))
      .force("labels", labelCollide())
      .force("center", boxCenter(0.1))
      .force("x", d3.forceX<SimNode>().strength(0.05))
      .force("y", d3.forceY<SimNode>().strength(0.07))
      .alphaDecay(0.03)
      .on("tick", ticked);
    sim.stop();

    function linkPath(d: SimLink) {
      const s = d.source as SimNode, t = d.target as SimNode;
      if (d.n < 2) return `M${s.x},${s.y}L${t.x},${t.y}`;
      // parallel links between the same two people bow apart
      const off = (d.k - (d.n - 1) / 2) * 16;
      const dx = t.x! - s.x!, dy = t.y! - s.y!, len = Math.hypot(dx, dy) || 1;
      const sign = s.id < t.id ? 1 : -1;
      const mx = (s.x! + t.x!) / 2 - (dy / len) * off * 2 * sign, my = (s.y! + t.y!) / 2 + (dx / len) * off * 2 * sign;
      return `M${s.x},${s.y}Q${mx},${my} ${t.x},${t.y}`;
    }

    function ticked() {
      const pad = 10;
      for (const n of sim.nodes()) {
        n.x = Math.max(pad + n.r, Math.min(U() - pad - n.lw, n.x!));
        n.y = Math.max(top + n.r, Math.min(bottom - n.r, n.y!));
      }
      linkG.selectAll<SVGPathElement, SimLink>("path.rg-link").attr("d", linkPath);
      nodeG.selectAll<SVGGElement, SimNode>("g.rg-node").attr("transform", (d) => `translate(${d.x},${d.y})`);
    }

    function fitForces() {
      const n = Math.max(sim.nodes().length, 1);
      const room = Math.sqrt(((bottom - top) * U()) / n);
      // a crowded cast in a small panel gets weaker repulsion and shorter links; a roomy one spreads out
      const fit = Math.max(0.45, Math.min(1.45, room / 150));
      (sim.force("charge") as d3.ForceManyBody<SimNode>).strength(-420 * fit);
      linkForce.distance((l) => ((l.source as SimNode).major && (l.target as SimNode).major ? 100 : 66) * Math.max(0.7, fit));
      (sim.force("x") as d3.ForceX<SimNode>).x(U() / 2);
      (sim.force("y") as d3.ForceY<SimNode>).y((top + bottom) / 2);
    }

    const drag = d3.drag<SVGGElement, SimNode>()
      .on("start", (e, d) => { if (!e.active) sim.alphaTarget(0.2).restart(); d.fx = d.x; d.fy = d.y; })
      .on("drag", (e, d) => { d.fx = e.x; d.fy = e.y; })
      .on("end", (e, d) => { if (!e.active) sim.alphaTarget(0); d.fx = null; d.fy = null; });

    function update(gNodes: GraphNode[], gLinks: GraphLink[]) {
      const live = new Set(gNodes.map((n) => n.id));
      for (const id of [...byId.keys()]) if (!live.has(id)) byId.delete(id);
      const nodes: SimNode[] = gNodes.map((g) => {
        let n = byId.get(g.id);
        if (!n) {
          // a newcomer arrives beside someone they know, or in the middle
          const nb = gLinks.find((l) => l.a === g.id || l.b === g.id);
          const anchor = nb && byId.get(nb.a === g.id ? nb.b : nb.a);
          n = { ...g, lw: g.r, x: (anchor?.x ?? U() / 2) + (Math.random() - 0.5) * 50, y: (anchor?.y ?? (top + bottom) / 2) + (Math.random() - 0.5) * 50 };
          byId.set(g.id, n);
        } else Object.assign(n, g);
        return n;
      });
      const pairs = d3.group(gLinks, (l) => [l.a, l.b].sort().join("|"));
      const links: SimLink[] = gLinks.filter((l) => byId.has(l.a) && byId.has(l.b) && l.a !== l.b).map((l) => {
        const group = pairs.get([l.a, l.b].sort().join("|"))!;
        return { id: l.id, source: l.a, target: l.b, type: l.type, fresh: !!l.fresh, k: group.indexOf(l), n: group.length };
      });

      linkG.selectAll<SVGPathElement, SimLink>("path.rg-link").data(links, (d) => d.id).join("path")
        .attr("class", (d) => `rg-link${d.fresh ? " fresh" : ""}`)
        .attr("data-a", (d) => (typeof d.source === "string" ? d.source : (d.source as SimNode).id))
        .attr("data-b", (d) => (typeof d.target === "string" ? d.target : (d.target as SimNode).id))
        .attr("stroke", (d) => relGroup(d.type).color)
        .attr("stroke-dasharray", (d) => (relGroup(d.type).dashed ? "3 3" : null));

      nodeG.selectAll<SVGGElement, SimNode>("g.rg-node").data(nodes, (d) => d.id).join((enter) => {
        const g = enter.append("g").attr("class", "rg-node").attr("tabindex", 0).attr("role", "button");
        g.append("circle").attr("class", "ring");
        g.append("circle").attr("class", "body");
        g.append("text").attr("dy", 4);
        g.call(drag);
        return g;
      })
        .attr("data-id", (d) => d.id)
        .classed("major", (d) => d.major)
        .attr("aria-label", (d) => d.name)
        .each(function (d) {
          const g = d3.select(this);
          g.select(".body").attr("r", d.r).attr("fill", d.color);
          g.select(".ring").attr("r", d.r + 4);
          const text = g.select<SVGTextElement>("text").attr("x", d.r + 5).text(d.label);
          d.lw = d.r + 5 + (text.node()?.getComputedTextLength() || d.label.length * 6.6);
        });

      sim.nodes(nodes);
      linkForce.links(links);
      fitForces();
      const sig = nodes.map((n) => n.id).sort().join() + "/" + links.map((l) => l.id).sort().join();
      if (sig !== signature) {
        // only a change in who or what is shown moves anything; a fresh graph settles from scratch
        sim.alpha(signature ? 0.3 : 1).restart();
        signature = sig;
      } else ticked();
      highlight(selRef.current);
    }

    function highlight(sel: Id | null | undefined) {
      const on = !!sel && byId.has(sel);
      wrap.classList.toggle("focused", on);
      const near = new Set<Id>(on ? [sel!] : []);
      linkG.selectAll<SVGPathElement, SimLink>("path.rg-link").each(function (d) {
        const a = (d.source as SimNode).id ?? d.source, b = (d.target as SimNode).id ?? d.target;
        const lit = on && (a === sel || b === sel);
        if (lit) { near.add(a as Id); near.add(b as Id); }
        this.classList.toggle("lit", lit);
      });
      // lit links go on top
      linkG.selectAll<SVGPathElement, SimLink>("path.rg-link.lit").raise();
      nodeG.selectAll<SVGGElement, SimNode>("g.rg-node")
        .classed("lit", (d) => near.has(d.id)).classed("on", (d) => d.id === sel)
        .attr("aria-pressed", (d) => String(d.id === sel));
    }

    api.current = { update, highlight, refit() { if (!W) return; fitForces(); sim.alpha(Math.max(sim.alpha(), 0.3)).restart(); } };

    svg.on("click", (e: MouseEvent) => {
      const hit = (e.target as Element).closest?.("[data-id]");
      const id = hit?.getAttribute("data-id") ?? null;
      onSelectRef.current(id && id === selRef.current ? null : id);
    });
    svg.on("keydown", (e: KeyboardEvent) => {
      if (e.key === "Escape") { onSelectRef.current(null); return; }
      if (e.key !== "Enter" && e.key !== " ") return;
      const id = (e.target as Element).closest?.("[data-id]")?.getAttribute("data-id");
      if (!id) return;
      e.preventDefault();
      onSelectRef.current(id === selRef.current ? null : id);
    });

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      if (r.width < 10) return;
      const first = !W;
      W = r.width; H = r.height;
      const legendTop = legendRef.current ? legendRef.current.getBoundingClientRect().top - r.top : H;
      bottom = Math.max(top + 60, legendTop - 12);
      if (first) update(data.current.nodes, data.current.links);
      else { fitForces(); sim.alpha(Math.max(sim.alpha(), 0.2)).restart(); }
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    return () => {
      ro.disconnect();
      sim.stop();
      sim.on("tick", null);
      svg.on("click", null).on("keydown", null);
      svg.selectAll("*").remove();
      wrap.classList.remove("focused");
      api.current = null;
    };
  }, []);

  useEffect(() => { api.current?.update(nodes, links); }, [nodes, links]);
  useEffect(() => { api.current?.highlight(selected); }, [selected]);
  useEffect(() => { api.current?.refit(); }, [reserveRight]);

  const present = useMemo(() => new Set(links.map((l) => relGroup(l.type).key)), [links]);

  return (
    <div ref={wrapRef} className="rg">
      <svg ref={svgRef} role="group" aria-label={label} />
      {nodes.length === 0 && empty && <p className="rg-empty">{empty}</p>}
      <div ref={legendRef} className="rg-legend" aria-label="Key">
        {REL_GROUPS.map((g) => (
          <span key={g.key} className={present.has(g.key) ? "" : "off"}>
            <i className={g.dashed ? "dashed" : ""} style={{ "--c": g.color } as React.CSSProperties} />{g.label}
          </span>
        ))}
      </div>
      {children}
    </div>
  );
}
