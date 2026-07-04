"use client";

import * as d3 from "d3";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ArtistLink,
  ArtistNode,
  CrateItem,
  Dim,
  SavedLink,
  SavedWeb,
  SimilarPayload,
} from "@/lib/types";
import { DIM_COLORS, DIM_LABELS } from "@/lib/types";

const TEXT_1 = "#E8E9F5";
const TEXT_2 = "#9DA2C8";
const TEXT_3 = "#5A5F85";
const PANEL_BG = "#0E0E1A";
const PANEL_BORDER = "#1E1E32";
const ACCENT = "#6E7BD9";
const ALL_DIMS: Dim[] = ["sonic", "emotional", "lineage", "surprise"];

const WEB_STORAGE_KEY = "music-web:web:v1";
const CRATE_STORAGE_KEY = "music-web:crate:v1";
const MILESTONE_STORAGE_KEY = "music-web:milestones:v1";

// Deliberately spread across genre, era, and geography — good doorways all.
const SEED_POOL = [
  "Radiohead", "Miles Davis", "Kate Bush", "Fela Kuti", "Aphex Twin",
  "Joni Mitchell", "Kendrick Lamar", "Björk", "Talking Heads", "Nina Simone",
  "King Crimson", "Massive Attack", "Townes Van Zandt", "J Dilla",
  "Cocteau Twins", "Sun Ra", "PJ Harvey", "Boards of Canada",
  "Curtis Mayfield", "Stereolab", "Alice Coltrane", "The Cure",
  "Erykah Badu", "Brian Eno", "Outkast", "Caetano Veloso", "Portishead",
  "Can", "D'Angelo", "Sufjan Stevens", "My Bloody Valentine",
  "Nick Cave & The Bad Seeds",
];

type Milestone = { key: string; title: string; body: string; earned: (nodes: ArtistNode[]) => boolean };

const MILESTONES: Milestone[] = [
  {
    key: "first-leap",
    title: "✦ Leap of Faith",
    body: "You followed a surprise connection into unknown territory. The best discoveries live out there.",
    earned: (nodes) => nodes.some((n) => n.expanded && n.viaColor === DIM_COLORS.surprise),
  },
  {
    key: "artists-10",
    title: "Wanderer",
    body: "10 artists in your web. The first threads are humming.",
    earned: (nodes) => nodes.length >= 10,
  },
  {
    key: "artists-25",
    title: "Cartographer",
    body: "25 artists mapped. You're charting territory most listeners never see.",
    earned: (nodes) => nodes.length >= 25,
  },
  {
    key: "artists-50",
    title: "Deep Diver",
    body: "50 artists. This is officially a constellation.",
    earned: (nodes) => nodes.length >= 50,
  },
  {
    key: "artists-100",
    title: "Keeper of the Web",
    body: "100 artists. Your web has become a world of its own.",
    earned: (nodes) => nodes.length >= 100,
  },
];

const spotifySearchUrl = (q: string) =>
  `https://open.spotify.com/search/${encodeURIComponent(q)}`;
const youtubeSearchUrl = (q: string) =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;

type LinkTip = { x: number; y: number; dim: Dim; text: string };
type Toast = { title: string; body: string };

export default function MusicWeb() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // D3 handles (populated on mount)
  const simRef = useRef<d3.Simulation<ArtistNode, ArtistLink> | null>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const gLinksRef = useRef<d3.Selection<SVGGElement, unknown, null, undefined> | null>(null);
  const gNodesRef = useRef<d3.Selection<SVGGElement, unknown, null, undefined> | null>(null);

  // Graph data lives in refs (mutated by D3), mirrored into React state for the UI chrome
  const nodesRef = useRef<ArtistNode[]>([]);
  const linksRef = useRef<ArtistLink[]>([]);
  const hoverRef = useRef<string | null>(null);
  const activeDimsRef = useRef<Set<Dim>>(new Set(ALL_DIMS));
  const expandingRef = useRef<string | null>(null);
  const selectedRef = useRef<string | null>(null);

  const [seedInput, setSeedInput] = useState("");
  const [hasGraph, setHasGraph] = useState(false);
  const [selected, setSelected] = useState<ArtistNode | null>(null);
  const [expandingId, setExpandingId] = useState<string | null>(null);
  const [trail, setTrail] = useState<string[]>([]);
  const [counts, setCounts] = useState({
    artists: 0,
    connections: 0,
    expanded: 0,
    surprises: 0,
  });
  const [activeDims, setActiveDims] = useState<Set<Dim>>(new Set(ALL_DIMS));
  const [error, setError] = useState<string | null>(null);
  const [linkTip, setLinkTip] = useState<LinkTip | null>(null);
  const [crate, setCrate] = useState<CrateItem[]>([]);
  const [crateOpen, setCrateOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [savedWebExists, setSavedWebExists] = useState(false);
  const [seedIdeas, setSeedIdeas] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const trailRef = useRef<string[]>([]);
  const earnedRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ---------- persistence (localStorage) ---------- */

  const persistWeb = useCallback(() => {
    try {
      if (!nodesRef.current.length) return;
      const nodes = nodesRef.current.map((n) => ({
        ...n,
        fx: null,
        fy: null,
        vx: 0,
        vy: 0,
      }));
      const links: SavedLink[] = linksRef.current.map((l) => ({
        ...l,
        source: typeof l.source === "string" ? l.source : l.source.id,
        target: typeof l.target === "string" ? l.target : l.target.id,
      }));
      const saved: SavedWeb = { v: 1, nodes, links, trail: trailRef.current };
      localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(saved));
      setSavedWebExists(true);
    } catch {
      /* storage full or unavailable — the web just won't persist */
    }
  }, []);

  const showToast = useCallback((t: Toast) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(t);
    toastTimerRef.current = setTimeout(() => setToast(null), 5000);
  }, []);

  const checkMilestones = useCallback(() => {
    for (const m of MILESTONES) {
      if (earnedRef.current.has(m.key) || !m.earned(nodesRef.current)) continue;
      earnedRef.current.add(m.key);
      try {
        localStorage.setItem(
          MILESTONE_STORAGE_KEY,
          JSON.stringify(Array.from(earnedRef.current)),
        );
      } catch {
        /* non-fatal */
      }
      showToast({ title: m.title, body: m.body });
    }
  }, [showToast]);

  /* ---------- styling helpers (imperative, applied to D3 selections) ---------- */

  const degreeOf = useCallback((id: string) => {
    let n = 0;
    for (const l of linksRef.current) {
      const s = typeof l.source === "string" ? l.source : l.source.id;
      const t = typeof l.target === "string" ? l.target : l.target.id;
      if (s === id || t === id) n++;
    }
    return n;
  }, []);

  const radiusOf = useCallback(
    (d: ArtistNode) => Math.min(26, (d.depth === 0 ? 14 : 10) + degreeOf(d.id) * 1.6),
    [degreeOf],
  );

  const applyStyles = useCallback(() => {
    const gLinks = gLinksRef.current;
    const gNodes = gNodesRef.current;
    if (!gLinks || !gNodes) return;

    const hover = hoverRef.current;
    const dims = activeDimsRef.current;

    const neighbors = new Set<string>();
    if (hover) {
      neighbors.add(hover);
      for (const l of linksRef.current) {
        const s = typeof l.source === "string" ? l.source : l.source.id;
        const t = typeof l.target === "string" ? l.target : l.target.id;
        if (s === hover) neighbors.add(t);
        if (t === hover) neighbors.add(s);
      }
    }

    gLinks
      .selectAll<SVGLineElement, ArtistLink>("line.vis")
      .attr("stroke", (d) => d.color)
      .attr("stroke-width", (d) => (d.surprise ? 2.2 : 1.8))
      .attr("stroke-dasharray", (d) => (d.surprise ? "7 5" : null))
      .attr("stroke-opacity", (d) => {
        if (!dims.has(d.dimension)) return 0.04;
        if (!hover) return 0.6;
        const s = typeof d.source === "string" ? d.source : d.source.id;
        const t = typeof d.target === "string" ? d.target : d.target.id;
        return s === hover || t === hover ? 0.95 : 0.08;
      });

    const nodeSel = gNodes.selectAll<SVGGElement, ArtistNode>("g.node");

    nodeSel.attr("opacity", (d) => (!hover ? 1 : neighbors.has(d.id) ? 1 : 0.25));

    nodeSel
      .select<SVGCircleElement>("circle.body")
      .attr("r", (d) => radiusOf(d))
      .attr("fill", (d) => (d.depth === 0 ? ACCENT : d.viaColor ?? ACCENT))
      .attr("fill-opacity", (d) => (d.expanded ? 0.95 : 0.55))
      .attr("stroke", (d) =>
        d.id === selectedRef.current ? "#FFFFFF" : d.expanded ? "#FFFFFF" : "#0B0B14",
      )
      .attr("stroke-width", (d) => (d.id === selectedRef.current ? 2.5 : d.expanded ? 1.2 : 1))
      .attr("stroke-opacity", (d) => (d.id === selectedRef.current ? 0.95 : 0.6))
      .attr("filter", (d) => (d.expanded ? "url(#node-glow)" : null));

    nodeSel
      .select<SVGCircleElement>("circle.halo")
      .attr("r", (d) => radiusOf(d) + 6)
      .attr("stroke", (d) => (d.depth === 0 ? ACCENT : d.viaColor ?? ACCENT))
      .style("display", (d) => (d.id === expandingRef.current ? null : "none"));

    nodeSel
      .select<SVGTextElement>("text")
      .attr("y", (d) => radiusOf(d) + 14)
      .attr("fill", (d) => (hover && !neighbors.has(d.id) ? TEXT_3 : TEXT_2));
  }, [radiusOf]);

  /* ---------- data join ---------- */

  const refreshGraph = useCallback(() => {
    const gLinks = gLinksRef.current;
    const gNodes = gNodesRef.current;
    const sim = simRef.current;
    if (!gLinks || !gNodes || !sim) return;

    // Links
    const linkSel = gLinks
      .selectAll<SVGGElement, ArtistLink>("g.link")
      .data(linksRef.current, (d) => d.id);
    const linkEnter = linkSel.enter().append("g").attr("class", "link");
    linkEnter
      .append("line")
      .attr("class", "hit")
      .attr("stroke", "transparent")
      .attr("stroke-width", 14)
      .style("cursor", "pointer")
      .on("mousemove", (event: MouseEvent, d: ArtistLink) => {
        setLinkTip({ x: event.clientX, y: event.clientY, dim: d.dimension, text: d.reasonText });
      })
      .on("mouseleave", () => setLinkTip(null));
    linkEnter.append("line").attr("class", "vis").style("pointer-events", "none");
    linkSel.exit().remove();

    // Nodes
    const nodeSel = gNodes
      .selectAll<SVGGElement, ArtistNode>("g.node")
      .data(nodesRef.current, (d) => d.id);
    const nodeEnter = nodeSel
      .enter()
      .append("g")
      .attr("class", "node")
      .style("cursor", "pointer");
    nodeEnter
      .append("circle")
      .attr("class", "halo")
      .attr("fill", "none")
      .attr("stroke-width", 2)
      .style("display", "none");
    nodeEnter.append("circle").attr("class", "body");
    nodeEnter
      .append("text")
      .attr("text-anchor", "middle")
      .attr("font-size", 11)
      .attr("font-family", "var(--font-ui)")
      .style("pointer-events", "none")
      .style("user-select", "none")
      .text((d) => d.id);
    nodeEnter
      .on("mouseenter", (_e: MouseEvent, d: ArtistNode) => {
        hoverRef.current = d.id;
        applyStyles();
      })
      .on("mouseleave", () => {
        hoverRef.current = null;
        applyStyles();
      })
      .on("click", (_e: MouseEvent, d: ArtistNode) => {
        handleNodeClick(d.id);
      })
      .call(
        d3
          .drag<SVGGElement, ArtistNode>()
          .on("start", (event, d) => {
            if (!event.active) sim.alphaTarget(0.25).restart();
            d.fx = d.x;
            d.fy = d.y;
          })
          .on("drag", (event, d) => {
            d.fx = event.x;
            d.fy = event.y;
          })
          .on("end", (event, d) => {
            if (!event.active) sim.alphaTarget(0);
            d.fx = null;
            d.fy = null;
          }),
      );
    nodeSel.exit().remove();

    sim.nodes(nodesRef.current);
    (sim.force("link") as d3.ForceLink<ArtistNode, ArtistLink>).links(linksRef.current);
    sim.alpha(0.6).restart();

    setCounts({
      artists: nodesRef.current.length,
      connections: linksRef.current.length,
      expanded: nodesRef.current.filter((n) => n.expanded).length,
      surprises: linksRef.current.filter((l) => l.surprise).length,
    });
    setHasGraph(nodesRef.current.length > 0);
    applyStyles();
    checkMilestones();
    persistWeb();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applyStyles, checkMilestones, persistWeb]);

  /* ---------- expansion (calls the API) ---------- */

  const expandArtist = useCallback(
    async (name: string) => {
      if (expandingRef.current) return;
      expandingRef.current = name;
      setExpandingId(name);
      setError(null);
      applyStyles();

      try {
        const existing = nodesRef.current.map((n) => n.id);
        const res = await fetch("/api/similar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ artist: name, existing }),
        });
        if (!res.ok) {
          let message = `Request failed (${res.status})`;
          try {
            const j = await res.json();
            if (j?.error) message = j.error;
          } catch {
            /* keep default message */
          }
          throw new Error(message);
        }
        const data = (await res.json()) as SimilarPayload;

        const rect = containerRef.current?.getBoundingClientRect();
        const cx = (rect?.width ?? 900) / 2;
        const cy = (rect?.height ?? 600) / 2;

        let parent = nodesRef.current.find((n) => n.id === name);
        if (!parent) {
          parent = { id: name, depth: 0, expanded: false, x: cx, y: cy };
          nodesRef.current.push(parent);
        }
        parent.expanded = true;
        parent.tags = data.tags;
        parent.era = data.era;
        parent.origin = data.origin;
        parent.bio = data.bio;
        parent.essentialTrack = data.essential_track;
        parent.deepCut = data.deep_cut;
        parent.trivia = data.trivia;
        parent.albums = data.top_albums;

        for (const s of data.similar) {
          const dim: Dim = s.surprise_factor === "high" ? "surprise" : s.primary_dimension;
          const color = DIM_COLORS[dim];
          if (!nodesRef.current.some((n) => n.id === s.name)) {
            const angle = Math.random() * Math.PI * 2;
            nodesRef.current.push({
              id: s.name,
              depth: parent.depth + 1,
              expanded: false,
              reasons: s,
              viaColor: color,
              x: (parent.x ?? cx) + Math.cos(angle) * 60,
              y: (parent.y ?? cy) + Math.sin(angle) * 60,
            });
          }
          const linkId = `${name}→${s.name}`;
          const reverseId = `${s.name}→${name}`;
          if (
            !linksRef.current.some((l) => l.id === linkId || l.id === reverseId)
          ) {
            linksRef.current.push({
              id: linkId,
              source: name,
              target: s.name,
              dimension: dim,
              color,
              surprise: s.surprise_factor === "high",
              reasonText: s.surprise_factor === "high" ? s.hook : s[s.primary_dimension],
            });
          }
        }

        setTrail((t) => (t.includes(name) ? t : [...t, name]));
        refreshGraph();
        // Refresh the detail panel if this node is (or should become) selected
        if (!selectedRef.current || selectedRef.current === name) {
          selectedRef.current = name;
          setSelected({ ...parent });
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong.");
      } finally {
        expandingRef.current = null;
        setExpandingId(null);
        applyStyles();
      }
    },
    [applyStyles, refreshGraph],
  );

  const handleNodeClick = useCallback(
    (id: string) => {
      const node = nodesRef.current.find((n) => n.id === id);
      if (!node) return;
      selectedRef.current = id;
      setSelected({ ...node });
      applyStyles();
      if (!node.expanded) void expandArtist(id);
    },
    [applyStyles, expandArtist],
  );

  // keep a stable reference for the D3 click handler
  const handleNodeClickRef = useRef(handleNodeClick);
  useEffect(() => {
    handleNodeClickRef.current = handleNodeClick;
  }, [handleNodeClick]);

  // keep trailRef in sync and re-persist so the saved web includes the latest trail
  useEffect(() => {
    trailRef.current = trail;
    if (nodesRef.current.length) persistWeb();
  }, [trail, persistWeb]);

  // one-time client init: restore crate + milestones, detect a saved web, pick seed ideas
  useEffect(() => {
    try {
      const rawCrate = localStorage.getItem(CRATE_STORAGE_KEY);
      if (rawCrate) {
        const parsed = JSON.parse(rawCrate) as CrateItem[];
        if (Array.isArray(parsed)) setCrate(parsed);
      }
      const rawMilestones = localStorage.getItem(MILESTONE_STORAGE_KEY);
      if (rawMilestones) {
        const parsed = JSON.parse(rawMilestones) as string[];
        if (Array.isArray(parsed)) earnedRef.current = new Set(parsed);
      }
      const rawWeb = localStorage.getItem(WEB_STORAGE_KEY);
      if (rawWeb) {
        const saved = JSON.parse(rawWeb) as SavedWeb;
        if (saved?.v === 1 && Array.isArray(saved.nodes) && saved.nodes.length) {
          setSavedWebExists(true);
        }
      }
    } catch {
      /* corrupted storage — start fresh */
    }
    // random picks happen client-side only, so SSR markup stays deterministic
    const shuffled = [...SEED_POOL].sort(() => Math.random() - 0.5);
    setSeedIdeas(shuffled.slice(0, 5));
  }, []);

  /* ---------- resume a saved web ---------- */

  const resumeWeb = useCallback(() => {
    try {
      const raw = localStorage.getItem(WEB_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as SavedWeb;
      if (saved?.v !== 1 || !Array.isArray(saved.nodes) || !saved.nodes.length) return;
      nodesRef.current = saved.nodes;
      linksRef.current = saved.links;
      trailRef.current = saved.trail ?? [];
      setTrail(saved.trail ?? []);
      refreshGraph();
    } catch {
      setError("Couldn't restore your last web — the save was unreadable.");
    }
  }, [refreshGraph]);

  /* ---------- crate (favorites) ---------- */

  const inCrate = useCallback(
    (id: string) => crate.some((c) => c.id === id),
    [crate],
  );

  const toggleCrate = useCallback(
    (node: ArtistNode) => {
      setCrate((prev) => {
        const next = prev.some((c) => c.id === node.id)
          ? prev.filter((c) => c.id !== node.id)
          : [
              ...prev,
              {
                id: node.id,
                era: node.era,
                essentialTrack: node.essentialTrack,
                viaColor: node.viaColor,
              },
            ];
        try {
          localStorage.setItem(CRATE_STORAGE_KEY, JSON.stringify(next));
        } catch {
          /* non-fatal */
        }
        return next;
      });
    },
    [],
  );

  const openCrateArtist = useCallback(
    (id: string) => {
      setCrateOpen(false);
      const node = nodesRef.current.find((n) => n.id === id);
      if (node) handleNodeClickRef.current(id);
      else void expandArtist(id);
    },
    [expandArtist],
  );

  const copyPlaylist = useCallback(async () => {
    const lines = crate.map((c, i) =>
      `${i + 1}. ${c.id}${c.essentialTrack ? ` — "${c.essentialTrack}"` : ""}`,
    );
    const text = `My crate — The Music Web\n\n${lines.join("\n")}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy to clipboard.");
    }
  }, [crate]);

  /* ---------- one-time D3 setup ---------- */

  useEffect(() => {
    const svgEl = svgRef.current;
    const containerEl = containerRef.current;
    if (!svgEl || !containerEl) return;

    const svg = d3.select(svgEl);
    const rect = containerEl.getBoundingClientRect();

    const defs = svg.append("defs");
    const glow = defs.append("filter").attr("id", "node-glow").attr("x", "-80%").attr("y", "-80%").attr("width", "260%").attr("height", "260%");
    glow.append("feGaussianBlur").attr("stdDeviation", 4.5).attr("result", "blur");
    const merge = glow.append("feMerge");
    merge.append("feMergeNode").attr("in", "blur");
    merge.append("feMergeNode").attr("in", "SourceGraphic");

    const g = svg.append("g");
    gLinksRef.current = g.append("g");
    gNodesRef.current = g.append("g");

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.25, 3.5])
      .on("zoom", (event) => g.attr("transform", event.transform.toString()));
    svg.call(zoom).on("dblclick.zoom", null);
    zoomRef.current = zoom;

    const sim = d3
      .forceSimulation<ArtistNode>()
      .force(
        "link",
        d3
          .forceLink<ArtistNode, ArtistLink>()
          .id((d) => d.id)
          .distance((l) => (l.surprise ? 180 : 130)),
      )
      .force("charge", d3.forceManyBody().strength(-420))
      .force("center", d3.forceCenter(rect.width / 2, rect.height / 2))
      .force("collide", d3.forceCollide(42))
      .on("tick", () => {
        gLinksRef.current
          ?.selectAll<SVGLineElement, ArtistLink>("line")
          .attr("x1", (d) => (typeof d.source === "string" ? 0 : d.source.x ?? 0))
          .attr("y1", (d) => (typeof d.source === "string" ? 0 : d.source.y ?? 0))
          .attr("x2", (d) => (typeof d.target === "string" ? 0 : d.target.x ?? 0))
          .attr("y2", (d) => (typeof d.target === "string" ? 0 : d.target.y ?? 0));
        gNodesRef.current
          ?.selectAll<SVGGElement, ArtistNode>("g.node")
          .attr("transform", (d) => `translate(${d.x ?? 0},${d.y ?? 0})`);
      });
    simRef.current = sim;

    const onResize = () => {
      const r = containerEl.getBoundingClientRect();
      (sim.force("center") as d3.ForceCenter<ArtistNode>).x(r.width / 2).y(r.height / 2);
      sim.alpha(0.2).restart();
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      sim.stop();
      svg.selectAll("*").remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- toolbar actions ---------- */

  const seed = useCallback(() => {
    const name = seedInput.trim();
    if (!name || expandingRef.current) return;
    setSeedInput("");
    void expandArtist(name);
  }, [seedInput, expandArtist]);

  const toggleDim = useCallback(
    (dim: Dim) => {
      const next = new Set(activeDimsRef.current);
      if (next.has(dim)) next.delete(dim);
      else next.add(dim);
      activeDimsRef.current = next;
      setActiveDims(next);
      applyStyles();
    },
    [applyStyles],
  );

  const surpriseMe = useCallback(() => {
    const unexpanded = nodesRef.current.filter((n) => !n.expanded);
    if (!unexpanded.length || expandingRef.current) return;
    const viaSurprise = unexpanded.filter((n) => n.viaColor === DIM_COLORS.surprise);
    const pool = viaSurprise.length ? viaSurprise : unexpanded;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    selectedRef.current = pick.id;
    setSelected({ ...pick });
    void expandArtist(pick.id);
  }, [expandArtist]);

  const zoomBy = useCallback((factor: number) => {
    const svgEl = svgRef.current;
    const zoom = zoomRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).transition().duration(300).call(zoom.scaleBy, factor);
  }, []);

  const fitView = useCallback(() => {
    const svgEl = svgRef.current;
    const containerEl = containerRef.current;
    const zoom = zoomRef.current;
    const nodes = nodesRef.current;
    if (!svgEl || !containerEl || !zoom || !nodes.length) return;
    const xs = nodes.map((n) => n.x ?? 0);
    const ys = nodes.map((n) => n.y ?? 0);
    const pad = 80;
    const minX = Math.min(...xs) - pad;
    const maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad;
    const maxY = Math.max(...ys) + pad;
    const rect = containerEl.getBoundingClientRect();
    const scale = Math.max(
      0.25,
      Math.min(3.5, Math.min(rect.width / (maxX - minX), rect.height / (maxY - minY))),
    );
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    d3.select(svgEl)
      .transition()
      .duration(500)
      .call(
        zoom.transform,
        d3.zoomIdentity
          .translate(rect.width / 2, rect.height / 2)
          .scale(scale)
          .translate(-cx, -cy),
      );
  }, []);

  const clearGraph = useCallback(() => {
    nodesRef.current = [];
    linksRef.current = [];
    hoverRef.current = null;
    selectedRef.current = null;
    setSelected(null);
    setTrail([]);
    setError(null);
    setLinkTip(null);
    try {
      localStorage.removeItem(WEB_STORAGE_KEY);
    } catch {
      /* non-fatal */
    }
    setSavedWebExists(false);
    refreshGraph();
    const svgEl = svgRef.current;
    const zoom = zoomRef.current;
    if (svgEl && zoom) d3.select(svgEl).call(zoom.transform, d3.zoomIdentity);
  }, [refreshGraph]);

  /* ---------- render ---------- */

  const selectedIsBusy = selected !== null && expandingId === selected.id;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh" }}>
      {/* ---- Header ---- */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          gap: 16,
          padding: "12px 18px",
          borderBottom: `1px solid ${PANEL_BORDER}`,
          background: PANEL_BG,
          flexWrap: "wrap",
          zIndex: 5,
        }}
      >
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontStyle: "italic",
            fontWeight: 600,
            fontSize: 22,
            color: TEXT_1,
            whiteSpace: "nowrap",
          }}
        >
          The Music Web
        </h1>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            seed();
          }}
          style={{ display: "flex", gap: 8 }}
        >
          <input
            value={seedInput}
            onChange={(e) => setSeedInput(e.target.value)}
            placeholder="Seed an artist…"
            aria-label="Seed an artist"
            style={{
              background: "#12121F",
              border: `1px solid ${PANEL_BORDER}`,
              borderRadius: 8,
              padding: "7px 12px",
              color: TEXT_1,
              fontSize: 13,
              width: 210,
              outline: "none",
            }}
          />
          <button
            type="submit"
            disabled={!seedInput.trim() || expandingId !== null}
            style={{
              background: ACCENT,
              border: "none",
              borderRadius: 8,
              padding: "7px 14px",
              color: "#0B0B14",
              fontWeight: 600,
              fontSize: 13,
              opacity: !seedInput.trim() || expandingId !== null ? 0.5 : 1,
            }}
          >
            Add
          </button>
        </form>

        {/* Legend / dimension filters */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="group" aria-label="Dimension filters">
          {ALL_DIMS.map((dim) => {
            const active = activeDims.has(dim);
            return (
              <button
                key={dim}
                onClick={() => toggleDim(dim)}
                aria-pressed={active}
                title={`Toggle ${DIM_LABELS[dim]} edges`}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  background: active ? "#15152A" : "transparent",
                  border: `1px solid ${active ? DIM_COLORS[dim] : PANEL_BORDER}`,
                  borderRadius: 999,
                  padding: "5px 12px",
                  color: active ? TEXT_1 : TEXT_3,
                  fontSize: 12,
                  transition: "all 0.15s ease",
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: DIM_COLORS[dim],
                    opacity: active ? 1 : 0.35,
                  }}
                />
                {DIM_LABELS[dim]}
              </button>
            );
          })}
        </div>

        <div style={{ flex: 1 }} />

        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={() => setCrateOpen((o) => !o)}
            title="Your saved artists"
            style={{
              background: crateOpen ? "#15152A" : "transparent",
              border: `1px solid ${crate.length ? ACCENT : PANEL_BORDER}`,
              borderRadius: 8,
              padding: "6px 12px",
              color: crate.length ? TEXT_1 : TEXT_2,
              fontSize: 13,
            }}
          >
            ♥ Crate{crate.length > 0 ? ` · ${crate.length}` : ""}
          </button>
          <button
            onClick={surpriseMe}
            disabled={expandingId !== null || !hasGraph}
            title="Expand a random unexpanded artist, preferring surprise leaps"
            style={{
              background: "transparent",
              border: `1px solid ${DIM_COLORS.surprise}`,
              borderRadius: 8,
              padding: "6px 12px",
              color: DIM_COLORS.surprise,
              fontSize: 13,
              opacity: expandingId !== null || !hasGraph ? 0.4 : 1,
            }}
          >
            ✦ Surprise me
          </button>
          {(
            [
              ["−", () => zoomBy(1 / 1.4), "Zoom out"],
              ["+", () => zoomBy(1.4), "Zoom in"],
              ["Fit view", fitView, "Fit the whole web on screen"],
              ["Clear", clearGraph, "Reset the graph"],
            ] as [string, () => void, string][]
          ).map(([label, fn, title]) => (
            <button
              key={label}
              onClick={fn}
              title={title}
              disabled={!hasGraph}
              style={{
                background: "transparent",
                border: `1px solid ${PANEL_BORDER}`,
                borderRadius: 8,
                padding: "6px 12px",
                color: TEXT_2,
                fontSize: 13,
                minWidth: label.length === 1 ? 34 : undefined,
                opacity: hasGraph ? 1 : 0.4,
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* ---- Main area ---- */}
      <div style={{ display: "flex", flex: 1, minHeight: 0, position: "relative" }}>
        <div ref={containerRef} style={{ flex: 1, position: "relative", minWidth: 0 }}>
          <svg ref={svgRef} style={{ width: "100%", height: "100%", display: "block" }} />

          {/* Empty state */}
          {!hasGraph && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                pointerEvents: "none",
                textAlign: "center",
                padding: 24,
              }}
            >
              <p
                style={{
                  fontFamily: "var(--font-display)",
                  fontStyle: "italic",
                  fontSize: 34,
                  color: TEXT_1,
                  marginBottom: 12,
                }}
              >
                Every artist is a doorway
              </p>
              <p style={{ color: TEXT_2, fontSize: 14, maxWidth: 440, lineHeight: 1.6 }}>
                Seed an artist above, then click any node to wander deeper. Solid edges are
                kinship — <span style={{ color: DIM_COLORS.sonic }}>sonic</span>,{" "}
                <span style={{ color: DIM_COLORS.emotional }}>emotional</span>,{" "}
                <span style={{ color: DIM_COLORS.lineage }}>lineage</span> — and dashed{" "}
                <span style={{ color: DIM_COLORS.surprise }}>violet</span> edges are leaps
                across genre and era.
              </p>

              {seedIdeas.length > 0 && (
                <div
                  className="fade-in"
                  style={{
                    marginTop: 26,
                    display: "flex",
                    gap: 8,
                    flexWrap: "wrap",
                    justifyContent: "center",
                    alignItems: "center",
                    pointerEvents: "auto",
                    maxWidth: 560,
                  }}
                >
                  <span style={{ color: TEXT_3, fontSize: 11, letterSpacing: 1.5, textTransform: "uppercase" }}>
                    Open a door
                  </span>
                  {seedIdeas.map((name) => (
                    <button
                      key={name}
                      onClick={() => void expandArtist(name)}
                      disabled={expandingId !== null}
                      style={{
                        background: "#12121F",
                        border: `1px solid ${PANEL_BORDER}`,
                        borderRadius: 999,
                        padding: "6px 14px",
                        color: TEXT_2,
                        fontSize: 13,
                        opacity: expandingId !== null ? 0.5 : 1,
                      }}
                    >
                      {name}
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      const shuffled = [...SEED_POOL].sort(() => Math.random() - 0.5);
                      setSeedIdeas(shuffled.slice(0, 5));
                    }}
                    title="Shuffle suggestions"
                    style={{
                      background: "transparent",
                      border: "none",
                      color: TEXT_3,
                      fontSize: 15,
                      padding: "4px 6px",
                    }}
                  >
                    ⟳
                  </button>
                </div>
              )}

              {savedWebExists && (
                <button
                  className="fade-in"
                  onClick={resumeWeb}
                  style={{
                    marginTop: 20,
                    pointerEvents: "auto",
                    background: "transparent",
                    border: `1px solid ${ACCENT}`,
                    borderRadius: 10,
                    padding: "9px 18px",
                    color: ACCENT,
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  ↻ Resume your last web
                </button>
              )}
            </div>
          )}

          {/* Loading pill */}
          {expandingId && (
            <div
              className="fade-in"
              style={{
                position: "absolute",
                top: 14,
                left: "50%",
                transform: "translateX(-50%)",
                background: PANEL_BG,
                border: `1px solid ${PANEL_BORDER}`,
                borderRadius: 999,
                padding: "7px 16px",
                fontSize: 13,
                color: TEXT_2,
                pointerEvents: "none",
              }}
            >
              Listening for artists near{" "}
              <span style={{ color: TEXT_1, fontStyle: "italic" }}>{expandingId}</span>…
            </div>
          )}

          {/* Error pill */}
          {error && (
            <div
              className="fade-in"
              style={{
                position: "absolute",
                top: 14,
                left: "50%",
                transform: "translateX(-50%)",
                background: "#2A1420",
                border: "1px solid #5A2438",
                borderRadius: 10,
                padding: "8px 16px",
                fontSize: 13,
                color: "#F5B8C8",
                display: "flex",
                gap: 12,
                alignItems: "center",
              }}
            >
              {error}
              <button
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                style={{ background: "none", border: "none", color: "#F5B8C8", fontSize: 15 }}
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* ---- Detail panel ---- */}
        {selected && (
          <aside
            className="fade-in"
            style={{
              width: 340,
              flexShrink: 0,
              background: PANEL_BG,
              borderLeft: `1px solid ${PANEL_BORDER}`,
              overflowY: "auto",
              padding: 20,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <h2
                style={{
                  fontFamily: "var(--font-display)",
                  fontStyle: "italic",
                  fontWeight: 600,
                  fontSize: 26,
                  color: TEXT_1,
                  lineHeight: 1.2,
                }}
              >
                {selected.id}
              </h2>
              <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <button
                  onClick={() => toggleCrate(selected)}
                  aria-label={inCrate(selected.id) ? "Remove from crate" : "Save to crate"}
                  title={inCrate(selected.id) ? "Remove from crate" : "Save to crate"}
                  style={{
                    background: "none",
                    border: "none",
                    color: inCrate(selected.id) ? "#FF6B9D" : TEXT_3,
                    fontSize: 18,
                    lineHeight: 1,
                  }}
                >
                  {inCrate(selected.id) ? "♥" : "♡"}
                </button>
                <button
                  onClick={() => {
                    selectedRef.current = null;
                    setSelected(null);
                    applyStyles();
                  }}
                  aria-label="Close panel"
                  style={{ background: "none", border: "none", color: TEXT_3, fontSize: 18 }}
                >
                  ×
                </button>
              </div>
            </div>

            {(selected.era || selected.origin) && (
              <p style={{ color: TEXT_3, fontSize: 12, marginTop: 4, letterSpacing: 0.5 }}>
                {[selected.era, selected.origin].filter(Boolean).join(" · ")}
              </p>
            )}

            {selected.bio && (
              <p style={{ color: TEXT_2, fontSize: 13, lineHeight: 1.65, marginTop: 12 }}>
                {selected.bio}
              </p>
            )}

            {selected.tags && selected.tags.length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
                {selected.tags.map((tag) => (
                  <span
                    key={tag}
                    style={{
                      background: "#15152A",
                      border: `1px solid ${PANEL_BORDER}`,
                      borderRadius: 999,
                      padding: "3px 10px",
                      fontSize: 11,
                      color: TEXT_2,
                    }}
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {selected.essentialTrack && (
              <div
                style={{
                  marginTop: 18,
                  background: "#12121F",
                  border: `1px solid ${ACCENT}44`,
                  borderRadius: 10,
                  padding: 14,
                }}
              >
                <p style={{ fontSize: 10, color: ACCENT, letterSpacing: 1.5, textTransform: "uppercase" }}>
                  Start here
                </p>
                <p style={{ fontSize: 15, color: TEXT_1, marginTop: 5 }}>
                  ▶ {selected.essentialTrack}
                </p>
                <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                  {(
                    [
                      ["Spotify", spotifySearchUrl(`${selected.id} ${selected.essentialTrack}`)],
                      ["YouTube", youtubeSearchUrl(`${selected.id} ${selected.essentialTrack}`)],
                    ] as [string, string][]
                  ).map(([label, href]) => (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontSize: 11,
                        color: TEXT_2,
                        textDecoration: "none",
                        border: `1px solid ${PANEL_BORDER}`,
                        borderRadius: 999,
                        padding: "3px 10px",
                      }}
                    >
                      Listen on {label} ↗
                    </a>
                  ))}
                </div>
              </div>
            )}

            {selected.deepCut && (
              <div style={{ marginTop: 12 }}>
                <p style={{ fontSize: 10, color: TEXT_3, letterSpacing: 1.5, textTransform: "uppercase" }}>
                  Then go deeper
                </p>
                <p style={{ fontSize: 13, color: TEXT_2, marginTop: 4 }}>
                  ◈ {selected.deepCut}
                </p>
              </div>
            )}

            {selected.albums && selected.albums.length > 0 && (
              <div style={{ marginTop: 20 }}>
                <p style={{ fontSize: 10, color: TEXT_3, letterSpacing: 1.5, textTransform: "uppercase" }}>
                  Essential albums
                </p>
                <ul style={{ listStyle: "none", marginTop: 8 }}>
                  {selected.albums.map((album) => (
                    <li
                      key={album.title}
                      style={{ padding: "8px 0", borderBottom: `1px solid ${PANEL_BORDER}` }}
                    >
                      <p style={{ fontSize: 13, color: TEXT_1 }}>
                        <span style={{ color: TEXT_3, marginRight: 8 }}>{album.year}</span>
                        {album.title}
                      </p>
                      <p style={{ fontSize: 12, color: TEXT_2, marginTop: 2 }}>{album.note}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selected.trivia && selected.trivia.length > 0 && (
              <div style={{ marginTop: 20 }}>
                <p style={{ fontSize: 10, color: TEXT_3, letterSpacing: 1.5, textTransform: "uppercase" }}>
                  Field notes
                </p>
                <ul style={{ listStyle: "none", marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                  {selected.trivia.map((fact) => (
                    <li key={fact} style={{ display: "flex", gap: 8 }}>
                      <span style={{ color: ACCENT, fontSize: 12, lineHeight: 1.6 }}>✳</span>
                      <span style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.55 }}>{fact}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {selected.reasons && (
              <div style={{ marginTop: 20 }}>
                <p style={{ fontSize: 10, color: TEXT_3, letterSpacing: 1.5, textTransform: "uppercase" }}>
                  Why it&apos;s here
                </p>
                <blockquote
                  style={{
                    marginTop: 8,
                    paddingLeft: 12,
                    borderLeft: `2px solid ${selected.viaColor ?? ACCENT}`,
                    fontFamily: "var(--font-display)",
                    fontStyle: "italic",
                    fontSize: 14,
                    color: TEXT_1,
                    lineHeight: 1.5,
                  }}
                >
                  {selected.reasons.hook}
                </blockquote>
                <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                  {(["sonic", "emotional", "lineage"] as const).map((dim) => (
                    <div key={dim}>
                      <p
                        style={{
                          fontSize: 10,
                          color: DIM_COLORS[dim],
                          letterSpacing: 1,
                          textTransform: "uppercase",
                          fontWeight:
                            selected.reasons!.primary_dimension === dim ? 700 : 400,
                        }}
                      >
                        {DIM_LABELS[dim]}
                        {selected.reasons!.primary_dimension === dim ? " ●" : ""}
                      </p>
                      <p style={{ fontSize: 12.5, color: TEXT_2, lineHeight: 1.5, marginTop: 2 }}>
                        {selected.reasons![dim]}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!selected.expanded && (
              <button
                onClick={() => void expandArtist(selected.id)}
                disabled={expandingId !== null}
                style={{
                  marginTop: 22,
                  width: "100%",
                  background: ACCENT,
                  border: "none",
                  borderRadius: 10,
                  padding: "11px 0",
                  color: "#0B0B14",
                  fontWeight: 600,
                  fontSize: 14,
                  opacity: expandingId !== null ? 0.5 : 1,
                }}
              >
                {selectedIsBusy ? "Expanding…" : "Expand this artist →"}
              </button>
            )}
          </aside>
        )}
      </div>

      {/* ---- Exploration trail ---- */}
      <footer
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "9px 18px",
          borderTop: `1px solid ${PANEL_BORDER}`,
          background: PANEL_BG,
          fontSize: 12,
          minHeight: 40,
        }}
      >
        <span style={{ color: TEXT_3, letterSpacing: 1, textTransform: "uppercase", fontSize: 10, whiteSpace: "nowrap" }}>
          Trail
        </span>
        <div style={{ display: "flex", gap: 6, alignItems: "center", overflowX: "auto", flex: 1 }}>
          {trail.length === 0 ? (
            <span style={{ color: TEXT_3 }}>Nowhere yet — the web awaits.</span>
          ) : (
            trail.map((name, i) => (
              <span key={name} style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
                {i > 0 && <span style={{ color: TEXT_3 }}>→</span>}
                <button
                  onClick={() => handleNodeClickRef.current(name)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: i === trail.length - 1 ? TEXT_1 : TEXT_2,
                    fontSize: 12,
                    fontStyle: "italic",
                    fontFamily: "var(--font-display)",
                    padding: 0,
                  }}
                >
                  {name}
                </button>
              </span>
            ))
          )}
        </div>
        <span style={{ color: TEXT_3, whiteSpace: "nowrap" }}>
          {counts.artists} artist{counts.artists === 1 ? "" : "s"} · {counts.connections}{" "}
          connection{counts.connections === 1 ? "" : "s"}
          {counts.expanded > 0 && <> · {counts.expanded} explored</>}
          {counts.surprises > 0 && (
            <>
              {" "}
              · <span style={{ color: DIM_COLORS.surprise }}>{counts.surprises} leap{counts.surprises === 1 ? "" : "s"}</span>
            </>
          )}
        </span>
      </footer>

      {/* ---- Edge tooltip ---- */}
      {linkTip && (
        <div
          style={{
            position: "fixed",
            left: Math.min(linkTip.x + 14, typeof window !== "undefined" ? window.innerWidth - 280 : linkTip.x),
            top: linkTip.y + 14,
            maxWidth: 260,
            background: PANEL_BG,
            border: `1px solid ${DIM_COLORS[linkTip.dim]}66`,
            borderRadius: 10,
            padding: "10px 12px",
            fontSize: 12,
            color: TEXT_2,
            lineHeight: 1.5,
            pointerEvents: "none",
            zIndex: 20,
            boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
          }}
        >
          <p
            style={{
              color: DIM_COLORS[linkTip.dim],
              fontSize: 10,
              letterSpacing: 1.5,
              textTransform: "uppercase",
              marginBottom: 4,
            }}
          >
            {DIM_LABELS[linkTip.dim]}
            {linkTip.dim === "surprise" ? " leap" : ""}
          </p>
          {linkTip.text}
        </div>
      )}

      {/* ---- Crate drawer ---- */}
      {crateOpen && (
        <aside
          className="fade-in"
          aria-label="Your crate"
          style={{
            position: "fixed",
            top: 0,
            right: 0,
            bottom: 0,
            width: 320,
            background: PANEL_BG,
            borderLeft: `1px solid ${PANEL_BORDER}`,
            zIndex: 30,
            display: "flex",
            flexDirection: "column",
            boxShadow: "-12px 0 32px rgba(0,0,0,0.5)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "16px 18px",
              borderBottom: `1px solid ${PANEL_BORDER}`,
            }}
          >
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontStyle: "italic",
                fontWeight: 600,
                fontSize: 20,
                color: TEXT_1,
              }}
            >
              Your crate
            </h2>
            <button
              onClick={() => setCrateOpen(false)}
              aria-label="Close crate"
              style={{ background: "none", border: "none", color: TEXT_3, fontSize: 18 }}
            >
              ×
            </button>
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: "8px 18px" }}>
            {crate.length === 0 ? (
              <p style={{ color: TEXT_3, fontSize: 13, lineHeight: 1.6, marginTop: 12 }}>
                Empty so far. Tap the ♡ on any artist to pin them here — your crate
                survives across visits, even after you clear the web.
              </p>
            ) : (
              crate.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    padding: "10px 0",
                    borderBottom: `1px solid ${PANEL_BORDER}`,
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: item.viaColor ?? ACCENT,
                      marginTop: 6,
                      flexShrink: 0,
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <button
                      onClick={() => openCrateArtist(item.id)}
                      title="Open in the web"
                      style={{
                        background: "none",
                        border: "none",
                        color: TEXT_1,
                        fontSize: 14,
                        fontFamily: "var(--font-display)",
                        fontStyle: "italic",
                        padding: 0,
                        textAlign: "left",
                      }}
                    >
                      {item.id}
                    </button>
                    {item.essentialTrack && (
                      <p style={{ fontSize: 11.5, color: TEXT_3, marginTop: 2 }}>
                        ▶ {item.essentialTrack}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => toggleCrate({ id: item.id, depth: 0, expanded: false })}
                    aria-label={`Remove ${item.id} from crate`}
                    style={{ background: "none", border: "none", color: TEXT_3, fontSize: 14 }}
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </div>

          {crate.length > 0 && (
            <div style={{ padding: 18, borderTop: `1px solid ${PANEL_BORDER}` }}>
              <button
                onClick={() => void copyPlaylist()}
                style={{
                  width: "100%",
                  background: copied ? "#1E3A2A" : ACCENT,
                  border: "none",
                  borderRadius: 10,
                  padding: "10px 0",
                  color: copied ? "#7BE0A3" : "#0B0B14",
                  fontWeight: 600,
                  fontSize: 13,
                  transition: "background 0.2s ease",
                }}
              >
                {copied ? "Copied ✓" : "Copy as playlist"}
              </button>
            </div>
          )}
        </aside>
      )}

      {/* ---- Milestone toast ---- */}
      {toast && (
        <div
          className="fade-in"
          role="status"
          style={{
            position: "fixed",
            bottom: 58,
            left: "50%",
            transform: "translateX(-50%)",
            background: PANEL_BG,
            border: `1px solid ${ACCENT}88`,
            borderRadius: 12,
            padding: "12px 20px",
            zIndex: 40,
            maxWidth: 380,
            textAlign: "center",
            boxShadow: "0 8px 32px rgba(0,0,0,0.6)",
          }}
        >
          <p
            style={{
              fontFamily: "var(--font-display)",
              fontStyle: "italic",
              fontWeight: 600,
              fontSize: 16,
              color: TEXT_1,
            }}
          >
            {toast.title}
          </p>
          <p style={{ fontSize: 12.5, color: TEXT_2, marginTop: 4, lineHeight: 1.5 }}>
            {toast.body}
          </p>
        </div>
      )}
    </div>
  );
}
