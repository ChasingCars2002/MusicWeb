import { useState, useEffect, useMemo, useRef } from "react";
import {
  ArrowRight,
  ArrowLeft,
  Search,
  X,
  Play,
  Orbit,
  Shuffle,
  Heart,
  SkipForward,
  Share2,
  Radio,
  RefreshCw,
  AudioLines,
  Headphones,
} from "lucide-react";
import {
  Track,
  byArtist,
  key,
  normalize,
  unique,
  cover,
  collections,
  artistQuery,
  youtubeId,
  youtubeLink,
  spotifyLink,
  api,
} from "@/lib/music";
import { playlistId } from "@/lib/spotify";
import {
  Seed,
  Feedback,
  emptyFeedback,
  findSeeds,
  recommend,
  traits,
  modes,
  PickSong,
} from "@/lib/recommend";

type Session = { sources: Seed[]; picks: PickSong[]; mode: number; trait: string };
type Props = {
  saveAll: (tracks: Track[]) => void;
  library: Track[];
  ready: boolean;
  crate: Track[];
  current: Track;
  playing: boolean;
  launch: Seed[] | null;
  home: number;
  play: (tracks: Track[]) => void;
  save: (track: Track) => void;
  graph: (root: Track, picks: Track[]) => void;
  submit: (value: string) => void;
  discover: (name: string) => Promise<{ track: Track; neighbors: Track[] }>;
  notify: (s: string) => void;
  active: boolean;
};
const titles = ["Boom bap", "Indie funk", "Electronic", "Classic psych", "Acoustic rock", "Alt pop"];
const captions = [
  "A Tribe Called Quest",
  "Jungle",
  "Bonobo",
  "Pink Floyd",
  "Dave Matthews Band",
  "Remi Wolf",
];
const images = [1, 2, 3, 4, 5, 6];
const label = (s: Seed) => (s.song ? s.track.title : s.track.artist);
const storage = "offshuffle-taste-v1";
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}
const named = (pool: Track[], name: string) => pool.find((t) => byArtist(t) === normalize(name));
function artwork(t: Track, i: number) {
  return t.video ? "https://i.ytimg.com/vi/" + t.video + "/hqdefault.jpg" : t.cover || cover(i);
}
export default function Discover({
  saveAll,
  library,
  ready,
  crate,
  current,
  playing,
  launch,
  home,
  play,
  save,
  graph,
  submit,
  discover,
  notify,
  active,
}: Props) {
  const [session, set] = useState<Session | null>(null);
  const [stack, trail] = useState<Session[]>([]);
  const [miss, setMiss] = useState("");
  const [query, type] = useState("");
  const [open, toggle] = useState(false);
  const [taste, tune] = useState<Feedback>(emptyFeedback);
  const [history, remember] = useState<Seed[]>([]);
  const [busy, wait] = useState(false);
  const [cursor, move] = useState(0);
  const [remote, setRemote] = useState<string[]>([]);
  const [relations, connect] = useState<Record<string, string[]>>({});
  const input = useRef<HTMLInputElement>(null),
    page = useRef<HTMLDivElement>(null),
    generation = useRef(0);
  const pool = useMemo(
    () => library.filter((t) => !t.format && !t.title.endsWith(" top track")),
    [library],
  );
  const phrase = query.trim().match(/^(?:something |songs? |music )?like (.+?)(?: but (?:more )?(.+))?$/i);
  const text = phrase?.[1] || query;
  const modifiers: Record<string, string> = {
    funky: "Funky grooves",
    acoustic: "Acoustic",
    danceable: "Danceable",
    energetic: "High energy",
    mellow: "Low energy",
    instrumental: "Instrumental",
    psychedelic: "neo-psychedelic",
  };
  const focus = phrase?.[2] ? modifiers[phrase[2].toLowerCase()] || phrase[2].toLowerCase() : "";
  const hits = useMemo(
    () => (query.trim() && !/https?:|spotify:/i.test(query) ? findSeeds(pool, text) : []),
    [query, text, pool],
  );
  const sources = session?.sources || [];
  const picks = session?.picks || [];
  const options = unique(
    [
      session?.trait || "",
      ...sources.flatMap((s) =>
        traits(s.track).filter(
          (g) =>
            s.song || !["High energy", "Low energy", "Danceable", "Acoustic", "Instrumental"].includes(g),
        ),
      ),
      "Acoustic",
      "High energy",
      "Danceable",
    ].filter(Boolean),
    (x) => normalize(x).replace(/s$/, ""),
  ).slice(0, 8);
  function persist(f: Feedback) {
    tune(f);
    try {
      localStorage.setItem(storage, JSON.stringify(f));
    } catch {
      notify("Preferences only available for this session.");
    }
  }
  // Record a listen only after continuous playback. Keep the latest feedback
  // when the listener rates another song during this interval.
  const latestTaste = useRef(taste);
  latestTaste.current = taste;
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      const f = latestTaste.current;
      persist({ ...f, recent: unique([key(current), ...f.recent], (id) => id).slice(0, 300) });
    }, 20000);
    return () => clearTimeout(timer);
  }, [playing, current]);
  function close() {
    generation.current++;
    wait(false);
    setMiss("");
    type("");
    toggle(false);
    move(0);
  }
  function show(s: Session | null) {
    close();
    set(s);
    page.current?.closest(".stage")?.scrollTo(0, 0);
  }
  function reset() {
    show(null);
    trail([]);
  }
  function run(
    next: Seed[],
    mode = session?.mode ?? 1,
    trait = "",
    f = taste,
    related = relations,
    keep = false,
    salt = 0,
  ) {
    if (!next.length) {
      reset();
      return;
    }
    if (session && !keep) trail([...stack.slice(-14), session]);
    const feedback = { ...f, liked: unique([...crate.map(key), ...f.liked], (s) => s) };
    const choices = recommend(pool, { seeds: next, mode, trait, feedback, related, salt });
    if (trait && !choices.some((p) => traits(p.track).includes(trait)))
      notify("No close matches for this quality. Showing related picks.");
    show({ sources: next, mode, trait, picks: choices });
    const updated = unique([...next, ...history], (s) => key(s.track) + s.song).slice(0, 15);
    remember(updated);
    try {
      localStorage.setItem("offshuffle-recent", JSON.stringify(updated));
    } catch {}
  }
  function choose(s: Seed) {
    const next = unique([...sources, s], (item) => byArtist(item.track));
    if (next.length === sources.length) {
      notify("That artist is already in your mix.");
      return;
    }
    run(next.slice(0, 5), session?.mode ?? 1, focus);
  }
  useEffect(() => {
    tune(read(storage, emptyFeedback));
    remember(read("offshuffle-recent", []));
  }, []);
  useEffect(() => {
    if (home) reset();
  }, [home]);
  useEffect(() => {
    if (launch?.length) run(launch, 1);
  }, [launch]);
  const shared = useRef(false);
  useEffect(() => {
    if (!ready || shared.current) return;
    shared.current = true;
    const params = new URLSearchParams(location.hash.slice(1));
    const list = params
      .getAll("seed")
      .slice(0, 5)
      .flatMap((id) => {
        const track = pool.find((t) => key(t) === id.slice(1));
        return track ? [{ track, song: id[0] === "s" }] : [];
      });
    if (list.length) {
      const level = Math.min(3, Math.max(0, parseInt(params.get("level") || "1") || 0));
      const tag = (params.get("trait") || "").slice(0, 80);
      const tracks = params
        .getAll("pick")
        .slice(0, 5)
        .flatMap((id) => pool.find((t) => key(t) === id) || []);
      if (tracks.length) {
        show({
          sources: list,
          mode: level,
          trait: tag,
          picks: unique(tracks, byArtist).map((track) => ({ track, reason: "Shared selection" })),
        });
      } else run(list, level, tag, read(storage, emptyFeedback));
    }
  }, [ready]);
  useEffect(() => {
    if (!active) return;
    function keys(e: KeyboardEvent) {
      if (
        e.key === "/" &&
        !(e.target instanceof HTMLInputElement) &&
        !document.querySelector("[role=dialog]")
      ) {
        e.preventDefault();
        input.current?.focus();
      }
      if (e.key === "Escape") {
        close();
        input.current?.blur();
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [active]);
  useEffect(() => {
    setRemote([]);
    move(hits.length ? 0 : -1);
    if (
      phrase ||
      query.trim().length < 3 ||
      !open ||
      hits.some((h) => byArtist(h.track) === normalize(artistQuery(query))) ||
      /https?:|spotify:/i.test(query)
    )
      return;
    let live = true;
    const timer = setTimeout(
      () =>
        api<{ artists: string[] }>("discover", { artist: query, suggest: true })
          .then((data) => {
            if (live)
              setRemote(
                data.artists
                  .filter((n) => !hits.some((h) => byArtist(h.track) === normalize(n)))
                  .slice(0, 2),
              );
          })
          .catch(() => {}),
      550,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, open, hits]);
  async function lookup(value: string) {
    if (!value.trim() || busy) return;
    if (playlistId(value) || youtubeId(value)) {
      close();
      submit(value);
      return;
    }
    setMiss("");
    const id = ++generation.current;
    wait(true);
    toggle(false);
    try {
      const { track, neighbors } = await discover(artistQuery(value));
      if (id !== generation.current) return;
      const links = { ...relations, [byArtist(track)]: neighbors.map(byArtist) };
      connect(links);
      run(
        unique([...sources, { track, song: false }], (s) => byArtist(s.track)),
        session?.mode ?? 1,
        "",
        taste,
        links,
      );
    } catch {
      if (id === generation.current) setMiss(value);
    } finally {
      if (id === generation.current) wait(false);
    }
  }
  function react(p: PickSong, action: "known" | "blocked" | "recent" | "liked") {
    if (!session) return;
    const value = action === "blocked" ? byArtist(p.track) : key(p.track);
    const f = { ...taste, [action]: unique([value, ...taste[action]], (v) => v).slice(0, 300) };
    if (action === "recent") {
      f.skippedArtists = unique([byArtist(p.track), ...(taste.skippedArtists || [])], (id) => id).slice(0, 12);
    }
    if (action === "liked") f.skippedArtists = taste.skippedArtists?.filter((id) => id !== byArtist(p.track));
    persist(f);
    if (action === "liked") {
      run([{ track: p.track, song: true }], session.mode, "", f);
      return;
    }
    const rest = picks.filter((x) => x !== p);
    const batch = recommend(pool, {
      seeds: sources,
      trait: session.trait,
      mode: session.mode,
      related: relations,
      feedback: {
        ...f,
        liked: [...f.liked, ...crate.map(key)],
        blocked: [...f.blocked, ...rest.map((x) => byArtist(x.track))],
        recent: [...f.recent, ...rest.map((x) => key(x.track))],
      },
    });
    const replacement = batch.find(
      (x) => !rest.some((y) => x.track.video && x.track.video === y.track.video),
    );
    set({ ...session, picks: picks.flatMap((x) => (x === p ? (replacement ? [replacement] : []) : [x])) });
    notify(
      action === "blocked"
        ? "Artist hidden from future picks"
        : action === "known"
          ? "Marked as familiar"
          : "Skipped",
    );
  }
  async function share(exact = false) {
    const params = new URLSearchParams();
    for (const s of sources) params.append("seed", (s.song ? "s" : "a") + key(s.track));
    if (exact) for (const p of picks) params.append("pick", key(p.track));
    params.set("level", String(session?.mode));
    params.set("trait", session?.trait || "");
    const url = location.origin + location.pathname + "#" + params;
    try {
      await navigator.clipboard.writeText(url);
      notify(
        exact
          ? "Mix link copied. Friends can swap picks and share it back."
          : "Discovery starting point copied",
      );
    } catch {
      window.prompt("Copy this link", url);
    }
  }
  function startDay() {
    const base = unique([...crate, ...history.map((h) => h.track)], byArtist).slice(0, 3);
    const day = Math.floor(Date.now() / 86400000);
    run(
      (base.length ? base : [collections[0][day % 15]]).map((track) => ({ track, song: true })),
      1,
      "",
      taste,
      relations,
      false,
      day,
    );
  }
  const find = (
    <div
      className="finder"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (hits[cursor]) choose(hits[cursor]);
          else void lookup(remote[cursor - hits.length] || text);
        }}
      >
        <Search />
        <input
          aria-label="Search an artist or song"
          ref={input}
          placeholder={session ? "Add another favorite…" : "Search an artist, song or playlist link"}
          value={query}
          onChange={(e) => {
            generation.current++;
            wait(false);
            setMiss("");
            type(e.target.value);
            toggle(true);
          }}
          onFocus={() => toggle(true)}
          onKeyDown={(e) => {
            if (["ArrowUp", "ArrowDown"].includes(e.key)) {
              e.preventDefault();
              const count = hits.length + remote.length;
              if (count) {
                const start = cursor < 0 && e.key === "ArrowUp" ? 0 : cursor;
                move((start + (e.key === "ArrowUp" ? -1 : 1) + count) % count);
              }
              toggle(true);
            }
          }}
        />
        {query && (
          <button type="button" aria-label="Clear" onClick={close}>
            <X />
          </button>
        )}
        <button
          className="go"
          aria-label="Find recommendations"
          disabled={busy}
          onClick={() => {
            if (!query) input.current?.focus();
          }}
        >
          {busy ? <RefreshCw className="spin" /> : <ArrowRight />}
        </button>
      </form>
      {miss && !open && (
        <p role="status" className="lookupMiss">
          Couldn’t verify “{miss.slice(0, 60)}”. Try the artist’s full name or another song.
          {" "}<a href={"https://open.spotify.com/search/" + encodeURIComponent(miss)}
            target="_blank" rel="noreferrer">Check Spotify ↗</a>
        </p>
      )}
      {open && query.trim() && (
        <div className="menu lookup">
          {hits.map((s, i) => (
            <button
              className={i === cursor ? "highlight" : ""}
              key={key(s.track) + s.song}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(s)}
            >
              <img alt="" src={artwork(s.track, i)} onError={(e) => (e.currentTarget.src = cover(i))} />
              <span>
                {label(s)}
                <em>{s.song ? s.track.artist : "Artist"}</em>
              </span>
              <ArrowRight />
            </button>
          ))}
          {remote.map((n, i) => (
            <button
              key={n}
              className={i + hits.length === cursor ? "highlight" : ""}
              onClick={() => lookup(n)}
            >
              {n}
              <em>MusicBrainz</em>
            </button>
          ))}
          <button onClick={() => lookup(text)}>
            <Search />
            Search online for “{text.slice(0, 28)}”
          </button>
        </div>
      )}
    </div>
  );
  return (
    <div ref={page} hidden={!active} className="discover">
      {!session ? (
        <>
          <div className="intro">
            <div className="introCopy">
              <small>
                <AudioLines /> Music discovery
              </small>
              <h1>
                Find your next
                <br />
                <span>favorite song.</span>
              </h1>
              <p>Start with music you love. Get five songs to explore.</p>
              {find}
              <div className="try">
                <span>Try</span>
                {["Tame Impala", "Remi Wolf", "Dave Matthews Band"].map((name) => (
                  <button key={name} onClick={() => choose({ track: named(pool, name)!, song: false })}>
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <div className="vinylArt" aria-hidden="true">
              <div className="disc">
                <i />
              </div>
              <div className="sleeve">
                <img src={cover(6)} alt="" />
              </div>
              <b>✦</b>
              <b>✧</b>
              <b>✦</b>
            </div>
          </div>
          <div className="apart startHead">
            <h2>Start with a sound</h2>
            <button
              onClick={() => {
                const eligible = pool.filter((t) => t.video && traits(t).length);
                choose({ track: eligible[Math.floor(Math.random() * eligible.length)], song: true });
              }}
            >
              <Shuffle /> Surprise me
            </button>
          </div>
          <div className="sounds">
            {titles.map((name, i) => (
              <button
                key={name}
                onClick={() =>
                  choose({ track: named(pool, captions[i]) || collections[i + 1][0], song: false })
                }
              >
                <img src={cover(images[i])} alt="" />
                <span>{name}</span>
                <ArrowRight />
              </button>
            ))}
          </div>
          <div className="recents">
            <button onClick={startDay}>
              <Radio />
              Daily mix
            </button>
            {history.length > 0 && <small>Recently explored</small>}
            {history.slice(0, 4).map((s) => (
              <button key={key(s.track) + s.song} onClick={() => choose(s)}>
                {label(s)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="apart resultTop">
            <button
              onClick={() => {
                show(stack.at(-1) || null);
                trail(stack.slice(0, -1));
              }}
            >
              <ArrowLeft /> {stack.length ? "Back" : "Discover"}
            </button>
            <div className="shareActions">
              <button onClick={() => share()}>
                <Share2 /> Share seeds
              </button>
              <button onClick={() => share(true)}>Share mix</button>
            </div>
          </div>
          {stack.length > 0 && (
            <div className="trail">
              {stack.map((step, i) => (
                <button
                  key={i}
                  onClick={() => {
                    show(step);
                    trail(stack.slice(0, i));
                  }}
                >
                  {label(step.sources[0])} <ArrowRight />
                </button>
              ))}
              <span>{label(sources[0])}</span>
            </div>
          )}
          <div className="resultGrid">
            <div className="controlsBox">
              <small>
                <Headphones /> Inspired by
              </small>
              {sources.map((s) => (
                <div className="source" key={key(s.track)}>
                  <span>
                    {label(s)}
                    {s.song && <em>{s.track.artist}</em>}
                  </span>
                  <button
                    aria-label={"Remove seed " + label(s)}
                    onClick={() => run(sources.filter((v) => s !== v))}
                  >
                    <X />
                  </button>
                </div>
              ))}
              {sources.map(({ track }) => {
                const spotify = spotifyLink(track);
                if (!spotify) return null;
                return (
                  <a className="seedLink" key={key(track)} target="_blank" rel="noreferrer"
                    href={spotify}>
                    Open {track.title} on Spotify ↗
                  </a>
                );
              })}
              {sources.length < 5 && find}
              {!!options.length && (
                <>
                  <small>What do you like?</small>
                  <div className="choices">
                    {options.map((o) => (
                      <button
                        key={o}
                        aria-pressed={o === session.trait}
                        onClick={() =>
                          run(sources, session.mode, o === session.trait ? "" : o, taste, relations, true)
                        }
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <small>Discovery style</small>
              <div className="choices">
                {modes.map((m, i) => (
                  <button
                    key={m}
                    aria-pressed={session.mode === i}
                    onClick={() => run(sources, i, session.trait, taste, relations, true)}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <button
                className="mapLink"
                onClick={() =>
                  graph(
                    sources[0].track,
                    picks.map((p) => ({ ...p.track, relation: p.reason })),
                  )
                }
              >
                <Orbit /> View constellation
              </button>
            </div>
            <div className="pickList">
              <div className="apart">
                <h1>Your picks</h1>
                <button
                  disabled={!picks.length}
                  className="primary"
                  onClick={() => play(picks.map((p) => p.track))}
                >
                  <Play /> Play all
                </button>
              </div>
              {picks.map((p, i) => {
                const t = p.track,
                  saved = crate.some((c) => key(c) === key(t));
                return (
                  <div className="pick" key={key(t)}>
                    <button
                      className="pickArt"
                      aria-label={"Play " + t.title}
                      onClick={() => play([...picks.slice(i), ...picks.slice(0, i)].map((p) => p.track))}
                    >
                      <img src={artwork(t, i)} alt="" onError={(e) => (e.currentTarget.src = cover(i))} />
                      {playing && key(current) === key(t) ? <AudioLines /> : <Play />}
                    </button>
                    <div className="pickInfo">
                      <button onClick={() => play([t])}>{t.title}</button>
                      <em>
                        {t.artist} ·{" "}
                        {t.depth >= 60 ? "Deep cut" : t.depth >= 35 ? "Off the radar" : "Popular"}
                        {spotifyLink(t) && <> · <a href={spotifyLink(t)} target="_blank" rel="noreferrer">Spotify ↗</a></>}
                        {!t.video && <> · <a href={youtubeLink(t)} target="_blank" rel="noreferrer">Search YouTube ↗</a></>}
                      </em>
                      <p>{p.reason}</p>
                      <div className="rate">
                        <button onClick={() => react(p, "liked")}>More like this</button>
                        <button onClick={() => react(p, "known")}>Already know it</button>
                        <button onClick={() => react(p, "blocked")} title="Hide this artist">
                          Not for me
                        </button>
                      </div>
                    </div>
                    <div className="pickActions">
                      <button
                        aria-label={(saved ? "Unsave " : "Save ") + t.title}
                        className={saved ? "on" : ""}
                        onClick={() => save(t)}
                      >
                        <Heart fill={saved ? "currentColor" : "none"} />
                      </button>
                      <button aria-label={"Skip " + t.title} onClick={() => react(p, "recent")}>
                        <SkipForward />
                      </button>
                    </div>
                  </div>
                );
              })}
              {picks.length < 5 && (
                <p role="status">{!picks.length && sources.every(({ track }) => track.genre === "Other" && !track.tags?.length)
                  ? "Too little style information for a reliable match. Add another artist with a similar sound."
                  : "Only " + picks.length + " matches left. Try another favorite or reset your feedback."}</p>
              )}
              <div className="apart batch">
                <button disabled={!picks.length} onClick={() => saveAll(picks.map((p) => p.track))}>
                  <Heart /> Save all
                </button>
                <button
                  onClick={() => {
                    persist(emptyFeedback);
                    run(sources, session.mode, session.trait, emptyFeedback, relations, true);
                  }}
                >
                  Reset feedback
                </button>
                <button
                  onClick={() => {
                    const f = {
                      ...taste,
                      recent: [...picks.map((p) => key(p.track)), ...taste.recent].slice(0, 300),
                    };
                    persist(f);
                    run(sources, session.mode, session.trait, f, relations, true);
                  }}
                >
                  <RefreshCw /> New picks
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
