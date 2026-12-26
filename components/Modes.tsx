import { useMemo, useState, useRef } from "react";
import { Check, CirclePlus, Orbit, Play, Plus, Shuffle, SlidersHorizontal, X } from "lucide-react";
import Art from "./Art";
import {
  DeckFilters,
  Track,
  byArtist,
  color,
  decade,
  depthBands,
  filtersOn,
  formats,
  genres,
  key,
  noFilters,
  playbackOrder,
  unique,
} from "@/lib/music";

function EraSelect({
  library,
  value,
  onChange,
}: {
  library: Track[];
  value: number;
  onChange: (era: number) => void;
}) {
  const eras = useMemo(() => {
    const found = new Set(library.map(decade));
    return [2020, 2010, 2000, 1990, 1980, 1970, 1960].filter((y) => found.has(y));
  }, [library]);
  return (
    <select value={value} onChange={(e) => onChange(+e.target.value)} aria-label="Era">
      <option value={0}>All decades</option>
      {eras.map((y) => (
        <option key={y} value={y}>
          {y}s
        </option>
      ))}
    </select>
  );
}
function GenreChips({ value, onChange }: { value: string[]; onChange: (genres: string[]) => void }) {
  return (
    <div className="tags">
      {genres.map((g) => (
        <button
          key={g}
          className="chip"
          aria-pressed={value.includes(g)}
          onClick={() => onChange(value.includes(g) ? value.filter((x) => x !== g) : [...value, g])}
        >
          {g}
        </button>
      ))}
    </div>
  );
}

export function Deck({
  track,
  hook,
  onHook,
  swipe,
  explore,
  library,
  filters,
  onFilters,
  matching,
}: {
  library: Track[];
  filters: DeckFilters;
  onFilters: (next: DeckFilters) => void;
  matching: number;
  track: Track;
  hook: boolean;
  onHook: () => void;
  swipe: (yes: boolean) => void;
  explore: () => void;
}) {
  const start = useRef(0);
  const [dx, setDx] = useState(0);
  const [open, setOpen] = useState(false);
  const active = filtersOn(filters);
  return (
    <div className="deckLayout">
      <aside className={"filterBox deckFilters" + (open ? " open" : "")} aria-label="Deck filters">
        <div className="apart">
          <h2>Filters</h2>
          <button className="closeFilters" aria-label="Close filters" onClick={() => setOpen(false)}>
            <X />
          </button>
        </div>
        <small>Era</small>
        <EraSelect library={library} value={filters.era} onChange={(era) => onFilters({ ...filters, era })} />
        <small>Obscurity</small>
        <div className="tags">
          {depthBands.map(({ label }) => (
            <button
              key={label}
              className="chip"
              aria-pressed={filters.band === label}
              onClick={() => onFilters({ ...filters, band: filters.band === label ? "" : label })}
            >
              {label}
            </button>
          ))}
        </div>
        <small>Genres</small>
        <GenreChips value={filters.genres} onChange={(genres) => onFilters({ ...filters, genres })} />
        <div className="apart deckCount">
          <span role="status">
            {matching ? matching.toLocaleString() + (matching === 1 ? " song" : " songs") : "No songs fit"}
          </span>
          <button className="muted" disabled={!active} onClick={() => onFilters(noFilters)}>
            Reset filters
          </button>
        </div>
      </aside>
      <div className="deck center">
        <div className="deckHead">
          <h2>Swipe Deck</h2>
          <button className="chip openFilters" aria-expanded={open} onClick={() => setOpen(!open)}>
            <SlidersHorizontal />
            Filters{active ? " · " + active : ""}
          </button>
          <button className="chip" aria-pressed={hook} onClick={onHook}>
            {hook ? "Hook · 0:45" : "Intro · 0:00"}
          </button>
        </div>
        <div className="pile">
          <div
            key={key(track)}
            className="card"
            style={{ transform: "translateX(" + dx + "px) rotate(" + dx / 24 + "deg)" }}
            onPointerDown={(e) => {
              start.current = e.clientX;
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) setDx(e.clientX - start.current);
            }}
            onPointerUp={(e) => {
              const delta = e.clientX - start.current;
              if (Math.abs(delta) > 65) swipe(delta > 0);
              setDx(0);
            }}
            onPointerCancel={() => setDx(0)}
          >
            <Art track={track} />
            <h2>{track.title}</h2>
            <p>
              {track.artist} {track.year ? " · " + track.year : ""}
            </p>
            <div className="tags">
              <span style={{ color: color(track) }}>{track.genre}</span>
              {track.tags?.slice(0, 1).map((t) => <span key={t}>{t}</span>)}
              <span>{track.depth}% obscure</span>
            </div>
            {Math.abs(dx) > 40 && <strong className="decision">{dx > 0 ? "Save" : "Skip"}</strong>}
          </div>
        </div>
        <div className="deckActions">
          <button onClick={() => swipe(false)}>
            <X />
            Skip <kbd>J</kbd>
          </button>
          <button aria-label="Explore artist" onClick={explore}>
            <Orbit />
            Explore <kbd>↑</kbd>
          </button>
          <button className="primary" onClick={() => swipe(true)}>
            <Plus />
            Save <kbd>L</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
export function Rows({
  tracks,
  crate,
  play,
  save,
  current,
}: {
  tracks: Track[];
  crate: Track[];
  play: (t: Track, i: number) => void;
  save: (t: Track) => void;
  current?: Track;
}) {
  return (
    <div className="rows">
      {tracks.map((t, i) => {
        const exists = crate.some((s) => key(s) === key(t));
        return (
          <div key={key(t) + i} className="row">
            <button onClick={() => play(t, i)} className={current && key(t) === key(current) ? "on" : ""}>
              <Art track={t} />
              <span>
                {t.title}
                <em>
                  {t.artist}
                  {t.year ? " · " + t.year : ""}
                </em>
              </span>
              <Play />
            </button>
            <button
              aria-label={(exists ? "Remove " : "Save ") + t.title}
              className={exists ? "on" : ""}
              onClick={() => save(t)}
            >
              {exists ? <Check /> : <CirclePlus />}
            </button>
          </div>
        );
      })}
    </div>
  );
}
export function Explorer({
  library,
  youtubeKey,
  current,
  crate,
  save,
  onQueue,
}: {
  library: Track[];
  youtubeKey: string;
  current: Track;
  crate: Track[];
  save: (t: Track) => void;
  onQueue: (list: Track[]) => void;
}) {
  const [era, setEra] = useState(0);
  const [format, setFormat] = useState(formats[0]);
  const [depth, setDepth] = useState(45);
  const [tags, setTags] = useState<string[]>([]);
  const [roll, setRoll] = useState(0);
  const tracks = useMemo(() => {
    const pool = library.filter(
      (s) => (!era || decade(s) === era) && (!tags.length || tags.includes(s.genre)),
    );
    const rank = (t: Track) => Math.abs(t.depth - depth) + (roll ? Math.random() * 50 : 0);
    const sorted = pool
      .map((t) => ({ t, n: rank(t) }))
      .sort((a, b) => a.n - b.n)
      .map((x) => x.t);
    if (format === formats[0]) {
      const ordered = playbackOrder(sorted, youtubeKey);
      return unique([...unique(ordered, byArtist), ...ordered], key).slice(0, 15);
    }
    return unique(sorted, byArtist)
      .slice(0, 15)
      .map((t) => ({
        ...t,
        format,
        video: undefined,
        duration: undefined,
        title: format === formats[1] ? "Live session" : "Full album / mix",
      }));
  }, [library, era, depth, tags, roll, format, youtubeKey]);
  return (
    <div className="explorer">
      <div className="filterBox">
        <h1>Explorer</h1>
        <small>Era</small>
        <EraSelect library={library} value={era} onChange={setEra} />
        <div className="apart">
          <small>Mainstream</small>
          <small>Deep cuts</small>
        </div>
        <input
          aria-label="Obscurity"
          type="range"
          value={depth}
          style={{ backgroundSize: depth + "% 100%" }}
          onChange={(e) => setDepth(+e.target.value)}
        />
        <small>Format</small>
        <div className="tags">
          {formats.map((f) => (
            <button key={f} className="chip" aria-pressed={format === f} onClick={() => setFormat(f)}>
              {f}
            </button>
          ))}
        </div>
        <small>Genres</small>
        <GenreChips value={tags} onChange={setTags} />
        <button
          className="muted"
          onClick={() => {
            setEra(0);
            setTags([]);
            setDepth(45);
            setFormat(formats[0]);
            setRoll(0);
          }}
        >
          Reset filters
        </button>
      </div>
      <div className="matches">
        <div className="apart">
          <h2>
            {tracks.length} {tracks.length === 1 ? "track" : "tracks"}
          </h2>
          <button aria-label="Reshuffle matches" onClick={() => setRoll(roll + 1)}>
            <Shuffle />
          </button>
          <button className="primary" disabled={!tracks.length} onClick={() => onQueue(tracks)}>
            <Play fill="currentColor" />
            Play queue
          </button>
        </div>
        {tracks.length < 15 && <p>Widen your filters for a full 15-track queue.</p>}
        <Rows
          {...{ crate, current, save, tracks }}
          play={(_, i) => onQueue([...tracks.slice(i), ...tracks.slice(0, i)])}
        />
      </div>
    </div>
  );
}
