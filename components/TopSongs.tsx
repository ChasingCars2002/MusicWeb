import { useEffect, useState } from "react";
import { CheckCircle2, CirclePlus, ListOrdered, LoaderCircle, Play, X } from "lucide-react";
import { api, byArtist, cover, key, normalize, playbackOrder, Track, unique } from "@/lib/music";
import type { RankedSong } from "@/lib/youtube";

type Props = {
  artist: Track;
  youtube: string;
  serverKey: boolean;
  crate: Track[];
  library: Track[];
  onClose: () => void;
  connect: () => void;
  play: (list: Track[]) => void;
  save: (track: Track) => void;
};

export default function TopSongs({
  artist,
  youtube,
  serverKey,
  crate,
  library,
  onClose,
  connect,
  play,
  save,
}: Props) {
  const [songs, setSongs] = useState<RankedSong[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(true);
  const [attempt, retry] = useState(0);
  const enabled = !!youtube || serverKey;
  const name = artist.artist;
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setPending(true);
    setError("");
    setSongs([]);
    api<{ songs: RankedSong[] }>("youtube", { action: "top", artist: name, youtube })
      .then((data) => {
        if (active) setSongs(data.songs);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setPending(false);
      });
    return () => {
      active = false;
    };
  }, [name, enabled, youtube, attempt]);

  const local = playbackOrder(
    unique(
      library.filter(
        (t) => byArtist(t) === byArtist(artist) && !t.format && !t.title.endsWith(" top track"),
      ),
      (t) => normalize(t.title),
    ),
    youtube,
  ).slice(0, 5);
  const ranked = enabled && songs.length > 0;
  const tracks: Track[] = !ranked
    ? local
    : songs.map((s) => ({
        artist: name,
        genre: artist.genre,
        portrait: artist.portrait,
        tags: artist.tags,
        depth: artist.depth,
        title: s.title,
        duration: s.duration,
        video: s.video,
        year: 0,
        linked: true,
        cover: "https://i.ytimg.com/vi/" + s.video + "/mqdefault.jpg",
      }));
  return (
    <aside className="topSongs" aria-label={ranked ? "Most viewed songs" : "Artist tracks"}>
      <div className="apart">
        <small>
          <ListOrdered /> {ranked || (enabled && pending) ? "YouTube top 5" : "Artist tracks"}
        </small>
        <button aria-label="Close top songs" onClick={onClose}>
          <X />
        </button>
      </div>
      <h2>{name}</h2>
      {enabled && pending ? (
        <p role="status">
          <LoaderCircle className="spin" /> Finding most viewed songs…
        </p>
      ) : (
        <>
          {error ? (
            <>
              <p role="alert">{error}</p>
              <div className="apart">
                <button onClick={() => retry((n) => n + 1)}>Retry</button>
                <button onClick={connect}>Connections</button>
              </div>
            </>
          ) : enabled && !songs.length ? (
            <p>No matching music videos found for this artist.</p>
          ) : null}
          {tracks.map((t, i) => {
            const saved = crate.some((s) => key(s) === key(t));
            return (
              <div className="topRow" key={key(t)}>
                <button
                  aria-label={"Play " + t.title}
                  onClick={() => play([...tracks.slice(i), ...tracks.slice(0, i)])}
                >
                  {ranked && <b>{i + 1}</b>}
                  <img
                    alt=""
                    src={t.cover}
                    onError={(e) => {
                      if (e.currentTarget.getAttribute("src") !== cover(6)) e.currentTarget.src = cover(6);
                    }}
                  />
                  <span>
                    {t.title}
                    <em>
                      {ranked
                        ? songs[i].views.toLocaleString("en-US") + " views"
                        : [t.year || "", t.video ? "YouTube" : "Search YouTube"]
                            .filter(Boolean)
                            .join(" · ")}
                    </em>
                  </span>
                  <Play />
                </button>
                <button
                  className={saved ? "on" : ""}
                  aria-label={(saved ? "Remove " : "Save ") + t.title}
                  onClick={() => save(t)}
                >
                  {saved ? <CheckCircle2 /> : <CirclePlus />}
                </button>
              </div>
            );
          })}
          {ranked ? (
            <p>Highest-viewed matching videos, one per song. Views are per video.</p>
          ) : (
            !enabled && (
              <p>
                {!tracks.length && "No catalog tracks yet. "}
                <button onClick={connect}>Connect YouTube</button> for the five most viewed songs.
              </p>
            )
          )}
        </>
      )}
    </aside>
  );
}
