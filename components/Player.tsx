import { useEffect, useRef, useState } from "react";
import {
  CirclePlus,
  CheckCircle2,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Repeat,
  Shuffle,
  ListMusic,
  Maximize2,
  Minimize2,
  ExternalLink,
  LoaderCircle,
  AudioLines,
  X,
} from "lucide-react";
import {
  Engine,
  Events,
  startPreview,
  startSpotifyEmbed,
  startSpotifyPremium,
  startYouTube,
} from "@/lib/engines";
import { playbackPlan, Provider, Source, sourceName } from "@/lib/playback";
import Art from "./Art";
import { spotifyUri } from "@/lib/spotify";
import { api, openInSpotify, resolve, spotifyLink, Track, youtubeId, youtubeLink } from "@/lib/music";

export type Selection = { track: Track; start: number; autoplay: boolean };
type Props = {
  connected: boolean;
  provider: Provider;
  setProvider: (provider: Provider) => void;
  youtubeSearch: boolean;
  selection: Selection;
  playing: boolean;
  setPlaying: (v: boolean) => void;
  youtube: string;
  saved: boolean;
  save: () => void;
  next: (delta: number) => void;
  queue: () => void;
  shuffle: boolean;
  toggleShuffle: () => void;
  onResolved: (source: Track, result: Track) => void;
  onMatch: (video: string) => void;
  openConnections: () => void;
  command: number;
};

function clock(s: number) {
  return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
}
export default function Player({
  connected,
  provider,
  setProvider,
  youtubeSearch,
  selection,
  playing,
  setPlaying,
  youtube,
  saved,
  save,
  next,
  queue,
  shuffle,
  toggleShuffle,
  onResolved,
  onMatch,
  openConnections,
  command,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine>();
  const [source, setSource] = useState<Source>();
  const [embedded, setEmbedded] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(72);
  const [video, setVideo] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [loadingTrack, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [resolved, setResolved] = useState(selection.track);
  const generation = useRef(0);
  const noPremium = useRef(false);
  const last = useRef({ next, repeat, volume, onResolved });
  last.current = { next, repeat, volume, onResolved };
  const { track, start } = selection;
  function release() {
    engine.current?.destroy();
    engine.current = undefined;
    host.current?.replaceChildren();
  }
  function stop() {
    generation.current++;
    release();
    setPlaying(false);
    setLoading(false);
    setBlocked(false);
    setSource(undefined);
    setEmbedded(false);
  }
  async function openSpotify(from: number, active: () => boolean, on: Events) {
    if (connected && !noPremium.current) {
      try {
        return await startSpotifyPremium(track, from, last.current.volume, active, on);
      } catch (e) {
        if (!active()) throw e;
        // Free accounts and phones cannot use the SDK. The embed still works for them.
        if (/premium|browser|timed out|unavailable\. check/i.test((e as Error).message)) noPremium.current = true;
      }
    }
    const uri = await spotifyUri(track);
    if (!uri) throw new Error("No Spotify match found.");
    if (!active() || !host.current) throw new Error("Cancelled");
    setEmbedded(true);
    return startSpotifyEmbed(host.current, uri, from, active, on);
  }
  async function openYouTube(from: number, active: () => boolean, on: Events, exclude?: string) {
    const result = await resolve(exclude ? { ...track, video: undefined } : track, youtube, exclude);
    if (!active() || !host.current) throw new Error("Cancelled");
    setResolved(result);
    last.current.onResolved(track, result);
    return startYouTube(host.current, result.video!, from, last.current.volume, active, on);
  }
  async function openPreview(active: () => boolean, on: Events) {
    const { url } = await api<{ url: string }>("discover", { artist: track.artist, preview: track.title });
    return startPreview(url, last.current.volume, active, on);
  }
  /** Walks through the playback plan until something starts. */
  async function play(from: number, preferred = provider) {
    stop();
    const id = generation.current;
    setError("");
    setLoading(true);
    setElapsed(from);
    const queue: { source: Source; exclude?: string }[] = playbackPlan(track, preferred, {
      youtubeSearch,
      spotifySearch: connected,
    }).map((source) => ({ source }));
    const problems: string[] = [];
    async function advance() {
      while (id === generation.current) {
        const step = queue.shift();
        if (!step) {
          stop();
          setError(
            problems.find((problem) => !/preview/i.test(problem)) ||
              "No playable version found. Connect Spotify, add a YouTube key, or paste a link below.",
          );
          return;
        }
        // Events from an abandoned source must not touch the one that replaced it.
        let current = true;
        const active = () => current && id === generation.current;
        const guard = <A extends unknown[]>(run: (...args: A) => void) => (...args: A) => {
          if (active()) run(...args);
        };
        const on: Events = {
          playing: guard((value) => {
            setPlaying(value);
            if (value) setBlocked(false);
          }),
          time: guard((position, total) => {
            setElapsed(position);
            if (total) setDuration(total);
          }),
          ended: guard(() => {
            if (last.current.repeat) void play(0, preferred);
            else last.current.next(1);
          }),
          blocked: guard(() => {
            setPlaying(false);
            setLoading(false);
            setBlocked(true);
          }),
          failed: guard((message) => {
            current = false;
            problems.push(message);
            retryVideo(step);
            release();
            setPlaying(false);
            setLoading(true);
            void advance();
          }),
        };
        setSource(step.source);
        setEmbedded(false);
        try {
          const opened =
            step.source === "youtube"
              ? await openYouTube(from, active, on, step.exclude)
              : step.source === "spotify"
                ? await openSpotify(from, active, on)
                : await openPreview(active, on);
          if (!active()) {
            opened.destroy();
            return;
          }
          engine.current = opened;
          setLoading(false);
          return;
        } catch (e) {
          if (!active()) return;
          current = false;
          problems.push((e as Error).message);
          retryVideo(step);
          release();
        }
      }
    }
    // Look for another upload once when the known video refuses to embed.
    function retryVideo(step: { source: Source; exclude?: string }) {
      if (step.source === "youtube" && track.video && !track.linked && !step.exclude && youtubeSearch)
        queue.unshift({ source: "youtube", exclude: track.video });
    }
    await advance();
  }
  useEffect(() => {
    setLink("");
    setDuration(track.duration || 0);
    setElapsed(start);
    setResolved(track);
    setError("");
    if (selection.autoplay) void play(start);
    else stop();
    return () => {
      generation.current++;
      release();
    };
  }, [selection]);
  useEffect(() => {
    noPremium.current = false;
  }, [connected]);
  function toggle() {
    if (loadingTrack) stop();
    else if (!engine.current) void play(elapsed);
    else if (playing) engine.current.pause();
    else engine.current.play();
  }
  function choose(next: Provider) {
    if (next === provider && (!source || source === next)) return;
    setProvider(next);
    if (engine.current || loadingTrack || error) void play(source === "preview" ? 0 : elapsed, next);
  }
  const previousCommand = useRef(command);
  useEffect(() => {
    if (command !== previousCommand.current) toggle();
    previousCommand.current = command;
  }, [command]);
  function changeVolume(v: number) {
    setVolume(v);
    engine.current?.volume?.(v);
  }
  const visual = source === "youtube" || embedded;
  const outside = (source || provider) === "spotify" ? spotifyLink(track) : undefined;
  const place = outside ? "Spotify" : "YouTube";
  const fixedVolume = embedded;
  const showing = visual || error || (loadingTrack && source !== "preview");
  return (
    <>
      <section
        className={
          "video " +
          (video && !embedded ? "big " : "") +
          (embedded ? "embedded " : "") +
          (!showing ? "concealed" : "")
        }
        aria-label={place + " player"}
      >
        <div className="videoHead">
          <a href={outside || youtubeLink(resolved)} target="_blank" rel="noreferrer">
            {place} <ExternalLink />
          </a>
          {!embedded && (
            <button aria-label={video ? "Compact video" : "Expand video"} onClick={() => setVideo(!video)}>
              {video ? <Minimize2 /> : <Maximize2 />}
            </button>
          )}
          <button
            aria-label="Close player and stop"
            onClick={() => {
              stop();
              setVideo(false);
              setError("");
            }}
          >
            <X />
          </button>
        </div>
        <div ref={host} className="iframeHost" />
        {loadingTrack && (
          <div className="videoState" role="status">
            <LoaderCircle className="spin" />
            Loading {source ? sourceName[source] : "player"}…
          </div>
        )}
        {blocked && !error && (
          <p className="tapHint" role="status">
            Press play in the {place} player to start.
          </p>
        )}
        {error && (
          <div className="videoState" role="alert">
            {error}
            <a href={outside || youtubeLink(resolved)} target="_blank" rel="noreferrer">
              Open {place} <ExternalLink />
            </a>
            <button onClick={() => play(elapsed)}>Retry</button>
            <button onClick={openConnections}>Connections</button>
            {!track.linked && (
              <form
                className="videoMatch"
                onSubmit={(event) => {
                  event.preventDefault();
                  const id = youtubeId(link.trim());
                  if (id) onMatch(id);
                }}
              >
                <input
                  value={link}
                  onChange={(event) => setLink(event.target.value)}
                  aria-label="YouTube link for this track"
                  placeholder="Paste a YouTube link"
                />
                <button disabled={!youtubeId(link.trim())}>Save &amp; play</button>
              </form>
            )}
          </div>
        )}
      </section>
      <footer className="player">
        <div className="identity">
          <Art track={track} />
          <div>
            <strong>{resolved.title}</strong>
            <span>
              {track.artist}
              {source && !loadingTrack && source !== provider && (
                <em className="fallback"> · {source === "preview" ? "30-sec preview" : "on " + sourceName[source]}</em>
              )}
            </span>
            {source === "preview" && !loadingTrack && (
              <a
                className="fullSong"
                href={openInSpotify(track)}
                target="_blank"
                rel="noreferrer"
                onClick={() => engine.current?.pause()}
              >
                Open in Spotify <ExternalLink />
              </a>
            )}
          </div>
          <button
            aria-label={saved ? "Remove from crate" : "Save to crate"}
            onClick={save}
            className={saved ? "on" : ""}
          >
            {saved ? <CheckCircle2 /> : <CirclePlus />}
          </button>
        </div>
        <div className="transport">
          <div className="controls">
            <button
              className="secondaryControl"
              aria-label="Shuffle"
              aria-pressed={shuffle}
              onClick={toggleShuffle}
            >
              <Shuffle />
            </button>
            <button aria-label="Previous track" onClick={() => next(-1)}>
              <SkipBack fill="currentColor" />
            </button>
            <button
              className="primaryPlay"
              aria-label={loadingTrack ? "Cancel playback" : playing ? "Pause" : "Play"}
              onClick={toggle}
            >
              {loadingTrack ? (
                <LoaderCircle className="spin" />
              ) : playing ? (
                <Pause fill="currentColor" />
              ) : (
                <Play fill="currentColor" />
              )}
            </button>
            <button aria-label="Next track" onClick={() => next(1)}>
              <SkipForward fill="currentColor" />
            </button>
            <button
              className="secondaryControl"
              aria-label="Repeat track"
              aria-pressed={repeat}
              onClick={() => setRepeat(!repeat)}
            >
              <Repeat />
            </button>
          </div>
          <div className="progress">
            <span>{clock(elapsed)}</span>
            <input
              type="range"
              aria-label="Seek"
              max={duration || 1}
              value={Math.min(duration, elapsed)}
              disabled={!duration}
              style={{ backgroundSize: (duration ? (elapsed / duration) * 100 : 0) + "% 100%" }}
              onChange={(e) => {
                const t = +e.target.value;
                setElapsed(t);
                engine.current?.seek(t);
              }}
            />
            <span>{duration ? clock(duration) : "–:––"}</span>
          </div>
        </div>
        <div className="extras">
          <div className="sources" role="group" aria-label="Play with">
            {(["youtube", "spotify"] as const).map((name) => (
              <button
                key={name}
                aria-pressed={provider === name}
                aria-label={"Play with " + sourceName[name]}
                title={"Play with " + sourceName[name]}
                onClick={() => choose(name)}
              >
                {name === "youtube" ? (
                  <span className="youtubeLogo">
                    <Play fill="white" />
                  </span>
                ) : (
                  <span className="spotifyLogo">
                    <AudioLines />
                  </span>
                )}
                <span className="sourceLabel">{sourceName[name]}</span>
              </button>
            ))}
          </div>
          <button
            className="volumeControl"
            disabled={fixedVolume}
            title={fixedVolume ? "Spotify’s embedded player uses your device volume" : undefined}
            aria-label={volume ? "Mute" : "Unmute"}
            onClick={() => changeVolume(volume ? 0 : 72)}>
            {volume ? <Volume2 /> : <VolumeX />}
          </button>
          <input
            aria-label="Volume"
            type="range"
            disabled={fixedVolume}
            value={volume}
            style={{ backgroundSize: volume + "% 100%" }}
            onChange={(e) => changeVolume(+e.target.value)}
          />
          <button aria-label="Open queue" onClick={queue}>
            <ListMusic />
          </button>
        </div>
      </footer>
    </>
  );
}
