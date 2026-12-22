"use client";
import * as d3 from "d3";
import { useEffect, useRef, useState } from "react";
import { Crosshair, Minus, Plus } from "lucide-react";
import { byArtist, color, colors, genres, Track } from "@/lib/music";

type Point = d3.SimulationNodeDatum & {
  track: Track;
  x: number;
  y: number;
  radius: number;
  anchorX: number;
  anchorY: number;
};
type Edge = { source: Point; target: Point; primary: boolean };
type Props = {
  nodes: Track[];
  parents: Record<string, string>;
  focus: string;
  playing: boolean;
  onSelect: (track: Track) => void;
  onPlay: () => void;
  toggleGenre: (genre: string) => void;
  hidden: string[];
};

// Stable initial positions keep the first constellation legible across screen sizes.
const anchors = [
  [50, 48],
  [29, 34],
  [69, 35],
  [49, 14],
  [72, 67],
  [85, 47],
  [39, 78],
  [82, 19],
  [15, 55],
  [57, 82],
  [17, 22],
  [30, 57],
  [90, 74],
  [12, 82],
  [63, 12],
  [24, 84],
];
const branches = [
  [0, 1],
  [0, 2],
  [0, 3],
  [0, 4],
  [2, 5],
  [0, 6],
  [2, 7],
  [1, 8],
  [0, 9],
  [1, 10],
  [0, 11],
  [5, 12],
  [8, 13],
  [2, 14],
  [6, 15],
];
const crossLinks = [
  [1, 3],
  [3, 2],
  [1, 11],
  [11, 6],
  [6, 9],
  [9, 4],
  [2, 4],
  [4, 5],
  [6, 8],
  [7, 5],
  [10, 8],
  [3, 14],
  [4, 12],
  [10, 3],
  [7, 14],
  [11, 9],
  [8, 15],
];
export default function Graph({
  nodes,
  parents,
  focus,
  playing,
  onSelect,
  onPlay,
  toggleGenre,
  hidden,
}: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const camera = useRef<d3.ZoomBehavior<SVGSVGElement, unknown>>();
  const count = useRef(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const positions = useRef(new Map<string, [number, number]>());
  const latest = useRef({ onSelect, onPlay, focus });
  latest.current = { onSelect, onPlay, focus };
  useEffect(() => {
    const el = svg.current!;
    const observer = new ResizeObserver(([e]) => {
      positions.current.clear();
      setSize({ width: e.contentRect.width, height: e.contentRect.height });
    });
    observer.observe(el);
    const behavior = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.3, 3])
      .on("zoom", (event) => {
        d3.select(el).select(".world").attr("transform", event.transform.toString());
        setZoom(event.transform.k);
      });
    d3.select(el).call(behavior).on("dblclick.zoom", null);
    camera.current = behavior;
    return () => {
      observer.disconnect();
      d3.select(el).on(".zoom", null);
    };
  }, []);
  useEffect(() => {
    const { width, height } = size;
    if (!width || !height) return;
    const mobile = width < 700;
    const scale = Math.min(1.25, Math.max(mobile ? 0.72 : 0.78, Math.min(width / 1300, height / 690)));
    const paddingTop = mobile ? 100 : 56;
    const space = height - paddingTop - (mobile ? 76 : 58);
    const world = d3.select(svg.current!).select<SVGGElement>("g.world");
    world.selectAll("*").remove();
    const points: Point[] = nodes.map((track, i) => {
      const angle = i * 2.39996;
      const parent = parents[byArtist(track)];
      const slot = nodes.findIndex((t) => byArtist(t) === parent);
      const [baseX, baseY] = anchors[slot] || [50, 50];
      const [ax, ay] = parent
        ? [baseX + Math.cos(angle) * 17, baseY + Math.sin(angle) * 28]
        : anchors[i] || [50 + Math.cos(angle) * 42, 50 + Math.sin(angle) * 40];
      const x = width / 2 + ((ax - 50) * Math.max(mobile ? 630 : 880, width)) / 100;
      const y = paddingTop + space / 2 + ((ay - 48) * Math.max(space, 380)) / 100;
      const [px, py] = positions.current.get(byArtist(track)) || [x, y];
      const radius = (i === 0 ? 66 : (i < 5 ? 39 : 27) + (65 - track.depth) * 0.14) * scale;
      return { track, x: px, y: py, anchorX: x, anchorY: y, radius };
    });
    const edges: Edge[] = [];
    function connect(a: number, b: number, primary: boolean) {
      if (points[a] && points[b] && a !== b) edges.push({ source: points[a], target: points[b], primary });
    }
    const expandedIndex = points.findIndex((p) => parents[byArtist(p.track)]);
    const original = expandedIndex < 0 ? points.length : expandedIndex;
    branches.forEach(([a, b]) => {
      if (b < original) connect(a, b, true);
    });
    crossLinks.forEach(([a, b]) => {
      if (a < original && b < original) connect(a, b, false);
    });
    for (let i = original; i < points.length; i++) {
      const parent = parents[byArtist(points[i].track)];
      const origin = points.findIndex((p) => byArtist(p.track) === parent);
      connect(Math.max(origin, 0), i, true);
      if (i > original && parents[byArtist(points[i - 1].track)] === parent) connect(i - 1, i, false);
    }
    const lines = world
      .append("g")
      .selectAll<SVGPathElement, Edge>("path")
      .data(edges)
      .join("path")
      .attr("fill", "none")
      .attr("stroke", (d) => color(d.target.track))
      .attr("stroke-width", (d) => (d.primary ? 1.7 : 1.1))
      .attr("stroke-opacity", (d) => (d.primary ? 0.68 : 0.32))
      .attr("stroke-dasharray", (_, i) => (i % 4 === 2 ? "4 5" : null));
    const stars = world
      .append("g")
      .selectAll("circle")
      .data(edges.filter((_, i) => i % 3 !== 1))
      .join("circle")
      .attr("r", 2.5)
      .attr("fill", (d) => color(d.target.track));
    const groups = world
      .append("g")
      .selectAll<SVGGElement, Point>("g")
      .data(points)
      .join("g")
      .attr("class", "node")
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("aria-label", (d) => "Explore " + d.track.artist);
    groups.each(function (d, i) {
      const g = d3.select(this);
      const r = d.radius,
        c = color(d.track);
      const clip = "crop-" + i;
      g.style("--node", c);
      g.append("title").text(
        [
          d.track.artist,
          d.track.genre,
          d.track.year || "",
          d.track.relation || "",
          "Obscurity " + d.track.depth + "%",
        ]
          .filter(Boolean)
          .join(" · "),
      );
      g.append("circle")
        .attr("class", "aura")
        .attr("r", r + 7);
      g.append("circle").attr("class", "rim").attr("r", r).attr("stroke", c);
      g.append("clipPath")
        .attr("id", clip)
        .append("circle")
        .attr("r", r - 3);
      g.append("text")
        .attr("class", "initials")
        .attr("y", 5)
        .text(d.track.artist.slice(0, 2).toUpperCase());
      if (d.track.portrait || !d.track.cover.includes("/cover-")) {
        const pic = g
          .append("image")
          .attr("clip-path", "url(#" + clip + ")")
          .attr("preserveAspectRatio", "xMidYMid slice")
          .attr("width", 2 * r)
          .attr("height", 2 * r)
          .attr("x", -r)
          .attr("y", -r)
          .attr("href", d.track.portrait || d.track.cover);
        pic.on("error", () => pic.remove());
      } else {
        g.insert("circle", ".initials")
          .attr("r", r - 3)
          .attr("fill", c)
          .attr("opacity", 0.16);
        g.select(".initials")
          .style("font-size", r * 0.68 + "px")
          .text(
            d.track.artist
              .split(/\s+/)
              .map((s) => s[0])
              .slice(0, 2)
              .join(""),
          );
      }
      const label = g
        .append("text")
        .attr("class", "label")
        .attr("y", r + (i === 0 ? 32 : 22) * scale)
        .attr("font-size", i === 0 ? Math.max(16, 21 * scale) : Math.max(11, (i < 5 ? 15 : 13) * scale));
      const name = d.track.artist;
      const split = name.length > 23 ? name.lastIndexOf(" ", 20) : -1;
      if (split > 0) {
        label.append("tspan").text(name.slice(0, split));
        label
          .append("tspan")
          .attr("x", 0)
          .attr("dy", "1.3em")
          .text(name.slice(split + 1));
      } else label.text(name);
      const badge = g
        .append("g")
        .attr("class", "badge")
        .attr("transform", "translate(" + r * 0.73 + "," + r * 0.68 + ")");
      badge.append("circle").attr("r", i === 0 ? 18 : 13);
      badge.append("path").attr("class", "playShape").attr("d", "M-4,-7L7,0L-4,7Z");
      badge.append("path").attr("class", "pauseShape").attr("d", "M-5,-6h3v12h-3ZM2,-6h3v12h-3Z");
      badge.on("click", (event) => {
        if (byArtist(d.track) !== latest.current.focus) return;
        event.stopPropagation();
        latest.current.onPlay();
      });
    });
    function render() {
      const path = d3.path;
      lines.attr("d", ({ source: a, target: b }, i) => {
        const k = i % 2 ? 0.095 : -0.095;
        const p = path();
        p.moveTo(a.x, a.y);
        p.quadraticCurveTo((a.x + b.x) / 2 + (b.y - a.y) * k, (a.y + b.y) / 2 - (b.x - a.x) * k, b.x, b.y);
        return p.toString();
      });
      const paths = lines.nodes();
      stars.attr("transform", (d) => {
        const line = paths[edges.indexOf(d)];
        const p = line.getPointAtLength(line.getTotalLength() * 0.63);
        return "translate(" + p.x + "," + p.y + ")";
      });
      groups.attr("transform", (d) => "translate(" + d.x + "," + d.y + ")");
      points.forEach((d) => positions.current.set(byArtist(d.track), [d.x, d.y]));
    }
    const sim = d3
      .forceSimulation(points)
      .force("x", d3.forceX<Point>((p) => p.anchorX).strength(0.32))
      .force("y", d3.forceY<Point>((p) => p.anchorY).strength(0.32))
      .force(
        "link",
        d3
          .forceLink<Point, Edge>(edges)
          .distance(185 * scale)
          .strength(0.025),
      )
      .force("space", d3.forceCollide<Point>((p) => p.radius + 24 * scale).iterations(4))
      .force("charge", d3.forceManyBody().strength(-60))
      .stop();
    sim.tick(80);
    render();
    if (count.current > 0 && nodes.length > count.current) adjust(0);
    count.current = nodes.length;
    sim.on("tick", render);
    groups
      .call(
        d3
          .drag<SVGGElement, Point>()
          .clickDistance(5)
          .on("start", (_, d) => {
            d.fx = d.x;
            d.fy = d.y;
            sim.alphaTarget(0.16).restart();
          })
          .on("drag", (e, d) => {
            d.fx = e.x;
            d.fy = e.y;
          })
          .on("end", (_, d) => {
            d.anchorX = d.x;
            d.anchorY = d.y;
            d.fx = null;
            d.fy = null;
            sim.alphaTarget(0);
          }),
      )
      .on("click", (e, d) => {
        if (!e.defaultPrevented) latest.current.onSelect(d.track);
      })
      .on("keydown", (e, d) => {
        if (e.key === "Enter") latest.current.onSelect(d.track);
      });
    return () => {
      sim.stop();
    };
  }, [size, nodes, parents]);
  useEffect(() => {
    const world = d3.select(svg.current!);
    world
      .selectAll<SVGGElement, Point>(".node")
      .classed("active", (d) => byArtist(d.track) === focus)
      .classed("playing", playing)
      .classed("dim", (d) => hidden.includes(d.track.genre));
    world
      .selectAll<SVGPathElement, Edge>(".world > g:first-child path")
      .style("opacity", (d) =>
        hidden.includes(d.target.track.genre) || hidden.includes(d.source.track.genre) ? 0.08 : 1,
      );
  }, [size, nodes, parents, focus, playing, hidden]);
  function adjust(factor: number) {
    if (!svg.current || !camera.current) return;
    const target = d3.select(svg.current).transition().duration(250);
    if (factor) target.call(camera.current.scaleBy, factor);
    else {
      const box = svg.current.querySelector<SVGGElement>(".world")!.getBBox();
      const z = Math.max(0.3, Math.min(1, (size.width - 40) / box.width, (size.height - 150) / box.height));
      target.call(
        camera.current.transform,
        d3.zoomIdentity
          .translate(size.width / 2, size.height / 2)
          .scale(z)
          .translate(-box.x - box.width / 2, -box.y - box.height / 2),
      );
    }
  }
  return (
    <>
      <svg className="sky" ref={svg} aria-label="Artist constellation">
        <g className="world" />
      </svg>
      <div className="legend">
        {genres.map(
          (g, i) =>
            nodes.some((n) => n.genre === g) && (
              <button key={g} aria-pressed={!hidden.includes(g)} onClick={() => toggleGenre(g)}>
                <i style={{ background: colors[i] }} />
                {g}
              </button>
            ),
        )}
      </div>
      <div className="zoom floating">
        <button aria-label="Zoom out" onClick={() => adjust(0.8)}>
          <Minus />
        </button>
        <span>{Math.round(zoom * 100)}%</span>
        <button aria-label="Zoom in" onClick={() => adjust(1.25)}>
          <Plus />
        </button>
        <button aria-label="Fit constellation" onClick={() => adjust(0)}>
          <Crosshair />
        </button>
      </div>
    </>
  );
}
