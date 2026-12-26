"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Orbit,
  Layers,
  Compass,
  Settings as Gear,
  Search,
  ChevronDown,
  Shuffle,
  Box,
  X,
  ArrowRight,
  Check,
  LoaderCircle,
  Disc3,
  Sprout,
  SlidersHorizontal,
  ListOrdered,
} from "lucide-react";
import {
  api,
  artistQuery,
  byArtist,
  collections,
  color,
  cover,
  DeckFilters,
  defaults,
  filtersOn,
  fitsFilters,
  formats,
  genres,
  groupFor,
  key,
  noFilters,
  normalize,
  playbackOrder,
  searchLibrary,
  seeds,
  Settings,
  Track,
  unique,
  youtubeId,
} from "@/lib/music";
import { importSeeds, playlistId, spotifySession } from "@/lib/spotify";
import { buildDirectory, loadDirectory } from "@/lib/directory";
import { Account } from "./Account";
import Discover from "./Discover";
import { Seed } from "@/lib/recommend";
import { bestMatch } from "@/lib/providers";
import { Provider } from "@/lib/playback";
import { searchOnline, useOnlineSearch } from "./useOnlineSearch";
import { useSpotifyLikes } from "./useSpotifyLikes";
import { coreTitle } from "@/lib/search";
import Art from "./Art";
import Graph from "./Graph";
import TopSongs from "./TopSongs";
import Player, { Selection } from "./Player";
import { Connections, Crate } from "./Panels";
import { Deck, Explorer } from "./Modes";

type Mode = "Discover" | "Constellation" | "Swipe Deck" | "Explorer";
type Panel = "crate" | "settings" | "queue" | "seeds" | "filters" | "search" | "";
type Discovery = { track: Track; neighbors: Track[]; songs: Track[]; extra?: Track[] };
export type Setup = {
  sync?: { url: string; anon: string };
  client: string;
  hasYoutube: boolean;
  hasLastfm: boolean;
};
const initial = defaults.slice(0, 15);
const tabs = [
  { label: "Discover", Icon: Disc3 },
  { label: "Constellation", Icon: Orbit },
  { label: "Swipe Deck", Icon: Layers },
  { label: "Explorer", Icon: Compass },
] as const;
function read<T>(storage: Storage, name: string, fallback: T): T {
  try {
    return JSON.parse(storage.getItem(name) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
function sharedTags(tracks: Track[]) {
  const counts = new Map<string, number>();
  for (const t of tracks) for (const tag of t.tags || []) counts.set(tag, 1 + (counts.get(tag) || 0));
  return Array.from(counts)
    .filter(([, n]) => n > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag]) => tag);
}
export default function Studio(setup: Setup) {
  const [mode, setMode] = useState<Mode>("Discover");
  const [launch, sendSeeds] = useState<Seed[] | null>(null);
  const [revision, restored] = useState(0);
  const [home, goHome] = useState(0);
  const [panel, setPanel] = useState<Panel>("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>({ youtube: "", lastfm: "", spotify: setup.client });
  const [connected, setConnected] = useState(false);
  const [provider, setProvider] = useState<Provider>("youtube");
  function chooseProvider(next: Provider) {
    setProvider(next);
    try {
      localStorage.setItem("offshuffle-provider", JSON.stringify(next));
    } catch {
      /* The choice still applies until reload. */
    }
  }
  // Only the Next.js server can search YouTube without a key.
  const youtubeSearch =
    !!settings.youtube || setup.hasYoutube || process.env.NEXT_PUBLIC_STATIC_SITE !== "true";
  const [crate, setCrate] = useState<Track[]>([]);
  const [history, setHistory] = useState<string[]>(["Tame Impala"]);
  const [nodes, setNodes] = useState(initial);
  const [parents, setParents] = useState<Record<string, string>>({});
  const [showTop, setShowTop] = useState(false);
  const [graphId, setGraphId] = useState(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const [index, setIndex] = useState<Track[]>([]);
  const directory = useMemo(() => buildDirectory(index), [index]);
  useEffect(() => {
    const controller = new AbortController();
    loadDirectory(controller.signal)
      .then(setIndex)
      .catch(() => {
        if (!controller.signal.aborted) setNotice("Expanded catalog unavailable. Using starter tracks.");
      });
    return () => controller.abort();
  }, []);
  const [remote, setRemote] = useState<Track[]>([]);
  const [matches, setMatches] = useState<Track[]>([]);
  const [queue, setQueue] = useState<Track[]>(() => playbackOrder(defaults, ""));
  const [playing, setPlaying] = useState(false);
  const [command, setCommand] = useState(0);
  const [selection, select] = useState<Selection>({ track: defaults[0], start: 0, autoplay: false });
  const [shuffle, setShuffle] = useState(false);
  const [hook, setHook] = useState(true);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [deckFilters, setDeckFilters] = useState(noFilters);
  const [pendingList, setPendingList] = useState("");
  const serial = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const current = selection.track;
  const saved = crate.some((t) => key(t) === key(current));
  const library = useMemo(
    () => unique([...matches, ...directory.tracks, ...remote, ...crate], key),
    [matches, directory, remote, crate],
  );
  const deckSize = useMemo(
    () => library.filter((t) => fitsFilters(t, deckFilters)).length,
    [library, deckFilters],
  );
  const results = useMemo(
    () =>
      search
        ? unique(
            searchLibrary(library, search).map((hit) => hit.track),
            byArtist,
          ).slice(0, 5)
        : [],
    [search, library],
  );
  const sceneMatches = useMemo(() => {
    const query = normalize(search);
    if (query.length < 3) return [];
    return directory.leads.filter(
      (t) => normalize(t.genre) === query || t.tags?.some((tag) => normalize(tag) === query),
    );
  }, [directory, search]);
  function startScene() {
    const picks = sceneMatches
      .map((t) => ({ t, roll: Math.random() }))
      .sort((a, b) => a.roll - b.roll)
      .map((x) => x.t);
    start(playbackOrder(picks, settings.youtube).slice(0, 30));
  }
  const { found, searching: lookingUp } = useOnlineSearch(search, panel === "search");
  const suggestions = useMemo(() => {
    const seen = new Set(results.map(byArtist));
    return {
      artists: found.artists.filter((a) => !seen.has(normalize(a.name))).slice(0, 3),
      songs: found.songs.slice(0, 4).map((t) => directory.byTrack.get(key(t)) || t),
    };
  }, [found, results, directory]);
  useEffect(() => {
    const recent = read<{ time: number; data: Discovery }[]>(localStorage, "offshuffle-scenes-v2", []);
    setRemote(
      recent
        .filter((item) => Date.now() - item.time < 7 * 86400000)
        .flatMap(({ data }) => [...data.songs, ...data.neighbors, ...(data.extra || [])])
        .slice(0, 900),
    );
    localStorage.removeItem("offshuffle-scenes");
    setCrate(read(localStorage, "cd-crate", []));
    setMatches(read(localStorage, "cd-video-matches", []));
    setHistory(read(localStorage, "cd-history", ["Tame Impala"]));
    setSettings(read(sessionStorage, "cd-settings", settings));
    setConnected(!!spotifySession());
    if (read<Provider>(localStorage, "offshuffle-provider", "youtube") === "spotify") setProvider("spotify");
    const callback = new URLSearchParams(location.hash.slice(1));
    if (setup.sync && (callback.has("access_token") || callback.has("error_description"))) {
      setPanel("settings");
      if (callback.has("error_description")) {
        setNotice("This account link is invalid or expired. Request a fresh link.");
        window.history.replaceState({}, "", location.pathname);
      }
    }
    const status = new URLSearchParams(location.search).get("spotify");
    if (status) {
      window.history.replaceState({}, "", location.pathname);
      setNotice(
        status === "connected"
          ? "Spotify connected"
          : "Could not connect Spotify. Check the client ID and redirect URI.",
      );
      setPendingList(sessionStorage.getItem("cd-pending") || "");
      setPanel("settings");
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem("cd-crate", JSON.stringify(crate));
      localStorage.setItem("cd-history", JSON.stringify(history));
      localStorage.setItem("cd-video-matches", JSON.stringify(matches));
      sessionStorage.setItem("cd-settings", JSON.stringify(settings));
    } catch {
      setNotice("Storage unavailable. Changes will only last until reload.");
    }
  }, [ready, crate, history, settings, matches]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 3800);
    return () => clearTimeout(id);
  }, [notice]);
  function save(track: Track, onlyAdd = false) {
    const exists = crate.some((t) => key(t) === key(track));
    if (exists && onlyAdd) return;
    setCrate(exists ? crate.filter((t) => key(t) !== key(track)) : [track, ...crate]);
    setNotice(exists ? "Removed from My Crate" : "Saved to My Crate");
  }
  useSpotifyLikes(connected, playing, (liked) => {
    // Spotify can hold several IDs for one song, so titles count as well.
    const same = (a: Track, b: Track) =>
      (!!a.uri && a.uri === b.uri) ||
      (byArtist(a) === byArtist(b) && normalize(coreTitle(a.title)) === normalize(coreTitle(b.title)));
    const added = liked
      .filter((song, i) => ![...crate, ...liked.slice(0, i)].some((t) => same(t, song)))
      // The version already playing here keeps its video and artwork.
      .map((song) => (same(current, song) ? current : directory.byTrack.get(key(song)) || song));
    if (!added.length) return;
    setCrate((old) => unique([...added, ...old], key));
    setNotice(
      (added.length === 1 ? added[0].title : added.length + " songs") + " saved to My Crate from Spotify",
    );
  });
  function cue(track: Track, autoplay = true, start = 0) {
    const listed = track.format ? undefined : directory.byTrack.get(key(track));
    // Crates saved by older versions lack some identifiers.
    if (listed && !track.linked)
      track = { ...track, video: track.video || listed.video, uri: track.uri || listed.uri };
    const matched = matches.find((item) => key(item) === key(track));
    select({ track: track.linked || !matched ? track : { ...matched, uri: track.uri }, start, autoplay });
  }
  function step(delta: number) {
    const i = queue.findIndex((t) => key(t) === key(current));
    serial.current++;
    setBusy("");
    if (mode === "Swipe Deck" && queue.length < 2) {
      setNotice("No more songs fit these filters. Try widening them.");
      return;
    }
    const move =
      shuffle && delta > 0 ? 1 + Math.floor(Math.random() * Math.max(1, queue.length - 1)) : delta;
    cue(
      queue[(Math.max(i, 0) + move + queue.length) % queue.length],
      true,
      mode === "Swipe Deck" && hook ? 45 : 0,
    );
  }
  function resolved(source: Track, result: Track) {
    if (source === result) return;
    const replace = (list: Track[]) =>
      list.map((t) => (key(t) === key(source) ? { ...t, video: result.video } : t));
    setQueue(replace);
    setCrate(replace);
  }
  function toggleGenre(g: string) {
    setHidden((old) => (old.includes(g) ? old.filter((item) => item !== g) : [...old, g]));
  }
  function start(list: Track[], play = true) {
    serial.current++;
    setBusy("");
    setPanel("");
    setSearch("");
    setNodes(unique(list, byArtist).slice(0, 15));
    setParents({});
    setGraphId((n) => n + 1);
    setHidden([]);
    setMode("Constellation");
    setShowTop(false);
    setQueue([list[0], ...playbackOrder(list.slice(1), settings.youtube)]);
    setHistory([list[0].artist]);
    cue(list[0], play);
  }
  function populate(local: Track, source: Track[], reset: boolean) {
    const additions = unique(source, byArtist).filter((t) => byArtist(t) !== byArtist(local));
    if (reset) {
      start(unique([local, ...additions, ...source], key));
    } else {
      const newNodes = additions.filter((t) => !nodes.some((n) => byArtist(n) === byArtist(t))).slice(0, 4);
      setParents((old) => ({
        ...old,
        ...Object.fromEntries(newNodes.map((t) => [byArtist(t), byArtist(local)])),
      }));
      setNodes((old) => unique([...old, ...newNodes], byArtist));
      setQueue((old) => unique([local, ...source, ...old], key).slice(0, 100));
      cue(local);
      setHistory((h) => [...h, local.artist].slice(-80));
    }
  }
  async function discover(artist: string) {
    const id = normalize(artist);
    const storageKey = "offshuffle-scenes-v2";
    const recent = read<{ id: string; time: number; data: Discovery }[]>(
      localStorage,
      storageKey,
      [],
    ).filter((item) => Date.now() - item.time < 7 * 86400000);
    const saved = recent.find((item) => item.id === id);
    if (saved && !settings.lastfm && Date.now() - saved.time < 3600000) return saved.data;
    try {
      const data = await api<Discovery>("discover", { artist, lastfm: settings.lastfm });
      const listed = data.neighbors.map((n) => directory.byName.get(byArtist(n)));
      // An artist without style labels borrows the ones its neighbors agree on.
      if (!data.track.tags?.length) {
        const tags = sharedTags(listed.flatMap((n) => (n ? [n] : [])));
        const styled = (t: Track) => (t.tags?.length ? t : { ...t, tags, genre: groupFor(tags.join(" ")) });
        data.track = styled(data.track);
        data.songs = data.songs.map(styled);
        data.neighbors = data.neighbors.map((n) => ({ ...n, genre: data.track.genre }));
      }
      const missing = data.neighbors.filter((_, i) => !listed[i]).slice(0, 8);
      data.neighbors = data.neighbors.map((n, i) => ({ ...(listed[i] || n), relation: n.relation }));
      if (missing.length) {
        const { songs } = await api<{ songs: Track[] }>("discover", { neighbors: missing }).catch(() => ({
          songs: [] as Track[],
        }));
        data.extra = songs;
        const playable = new Map(unique(songs, byArtist).map((t) => [byArtist(t), t]));
        data.neighbors = data.neighbors.map((n) => ({ ...(playable.get(byArtist(n)) || n), relation: n.relation }));
      }
      if (data.songs.length || data.neighbors.length) {
        setRemote((old) => unique([...data.songs, ...data.neighbors, ...(data.extra || []), ...old], key).slice(0, 900));
        try {
          localStorage.setItem(
            storageKey,
            JSON.stringify(
              // Read again because lookups for several artists can finish together.
              [
                { id, time: Date.now(), data },
                ...read<typeof recent>(localStorage, storageKey, []).filter((item) => item.id !== id),
              ].slice(0, 25),
            ),
          );
        } catch {
          /* Storage is optional. */
        }
      }
      return data;
    } catch (error) {
      if (saved) return saved.data;
      throw error;
    }
  }
  async function explore(track: Track, reset = false) {
    setPanel("");
    setMode("Constellation");
    setSearch("");
    if (!reset && nodes.length >= 40) reset = true;
    const related = directory.neighbors(track);
    const group = collections.find((c) => c.some((item) => byArtist(item) === byArtist(track)));
    const scene = unique([...(group && group !== defaults ? group : []), ...related], key).map((t) =>
      t.video ? t : directory.byTrack.get(key(t)) || t,
    );
    const initialNodes = reset ? unique([track, ...scene], byArtist).slice(0, 15) : nodes;
    populate(track, scene, reset);
    setShowTop(true);
    const id = ++serial.current;
    setBusy("");
    try {
      const data = await discover(track.artist);
      if (id !== serial.current) return;
      if (!track.linked && track.title.endsWith(" top track") && data.songs.length) {
        track = data.track;
        cue(track);
      }
      setRemote((old) => unique([...data.songs, ...data.neighbors, ...old], key).slice(0, 900));
      const fresh = data.neighbors
        .filter((t) => !initialNodes.some((n) => byArtist(n) === byArtist(t)))
        .slice(0, 5);
      setParents((old) => ({
        ...old,
        ...Object.fromEntries(fresh.map((t) => [byArtist(t), byArtist(track)])),
      }));
      setNodes((old) =>
        unique([...old, ...fresh], byArtist).map((t) =>
          byArtist(t) === byArtist(track)
            ? {
                ...t,
                portrait: t.portrait || data.track.portrait,
                tags: data.track.tags,
                depth: data.track.depth,
              }
            : t,
        ),
      );
      setQueue((old) =>
        unique(
          [
            track,
            ...playbackOrder(
              [...data.songs, ...data.neighbors.filter((t) => t.video), ...old],
              settings.youtube,
            ),
          ],
          key,
        ).slice(0, 100),
      );
    } catch {
      /* The local scene stays interactive when metadata is unavailable. */
    }
  }
  async function importMusic(action: string, url: string) {
    const id = playlistId(url);
    if (action === "tracks" && !id) {
      setNotice("Paste a Spotify playlist URL.");
      return;
    }
    if (!connected) {
      setPendingList(url);
      setPanel("settings");
      return;
    }
    const token = ++serial.current;
    setBusy("Importing Spotify…");
    try {
      const tracks = await importSeeds(action, id);
      if (token !== serial.current) return;
      sessionStorage.removeItem("cd-pending");
      setPendingList("");
      setRemote((old) => unique([...tracks, ...old], key));
      sendSeeds(
        unique(tracks, byArtist)
          .slice(0, 5)
          .map((t) => ({
            track: directory.byTrack.get(key(t)) || directory.byName.get(byArtist(t)) || t,
            song: directory.byTrack.has(key(t)),
          })),
      );
      setMode("Discover");
      setPanel("");
      setNotice("Imported " + tracks.length + " Spotify seeds");
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      if (token === serial.current) setBusy("");
    }
  }
  async function submit(phrase: string) {
    const value = artistQuery(phrase);
    if (!value) return;
    if (playlistId(value)) return importMusic("tracks", value);
    const [match] = searchLibrary(library, value);
    if (match?.rank >= 4) return explore(match.track, true);
    if (value === search.trim() && sceneMatches.length > 1) return startScene();
    setPanel("");
    input.current?.blur();
    const video = youtubeId(value);
    let id = ++serial.current;
    try {
      if (video) {
        const direct: Track = {
          video,
          linked: true,
          artist: "YouTube",
          title: "Linked video",
          cover: "https://i.ytimg.com/vi/" + video + "/hqdefault.jpg",
          year: 0,
          depth: 50,
          genre: genres[1],
        };
        start([direct, ...defaults]);
        id = ++serial.current;
        const info = await api<{ artist: string; title: string }>("youtube", { id: video });
        if (id !== serial.current) return;
        const parts = info.title.split(/\s+[-–—]\s+/);
        const artist = parts.length > 1 ? parts.shift()! : info.artist.replace(/ - Topic$/, "");
        const match = directory.byName.get(normalize(artist));
        const linked = {
          ...direct,
          artist,
          title: parts.join(" - "),
          portrait: match?.portrait,
          genre: match?.genre || direct.genre,
        };
        return explore(linked, true);
      }
      setBusy("Looking up " + value + "…");
      // The words may name a song, or an artist under a slightly different spelling.
      const best = await searchOnline(value).then((result) => bestMatch(value, result), () => undefined);
      if (id !== serial.current) return;
      if (best && "song" in best) return explore(directory.byTrack.get(key(best.song)) || best.song, true);
      const { track, neighbors, songs } = await discover(best?.artist.name || value);
      if (id !== serial.current) return;
      start(unique([track, ...neighbors, ...songs, ...directory.neighbors(track)], key));
      setShowTop(true);
    } catch (e) {
      if (id === serial.current) {
        if (video) setNotice("Playing the link without artist metadata.");
        else if (match) return explore(match.track, true);
        else if (value.includes(" - ")) {
          const [artist, ...title] = value.split(" - ");
          void explore(
            { artist, title: title.join(" - "), cover: cover(5), depth: 50, year: 0, genre: genres[1] },
            true,
          );
        } else setNotice((e as Error).message);
      }
    } finally {
      if (id === serial.current) setBusy("");
    }
  }
  function changeMode(next: Mode) {
    setMode(next);
    setPanel("");
    serial.current++;
    setBusy("");
    if (next === "Swipe Deck" && next !== mode) {
      const fits = fitsFilters(current, deckFilters);
      if (fits) cue(current, true, hook ? 45 : 0);
      if (filtersOn(deckFilters)) deal(deckFilters, skipped, crate, fits);
    }
  }
  /** Lines up the best unseen matches; stays on the current song when `keep` allows it. */
  function deal(filters: DeckFilters, past: string[], likes: Track[], keep: boolean) {
    const score = (t: Track) =>
      likes.reduce(
        (n, s) =>
          n +
          (t.genre === s.genre ? 2 : 0) +
          (s.artist === t.artist ? 3 : 0) +
          (s.tags?.some((tag) => t.tags?.includes(tag)) ? 1 : 0),
        0,
      );
    const stay = keep && fitsFilters(current, filters);
    const liked = new Set(likes.map(key));
    // The catalog is alphabetical, so equal matches need mixing.
    const mixed = library
      .map((t) => ({ t, roll: Math.random() }))
      .sort((a, b) => a.roll - b.roll)
      .map((x) => x.t);
    const pool = unique([...queue, ...mixed], key).filter(
      (t) => fitsFilters(t, filters) && !liked.has(key(t)) && key(t) !== key(current),
    );
    const unseen = pool.filter((t) => !past.includes(key(t)));
    const again = !unseen.length && pool.length > 0;
    const deck = again ? pool : unseen;
    setSkipped(again ? [] : past);
    if (!deck.length) {
      // The old queue would keep playing songs the filters exclude.
      setQueue([current]);
      if (!stay) setNotice("No more songs fit these filters. Try widening them.");
      return;
    }
    if (again && !stay) setNotice("End of deck. Starting another dig.");
    const scores = new Map(deck.map((t) => [t, score(t)]));
    deck.sort((a, b) => scores.get(b)! - scores.get(a)!);
    const ordered = playbackOrder(deck, settings.youtube);
    if (!stay) cue(ordered[0], true, hook ? 45 : 0);
    setQueue((stay ? [current, ...ordered] : ordered).slice(0, 100));
  }
  function swipe(right: boolean) {
    if (right) save(current, true);
    deal(deckFilters, [...skipped, key(current)], right ? [current, ...crate] : crate, false);
  }
  function filterDeck(next: DeckFilters) {
    setDeckFilters(next);
    deal(next, skipped, crate, true);
  }
  useEffect(() => {
    function keys(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!panel) setShowTop(false);
        setPanel("");
        input.current?.blur();
        return;
      }
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.metaKey ||
        event.ctrlKey ||
        panel
      )
        return;
      if (event.key === "/") {
        event.preventDefault();
        input.current?.focus();
      }
      if (
        event.code === "Space" &&
        (mode === "Swipe Deck" || !(event.target instanceof HTMLButtonElement))
      ) {
        event.preventDefault();
        setCommand((n) => n + 1);
      }
      if (mode !== "Swipe Deck" || event.repeat) return;
      if (["l", "L", "ArrowRight"].includes(event.key)) swipe(true);
      if (["j", "J", "ArrowLeft"].includes(event.key)) swipe(false);
      if (event.key === "ArrowUp") void explore(current, true);
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  const modal = panel === "settings" || panel === "queue" || panel === "crate";
  return (
    <main>
      <header>
        <button
          className="brand"
          onClick={() => {
            changeMode("Discover");
            goHome((n) => n + 1);
          }}
          aria-label="OffShuffle home"
        >
          <span className="logo">
            <Disc3 />
            <i />
          </span>
          OffShuffle
        </button>
        <nav>
          {tabs.map(({ label, Icon }) => (
            <button
              key={label}
              aria-pressed={mode === label}
              onClick={() => {
                if (label === "Discover" && mode === label) goHome((n) => n + 1);
                changeMode(label);
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        <div className="actions">
          <button
            className="gear"
            aria-label="Settings and connections"
            onClick={() => setPanel("settings")}
          >
            <Gear />
          </button>
          <button className="primary crateBtn" onClick={() => setPanel("crate")}>
            <Box /> My Crate <b>{crate.length}</b>
          </button>
        </div>
      </header>
      <section
        className={
          "stage " + (mode === "Discover" ? "discoveryStage" : mode === "Constellation" ? "graph" : "alt")
        }
      >
        <Discover
          key={revision}
          saveAll={(list) => {
            setCrate((old) => unique([...list, ...old], key));
            setNotice("Picks saved to My Crate");
          }}
          active={mode === "Discover"}
          library={library}
          abilities={{ youtubeSearch, spotifySearch: connected }}
          ready={index.length > 0}
          {...{ launch, home, crate, playing, current, submit, discover, save }}
          notify={setNotice}
          play={(list) => {
            serial.current++;
            setQueue(list);
            cue(list[0]);
          }}
          graph={(root, list) => {
            start([root, ...list], false);
            setHistory([root.artist]);
          }}
        />
        {mode === "Discover" ? null : mode === "Constellation" ? (
          <>
            <Graph
              key={graphId}
              nodes={nodes}
              parents={parents}
              focus={byArtist(current)}
              playing={playing}
              onSelect={(t) => explore(t)}
              onPlay={() => setCommand((v) => v + 1)}
              hidden={hidden}
              toggleGenre={toggleGenre}
            />
            {showTop && !panel && (
              <TopSongs
                key={byArtist(current)}
                artist={current}
                youtube={settings.youtube}
                serverKey={setup.hasYoutube}
                provider={provider}
                connected={connected}
                crate={crate}
                library={library}
                save={save}
                play={(tracks) => {
                  serial.current++;
                  setBusy("");
                  setQueue(tracks);
                  cue(tracks[0]);
                }}
                onClose={() => setShowTop(false)}
                connect={() => setPanel("settings")}
              />
            )}
            {panel && !modal && <div className="dismiss" onClick={() => setPanel("")} />}
            <div className="toolbar">
              <div className="searchWrap">
                <form
                  className="search floating"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submit(search);
                  }}
                >
                  <Search />
                  <input
                    aria-label="Search artists or paste a link"
                    ref={input}
                    placeholder="Search artist or paste a link…"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPanel("search");
                    }}
                    onFocus={() => setPanel("search")}
                  />
                  {search ? (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        setSearch("");
                        input.current?.focus();
                      }}
                    >
                      <X />
                    </button>
                  ) : (
                    <kbd>/</kbd>
                  )}
                </form>
                {panel === "search" && (
                  <div className="menu searchMenu">
                    <small>
                      {search
                        ? "Results"
                        : directory.leads.length.toLocaleString("en-US") + " artists in the catalog"}
                    </small>
                    {sceneMatches.length > 1 && (
                      <button onClick={startScene}>
                        <Shuffle />
                        <span>
                          Explore {search.trim()}
                          <em>{sceneMatches.length} artists · Shuffle scene</em>
                        </span>
                        <ArrowRight />
                      </button>
                    )}
                    {(search
                      ? results
                      : index.length
                        ? ["Radiohead", "Beyoncé", "Nirvana", "Dave Matthews Band"].flatMap(
                            (name) => directory.byName.get(normalize(name)) || [],
                          )
                        : defaults.slice(1, 5)
                    ).map((t) => (
                      <button key={key(t)} onClick={() => explore(t, true)}>
                        <img
                          src={t.portrait || t.cover}
                          alt=""
                          onError={(e) => {
                            if (e.currentTarget.getAttribute("src") !== t.cover)
                              e.currentTarget.src = t.cover;
                          }}
                        />
                        <span>
                          {t.artist}
                          <em>{t.title}</em>
                        </span>
                        <ArrowRight />
                      </button>
                    ))}
                    {suggestions.artists.map((a) => (
                      <button key={a.name} onClick={() => submit(a.name)}>
                        <img src={a.portrait || cover(6)} alt="" />
                        <span>
                          {a.name}
                          <em>{a.hint && a.hint !== search ? "Artist · " + a.hint : "Artist"}</em>
                        </span>
                        <ArrowRight />
                      </button>
                    ))}
                    {suggestions.songs.map((t) => (
                      <button key={"song" + key(t)} onClick={() => explore(t, true)}>
                        <Art track={t} />
                        <span>
                          {t.title}
                          <em>Song · {t.artist}</em>
                        </span>
                        <ArrowRight />
                      </button>
                    ))}
                    {lookingUp && <p role="status">Searching beyond the catalog…</p>}
                    {search && (
                      <button onClick={() => submit(search)}>
                        <Search /> Search for “{search.slice(0, 36)}”
                      </button>
                    )}
                    {!search && (
                      <p>
                        Try an artist, song or genre like “grunge”. You can also paste a YouTube or Spotify
                        playlist link.
                      </p>
                    )}
                  </div>
                )}
              </div>
              <div className="anchor">
                <button
                  className="floating seedButton"
                  aria-label="Starter seeds"
                  onClick={() => setPanel(panel === "seeds" ? "" : "seeds")}
                >
                  <Sprout />
                  <span>Starter seeds</span>
                  <ChevronDown />
                </button>
                {panel === "seeds" && (
                  <div className="menu seeds">
                    <small>Starter seeds</small>
                    {seeds.map((s, i) => (
                      <button
                        key={s}
                        onClick={() =>
                          start(
                            playbackOrder(
                              collections[i + 1].map((t) => directory.byTrack.get(key(t)) || t),
                              settings.youtube,
                            ),
                          )
                        }
                      >
                        <img src={cover(i + 1)} alt="" />
                        {s}
                        <ArrowRight />
                      </button>
                    ))}
                    <button onClick={() => setPanel("settings")}>
                      <Disc3 />
                      Import from Spotify
                    </button>
                  </div>
                )}
              </div>
              <button
                className="floating topToggle"
                aria-label="Top 5 songs"
                aria-pressed={showTop}
                onClick={() => {
                  setPanel("");
                  setShowTop(!showTop);
                }}
              >
                <ListOrdered />
                <span>Top 5</span>
              </button>
              <button
                className="floating random"
                aria-label="Surprise me"
                onClick={() =>
                  explore(directory.leads[Math.floor(Math.random() * directory.leads.length)], true)
                }
              >
                <Shuffle />
                <span>Surprise me</span>
              </button>
              <div className="anchor">
                <button
                  className="floating filters"
                  aria-label="Filters"
                  onClick={() => setPanel(panel === "filters" ? "" : "filters")}
                >
                  <SlidersHorizontal />
                  <span>Filters</span>
                </button>
                {panel === "filters" && (
                  <div className="menu filtersMenu">
                    <small>Visible genres</small>
                    {genres.map((g, i) => (
                      <button key={g} onClick={() => toggleGenre(g)}>
                        {g}
                        {!hidden.includes(g) && <Check />}
                      </button>
                    ))}
                    <button onClick={() => setHidden([])}>Show all</button>
                    <button onClick={() => changeMode("Explorer")}>
                      Era &amp; format <ArrowRight />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : mode === "Swipe Deck" ? (
          <Deck
            track={current}
            hook={hook}
            onHook={() => {
              setHook(!hook);
              cue(current, true, hook ? 0 : 45);
            }}
            swipe={swipe}
            library={library}
            filters={deckFilters}
            onFilters={filterDeck}
            matching={deckSize}
            explore={() => explore(current, true)}
          />
        ) : (
          <Explorer
            youtubeKey={settings.youtube}
            library={library}
            current={current}
            crate={crate}
            save={save}
            onQueue={(list) => {
              setQueue(list);
              cue(list[0]);
            }}
          />
        )}
        {busy && (
          <div className="busy">
            <LoaderCircle className="spin" />
            {busy}
          </div>
        )}
      </section>
      <Player
        connected={connected}
        provider={provider}
        setProvider={chooseProvider}
        youtubeSearch={youtubeSearch}
        selection={selection}
        playing={playing}
        setPlaying={setPlaying}
        command={command}
        next={step}
        saved={saved}
        youtube={settings.youtube}
        onResolved={resolved}
        onMatch={(video) => {
          const track = { ...current, video, linked: true };
          setMatches((old) => unique([track, ...old], key));
          resolved(current, track);
          select({ ...selection, track, autoplay: true });
          setNotice("YouTube link saved for this track");
        }}
        openConnections={() => setPanel("settings")}
        shuffle={shuffle}
        toggleShuffle={() => setShuffle(!shuffle)}
        save={() => save(queue.find((t) => key(t) === key(current)) || current)}
        queue={() => setPanel("queue")}
      />
      {modal && (
        <div className="overlay" onClick={() => setPanel("")}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="panel-heading"
            onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
                "button:enabled,input:enabled,select:enabled,a[href],summary"
              )).filter((el) => el.getClientRects().length);
              const first = controls[0], last = controls[controls.length - 1];
              if (document.activeElement === (event.shiftKey ? first : last)) {
                event.preventDefault();
                (event.shiftKey ? last : first)?.focus();
              }
            }}
            className={panel === "settings" ? "dialog" : "drawer"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panelTitle">
              <h2 id="panel-heading">
                {panel === "settings" ? "Connections" : panel === "crate" ? "My Crate" : "Play queue"}
              </h2>
              <button autoFocus aria-label="Close" onClick={() => setPanel("")}>
                <X />
              </button>
            </div>
            {panel === "settings" && setup.sync && (
              <Account
                config={setup.sync}
                crate={crate}
                notify={setNotice}
                library={library}
                add={(track) => save(track, true)}
                restore={(tracks, taste, previous) => {
                  setHistory(previous);
                  localStorage.setItem("offshuffle-taste-v1", JSON.stringify(taste));
                  setCrate(tracks);
                  restored((v) => v + 1);
                }}
              />
            )}
            {panel === "settings" ? (
              <Connections
                {...{
                  provider,
                  setProvider: chooseProvider,
                  settings,
                  setup,
                  connected,
                  setConnected,
                  setSettings,
                  importMusic,
                  pendingList,
                  busy,
                  notify: setNotice,
                }}
              />
            ) : (
              <Crate
                tracks={panel === "queue" ? queue : crate}
                isQueue={panel === "queue"}
                {...{ connected, history, save, crate, settings }}
                settingsPanel={() => setPanel("settings")}
                jump={(artist) => {
                  void submit(artist);
                }}
                play={(t) => {
                  if (panel === "crate") setQueue(crate);
                  cue(t);
                  setPanel("");
                }}
                notify={setNotice}
              />
            )}
          </section>
        </div>
      )}
      {notice && (
        <button className="toast" role="status" onClick={() => setNotice("")}>
          {notice}
          <X />
        </button>
      )}
    </main>
  );
}
