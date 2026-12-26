import { useState } from "react";
import { ArrowRight, Box, Check, Copy, Disc3, Download, ExternalLink, Music2, Play } from "lucide-react";
import { resolve, Settings, Track, youtubeLink } from "@/lib/music";
import { connect, disconnect, exportSpotify, Playlist, playlists, redirectUrl } from "@/lib/spotify";
import { Provider, sourceName } from "@/lib/playback";
import type { Setup } from "./Studio";
import { Rows } from "./Modes";

type ConnectionProps = {
  provider: Provider;
  setProvider: (provider: Provider) => void;
  settings: Settings;
  setup: Setup;
  connected: boolean;
  setConnected: (value: boolean) => void;
  setSettings: (s: Settings) => void;
  importMusic: (action: string, url: string) => void;
  pendingList: string;
  busy: string;
  notify: (s: string) => void;
};
export function Connections({
  provider,
  setProvider,
  settings,
  setup,
  connected,
  setConnected,
  setSettings,
  importMusic,
  pendingList,
  busy,
  notify,
}: ConnectionProps) {
  const [url, setUrl] = useState(pendingList);
  function field(id: keyof Settings, example: string) {
    return (
      <input
        aria-label={id === "spotify" ? "Spotify client ID" : id + " API key"}
        type={id === "spotify" ? "text" : "password"}
        autoComplete="off"
        value={settings[id]}
        placeholder={example}
        onChange={(e) => setSettings({ ...settings, [id]: e.target.value.trim() })}
      />
    );
  }
  return (
    <div className="connections">
      <p>Optional keys are kept in this tab’s session. You can dig without an account.</p>
      <h3>
        <Play />
        Play songs with
      </h3>
      <div className="tags" role="group" aria-label="Preferred player">
        {(["youtube", "spotify"] as const).map((name) => (
          <button
            key={name}
            className="chip"
            aria-pressed={provider === name}
            onClick={() => setProvider(name)}
          >
            {sourceName[name]}
          </button>
        ))}
      </div>
      <p>
        If a song isn’t available on your choice, OffShuffle tries the other service, then a 30-second
        preview. Spotify plays full songs when you’re signed in to Spotify in this browser, and previews
        otherwise.
      </p>
      <h3>
        <Disc3 />
        Spotify {connected && <Check />}
      </h3>
      {connected ? (
        <div className="exportButtons">
          <button disabled={!!busy} onClick={() => importMusic("top", "")}>
            Top artists
          </button>
          <button disabled={!!busy} onClick={() => importMusic("saved", "")}>
            Saved tracks
          </button>
          <input placeholder="Spotify playlist URL" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button disabled={!!busy || !url} onClick={() => importMusic("tracks", url)}>
            Import playlist
          </button>
          <button
            onClick={() => {
              disconnect();
              setConnected(false);
            }}
          >
            Disconnect
          </button>
          <p>
            Premium accounts get full songs with volume and seek controls. Free accounts play through
            Spotify’s embedded player.
          </p>
          <p>Songs you like on Spotify while this tab is open are added to My Crate.</p>
          {busy && <p>{busy}</p>}
        </div>
      ) : (
        <>
          <p>
            Optional. Connect to import your music, export crates, find any song on Spotify and use Premium
            playback. Register this exact redirect URI in the{" "}
            <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
              Spotify dashboard
            </a>
            . Use HTTPS or 127.0.0.1 for local development.
          </p>
          <code>{redirectUrl()}</code>
          <button onClick={async () => {
            try {
              await navigator.clipboard.writeText(redirectUrl());
              notify("Spotify redirect URI copied");
            } catch { notify("Select and copy the redirect URI above."); }
          }}>Copy redirect URI</button>
          {field("spotify", "Spotify client ID")}
          <button
            className="primary"
            disabled={!settings.spotify}
            onClick={async () => {
              sessionStorage.setItem("cd-pending", url);
              try {
                await connect(settings.spotify);
              } catch (e) {
                notify((e as Error).message);
              }
            }}
          >
            Connect Spotify <ArrowRight />
          </button>
        </>
      )}
      <h3>
        <Play />
        YouTube
      </h3>
      <p>
        Full tracks use YouTube embeds. Add a{" "}
        <a
          target="_blank"
          rel="noreferrer"
          href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
        >
          YouTube Data API v3
        </a>{" "}
        key{" "}
        {process.env.NEXT_PUBLIC_STATIC_SITE === "true"
          ? "for top songs by views and in-app search. Direct links and built-in videos work without a key."
          : "for top songs by views and more reliable search."}
      </p>
      {field("youtube", setup.hasYoutube ? "Server key configured" : "YouTube API key (optional)")}
      <h3>
        <Music2 />
        Last.fm
      </h3>
      <p>
        Add a{" "}
        <a target="_blank" rel="noreferrer" href="https://www.last.fm/api/account/create">
          Last.fm key
        </a>{" "}
        for similar artists and listener-based obscurity scores.
      </p>
      {field("lastfm", setup.hasLastfm ? "Server key configured" : "Last.fm API key (optional)")}
      <p>Changes save automatically for this session.</p>
    </div>
  );
}

type CrateProps = {
  tracks: Track[];
  isQueue: boolean;
  connected: boolean;
  history: string[];
  crate: Track[];
  settings: Settings;
  settingsPanel: () => void;
  jump: (artist: string) => void;
  save: (t: Track) => void;
  play: (t: Track) => void;
  notify: (s: string) => void;
};
function download(tracks: Track[], markdown: boolean) {
  const quote = (v: string) => '"' + (/^[=+@\-\t\r]/.test(v) ? "'" : "") + v.replaceAll('"', '""') + '"';
  const text = markdown
    ? "# My Crate\n\n" +
      tracks
        .map(
          (t) => "- [" + (t.artist + " — " + t.title).replace(/[\[\]]/g, "") + "](" + youtubeLink(t) + ")",
        )
        .join("\n")
    : "Artist,Title,Year,Genre,Format,YouTube\r\n" +
      tracks
        .map((t) =>
          [t.artist, t.title, String(t.year || ""), t.genre, t.format || "Studio", youtubeLink(t)]
            .map(quote)
            .join(","),
        )
        .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], { type: markdown ? "text/markdown" : "text/csv;charset=utf-8" }),
  );
  a.download = "OffShuffle." + (markdown ? "md" : "csv");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function Crate({
  tracks,
  isQueue,
  connected,
  history,
  crate,
  settings,
  settingsPanel,
  jump,
  save,
  play,
  notify,
}: CrateProps) {
  const [busy, setBusy] = useState("");
  const [options, setOptions] = useState<Playlist[]>([]);
  const [dest, setDest] = useState("");
  const [name, setName] = useState("My Crate");
  const [playlist, setPlaylist] = useState("");
  const [links, setLinks] = useState("");
  const [ytQueue, setYTQueue] = useState("");
  const [showSpotify, setShowSpotify] = useState(false);
  async function youtube() {
    setBusy("Resolving YouTube links…");
    const items: Track[] = [];
    for (let i = 0; i < tracks.length; i += 3) {
      const chunk = tracks.slice(i, i + 3);
      items.push(...(await Promise.all(chunk.map((t) => resolve(t, settings.youtube).catch(() => t)))));
    }
    const result = items.map(youtubeLink).join("\n");
    setLinks(result);
    const ids = items.map((t) => t.video).filter(Boolean);
    if (ids.length) setYTQueue("https://www.youtube.com/watch_videos?video_ids=" + ids.join(","));
    try {
      await navigator.clipboard.writeText(result);
      notify(
        ids.length === items.length
          ? "Copied YouTube links"
          : "Copied links with " + (items.length - ids.length) + " YouTube searches",
      );
    } catch {
      notify("Select and copy the links below.");
    }
    setBusy("");
  }
  async function spotify() {
    if (!connected) {
      settingsPanel();
      return;
    }
    if (!showSpotify) {
      setShowSpotify(true);
      try {
        setOptions(await playlists());
      } catch (e) {
        notify((e as Error).message);
      }
      return;
    }
    if (!dest && !name.trim()) return notify("Enter a playlist name.");
    setPlaylist("");
    setBusy("Matching tracks on Spotify…");
    try {
      const result = await exportSpotify(tracks, dest, name.trim(), (done) => setBusy("Matching " + done + " of " + tracks.length + " tracks…"));
      setPlaylist("https://open.spotify.com/playlist/" + result.id);
      notify("Exported " + result.count + " of " + tracks.length + " tracks");
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      {!isQueue && (
        <>
          <small>Dig history</small>
          <div className="history">
            {history.slice(-8).map((artist, i) => (
              <button key={i} onClick={() => jump(artist)}>
                {i > 0 && <ArrowRight />}
                {artist}
              </button>
            ))}
          </div>
        </>
      )}
      {tracks.length ? (
        <>
          <div className="apart">
            <small>{tracks.length} tracks</small>
            <button className="primary" onClick={() => play(tracks[0])}>
              <Play fill="currentColor" />
              Play all
            </button>
          </div>
          <Rows {...{ tracks, crate, save, play }} />
          {!isQueue && (
            <div className="exports">
              <h3>Export crate</h3>
              {showSpotify && (
                <>
                  <select aria-label="Destination" value={dest} onChange={(e) => setDest(e.target.value)}>
                    <option value="">New private playlist</option>
                    {options.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  {!dest && (
                    <input
                      aria-label="Playlist name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  )}
                </>
              )}
              <div className="exportButtons">
                <button disabled={!!busy} onClick={spotify}>
                  <Disc3 />
                  {!connected
                    ? "Connect Spotify"
                    : showSpotify
                      ? dest
                        ? "Add to playlist"
                        : "Create playlist"
                      : "Spotify playlist"}
                </button>
                <button disabled={!!busy} onClick={youtube}>
                  <Copy />
                  Copy YouTube links
                </button>
                <button onClick={() => download(tracks, true)}>
                  <Download />
                  Markdown
                </button>
                <button onClick={() => download(tracks, false)}>
                  <Download />
                  CSV
                </button>
              </div>
              {busy && <p>{busy}</p>}
              {playlist && (
                <a href={playlist} target="_blank" rel="noreferrer">
                  Open Spotify playlist <ExternalLink />
                </a>
              )}
              {ytQueue && (
                <a href={ytQueue} target="_blank" rel="noreferrer">
                  Open resolved queue on YouTube <ExternalLink />
                </a>
              )}
              {links && (
                <textarea
                  aria-label="YouTube links"
                  readOnly
                  onClick={(e) => e.currentTarget.select()}
                  value={links}
                />
              )}
            </div>
          )}
        </>
      ) : (
        <div className="empty center">
          <Box />
          <h2>Your crate is empty</h2>
          <p>Save a track in the player or swipe right in the deck.</p>
        </div>
      )}
    </>
  );
}
