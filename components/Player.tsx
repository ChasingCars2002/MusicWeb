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
  MonitorPlay,
  X,
} from "lucide-react";
import { premiumDevice } from "@/lib/premium";
import { playSpotify } from "@/lib/spotify";
import { cover, resolve, Track, youtubeId, youtubeLink } from "@/lib/music";

export type Selection = { track: Track; start: number; autoplay: boolean };
type Props = {
  artwork: string;
  premium: boolean;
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

let loading: Promise<void> | undefined;
function loadAPI() {
  if (window.YT?.Player) return Promise.resolve();
  if (!loading)
    loading = new Promise<void>((done, reject) => {
      const tag = document.createElement("script");
      const timer = setTimeout(fail, 12000);
      function fail() {
        loading = undefined;
        tag.remove();
        clearTimeout(timer);
        reject(new Error("YouTube is unavailable on this network."));
      }
      Object.assign(window, {
        onYouTubeIframeAPIReady: () => {
          clearTimeout(timer);
          done();
        },
      });
      tag.src = "https://www.youtube.com/iframe_api";
      tag.onerror = fail;
      document.head.append(tag);
    });
  return loading;
}
function clock(s: number) {
  return Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
}
export default function Player({
  artwork,
  premium,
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
  const player = useRef<YT.Player>();
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(72);
  const [video, setVideo] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [loadingTrack, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState("");
  const [retrySearch, setRetrySearch] = useState(false);
  const [resolved, setResolved] = useState(selection.track);
  const generation = useRef(0);
  const last = useRef({ next, repeat, volume, onResolved });
  last.current = { next, repeat, volume, onResolved };
  const { track, start } = selection;
  const spotify = useRef<Spotify.Player>();
  const useSpotify = premium && !track.format && !track.linked;
  function release() {
    spotify.current?.disconnect();
    spotify.current = undefined;
    player.current?.destroy();
    player.current = undefined;
  }
  function stop() {
    generation.current++;
    release();
    host.current?.replaceChildren();
    setPlaying(false);
    setLoading(false);
  }
  async function premiumPlay(from: number, id: number) {
    const active = () => id === generation.current;
    let lastPosition = 0;
    const { player: devicePlayer, device } = await premiumDevice(
      volume,
      (state) => {
        if (!active() || state.loading) return;
        setPlaying(!state.paused);
        setDuration(state.duration / 1000);
        setElapsed(state.position / 1000);
        if (state.paused && state.position === 0 && lastPosition > state.duration - 3000) {
          if (last.current.repeat) void play(0);
          else last.current.next(1);
        }
        lastPosition = state.position;
      },
      (message) => {
        if (active()) {
          stop();
          setError(message);
        }
      },
    );
    if (!active()) {
      devicePlayer.disconnect();
      return;
    }
    spotify.current = devicePlayer;
    await playSpotify(track, device, from, active);
    if (active()) setLoading(false);
  }
  async function play(from: number, searchAgain = retrySearch, failedVideo = resolved.video) {
    stop();
    const id = generation.current;
    setError("");
    setLoading(true);
    setElapsed(from);
    try {
      if (useSpotify) {
        await premiumPlay(from, id);
        return;
      }
      const result = await resolve(
        searchAgain && !track.linked ? { ...track, video: undefined } : track,
        youtube,
        searchAgain ? failedVideo : undefined,
      );
      if (generation.current !== id) return;
      setResolved(result);
      last.current.onResolved(track, result);
      await loadAPI();
      if (generation.current !== id || !host.current) return;
      const target = document.createElement("div");
      host.current.replaceChildren(target);
      const timer = setTimeout(() => fail("Player timed out. Open this track on YouTube."), 14000);
      function fail(message: string) {
        clearTimeout(timer);
        if (generation.current !== id) return;
        stop();
        setError(message);
      }
      player.current = new YT.Player(target, {
        videoId: result.video,
        width: "100%",
        height: "100%",
        playerVars: {
          playsinline: 1,
          autoplay: 1,
          start: Math.floor(from),
          origin: location.origin,
          rel: 0,
        },
        events: {
          onReady: (e) => {
            clearTimeout(timer);
            if (generation.current !== id) return;
            e.target.setVolume(last.current.volume);
            setLoading(false);
            e.target.playVideo();
          },
          onAutoplayBlocked: () => {
            if (id === generation.current) {
              setPlaying(false);
              setLoading(false);
            }
          },
          onStateChange: (e) => {
            if (id !== generation.current) return;
            setPlaying(e.data === 1);
            if (e.data === 0) {
              if (last.current.repeat) {
                e.target.seekTo(0, true);
                e.target.playVideo();
              } else last.current.next(1);
            }
          },
          onError: ({ data }) => {
            if (id !== generation.current) return;
            if (!searchAgain && !track.linked && youtube && [100, 101, 150].includes(data)) {
              clearTimeout(timer);
              setRetrySearch(true);
              void play(from, true, result.video);
              return;
            }
            setRetrySearch(true);
            fail("This video can’t play here. Try YouTube directly.");
          },
        },
      });
    } catch (e) {
      if (id !== generation.current) return;
      stop();
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    setRetrySearch(false);
    setLink("");
    setDuration(track.duration || 0);
    setElapsed(start);
    setResolved(track);
    setError("");
    if (selection.autoplay) void play(start, false);
    else stop();
    return () => {
      generation.current++;
      release();
    };
  }, [selection, useSpotify]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (spotify.current) {
        const device = spotify.current;
        void device
          .getCurrentState()
          .then((state) => {
            if (state && device === spotify.current) {
              setElapsed(state.position / 1000);
              setDuration(state.duration / 1000);
            }
          })
          .catch(() => {});
        return;
      }
      if (!player.current?.getCurrentTime) return;
      setElapsed(player.current.getCurrentTime() || 0);
      const total = player.current.getDuration();
      if (total) setDuration(total);
    }, 350);
    return () => clearInterval(timer);
  }, []);
  function toggle() {
    if (loadingTrack) {
      stop();
      return;
    }
    if (spotify.current) {
      void spotify.current.togglePlay();
      return;
    }
    if (!player.current?.playVideo) {
      void play(elapsed);
      return;
    }
    if (playing) player.current.pauseVideo();
    else player.current.playVideo();
  }
  const previousCommand = useRef(command);
  useEffect(() => {
    if (command !== previousCommand.current) toggle();
    previousCommand.current = command;
  }, [command]);
  function changeVolume(v: number) {
    setVolume(v);
    void spotify.current?.setVolume(v / 100);
    player.current?.setVolume?.(v);
  }
  const showing = (!useSpotify && (player.current || loadingTrack || video)) || error;
  return (
    <>
      <section
        className={"video " + (video ? "big " : "") + (!showing ? "concealed" : "")}
        aria-label="YouTube player"
      >
        <div className="videoHead">
          <a href={youtubeLink(resolved)} target="_blank" rel="noreferrer">
            YouTube <ExternalLink />
          </a>
          <button aria-label={video ? "Compact video" : "Expand video"} onClick={() => setVideo(!video)}>
            {video ? <Minimize2 /> : <Maximize2 />}
          </button>
          <button
            aria-label="Close video and stop"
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
          <div className="videoState">
            <LoaderCircle className="spin" />
            Loading YouTube…
          </div>
        )}
        {error && (
          <div className="videoState">
            {error}
            <a href={youtubeLink(resolved)} target="_blank" rel="noreferrer">
              Open YouTube <ExternalLink />
            </a>
            {!useSpotify && !resolved.video && !youtube ? (
              <button onClick={openConnections}>Connections</button>
            ) : (
              <button onClick={() => play(elapsed)}>Retry</button>
            )}
            {!useSpotify && (!resolved.video || retrySearch) && (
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
          <img src={artwork} alt="" onError={(e) => (e.currentTarget.src = cover(6))} />
          <div>
            <strong>{resolved.title}</strong>
            <span>{track.artist}</span>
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
                void spotify.current?.seek(t * 1000);
                player.current?.seekTo?.(t, true);
              }}
            />
            <span>{duration ? clock(duration) : "–:––"}</span>
          </div>
        </div>
        <div className="extras">
          {useSpotify ? (
            <span className="on">Spotify</span>
          ) : (
            <button
              aria-label="Toggle video"
              className="videoButton"
              aria-pressed={video}
              onClick={() => {
                setVideo(!video);
                if (!showing) toggle();
              }}
            >
              <span className="youtubeLogo">
                <Play fill="white" />
              </span>
              <span>Video</span>
              <MonitorPlay />
            </button>
          )}
          <button aria-label={volume ? "Mute" : "Unmute"} onClick={() => changeVolume(volume ? 0 : 72)}>
            {volume ? <Volume2 /> : <VolumeX />}
          </button>
          <input
            aria-label="Volume"
            type="range"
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
