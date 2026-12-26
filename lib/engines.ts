import { premiumDevice } from "./premium";
import { playSpotify } from "./spotify";
import type { Track } from "./music";

/** One playing source. The player only ever talks to this interface. */
export type Engine = {
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  /** Missing when the service keeps volume to itself. */
  volume?: (level: number) => void;
  destroy: () => void;
};
export type Events = {
  playing: (value: boolean) => void;
  time: (position: number, duration: number) => void;
  ended: () => void;
  /** The browser wants a tap inside the player before audio may start. */
  blocked: () => void;
  failed: (message: string) => void;
};

/** Loads a script that announces itself through a global callback. A failed load can be retried. */
function script(src: string, callback: string, message: string) {
  let loading: Promise<any> | undefined;
  return () =>
    (loading ??= new Promise((resolve, reject) => {
      const tag = document.createElement("script");
      const timer = setTimeout(fail, 12000);
      function fail() {
        loading = undefined;
        clearTimeout(timer);
        tag.remove();
        reject(new Error(message));
      }
      (window as any)[callback] = (value: unknown) => {
        clearTimeout(timer);
        resolve(value);
      };
      tag.src = src;
      tag.onerror = fail;
      document.head.append(tag);
    }));
}
const youtubeAPI = script(
  "https://www.youtube.com/iframe_api",
  "onYouTubeIframeAPIReady",
  "YouTube is unavailable on this network.",
);
const spotifyAPI = script(
  "https://open.spotify.com/embed/iframe-api/v1",
  "onSpotifyIframeApiReady",
  "Spotify is unavailable on this network.",
);

export async function startYouTube(
  host: HTMLElement,
  video: string,
  from: number,
  level: number,
  active: () => boolean,
  on: Events,
): Promise<Engine> {
  await youtubeAPI();
  // Another player may own the host by now.
  if (!active()) throw new Error("Cancelled");
  const target = document.createElement("div");
  host.replaceChildren(target);
  return new Promise((resolve, reject) => {
    let ready = false;
    let clock: ReturnType<typeof setInterval>;
    const timer = setTimeout(() => stop("YouTube took too long to respond."), 14000);
    function stop(message: string) {
      clearTimeout(timer);
      if (ready) on.failed(message);
      else {
        player.destroy?.();
        reject(new Error(message));
      }
    }
    const player = new YT.Player(target, {
      videoId: video,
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
        onReady: () => {
          clearTimeout(timer);
          ready = true;
          player.setVolume(level);
          player.playVideo();
          clock = setInterval(() => on.time(player.getCurrentTime?.() || 0, player.getDuration?.() || 0), 350);
          resolve({
            play: () => player.playVideo(),
            pause: () => player.pauseVideo(),
            seek: (seconds) => player.seekTo(seconds, true),
            volume: (value) => player.setVolume(value),
            destroy: () => {
              clearInterval(clock);
              player.destroy();
            },
          });
        },
        onAutoplayBlocked: () => on.blocked(),
        onStateChange: ({ data }) => {
          // Buffering is not a pause. Reporting it would flicker the controls.
          if (data !== 3) on.playing(data === 1);
          if (data === 0) on.ended();
        },
        onError: () => stop("This video can’t play here."),
      },
    });
  });
}

type EmbedState = { isPaused: boolean; isBuffering: boolean; position: number; duration: number };
type EmbedController = {
  addListener: (event: string, run: (e: { data: EmbedState }) => void) => void;
  play: () => void;
  pause: () => void;
  resume: () => void;
  seek: (seconds: number) => void;
  destroy: () => void;
};
type EmbedAPI = {
  createController: (
    target: HTMLElement,
    options: { uri: string; width: string; height: string },
    ready: (controller: EmbedController) => void,
  ) => void;
};
/**
 * Spotify's public embed. It needs no app registration: listeners signed in to
 * Spotify in this browser hear full songs, and others hear a preview.
 */
export async function startSpotifyEmbed(
  host: HTMLElement,
  uri: string,
  from: number,
  active: () => boolean,
  on: Events,
): Promise<Engine> {
  const api: EmbedAPI = await spotifyAPI();
  if (!active()) throw new Error("Cancelled");
  const target = document.createElement("div");
  host.replaceChildren(target);
  return new Promise((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error("Spotify took too long to respond."));
    }, 12000);
    api.createController(target, { uri, width: "100%", height: "152" }, (controller) => {
      let started = false;
      let finished = false;
      let furthest = 0;
      let hint: ReturnType<typeof setTimeout>;
      controller.addListener("ready", () => {
        clearTimeout(timer);
        if (expired || !active()) {
          controller.destroy();
          return reject(new Error("Cancelled"));
        }
        controller.play();
        hint = setTimeout(() => {
          if (!started) on.blocked();
        }, 4000);
        resolve({
          play: () => (started ? controller.resume() : controller.play()),
          pause: () => controller.pause(),
          seek: (seconds) => controller.seek(seconds),
          destroy: () => {
            finished = true;
            clearTimeout(hint);
            controller.destroy();
          },
        });
      });
      controller.addListener("playback_update", ({ data }) => {
        if (finished) return;
        const position = data.position / 1000;
        const duration = data.duration / 1000;
        // Early updates arrive before the song has loaded, with a zero duration.
        if (!data.isPaused && !data.isBuffering && duration && !started) {
          started = true;
          clearTimeout(hint);
          if (from > 0 && from < duration - 5) controller.seek(from);
        }
        if (!started) return;
        // The embed has no "ended" event. It pauses at the end or rewinds to zero.
        if (data.isPaused && duration && furthest > duration - 2 && (position === 0 || position > duration - 1)) {
          finished = true;
          on.playing(false);
          on.ended();
          return;
        }
        furthest = position;
        on.playing(!data.isPaused);
        on.time(position, duration);
      });
    });
  });
}

/** Full control through the Web Playback SDK, for connected Premium accounts. */
export async function startSpotifyPremium(
  track: Track,
  from: number,
  level: number,
  active: () => boolean,
  on: Events,
): Promise<Engine> {
  let last = 0;
  let finished = false;
  const { player, device } = await premiumDevice(
    level,
    (state) => {
      if (state.loading || finished) return;
      on.playing(!state.paused);
      on.time(state.position / 1000, state.duration / 1000);
      if (state.paused && state.position === 0 && last > state.duration - 3000) {
        finished = true;
        on.ended();
      }
      last = state.position;
    },
    on.failed,
  );
  try {
    await playSpotify(track, device, from, active);
  } catch (error) {
    player.disconnect();
    throw error;
  }
  const clock = setInterval(() => {
    player
      .getCurrentState()
      .then((state) => {
        if (!state || finished) return;
        last = Math.max(last, state.paused ? 0 : state.position);
        on.time(state.position / 1000, state.duration / 1000);
      })
      .catch(() => {});
  }, 500);
  return {
    play: () => void player.resume(),
    pause: () => void player.pause(),
    seek: (seconds) => {
      last = 0;
      void player.seek(seconds * 1000);
    },
    volume: (value) => void player.setVolume(value / 100),
    destroy: () => {
      finished = true;
      clearInterval(clock);
      player.disconnect();
    },
  };
}

export function startPreview(url: string, level: number, active: () => boolean, on: Events): Promise<Engine> {
  const audio = new Audio(url);
  audio.volume = level / 100;
  const engine: Engine = {
    play: () => void audio.play().catch(() => on.blocked()),
    pause: () => audio.pause(),
    seek: (seconds) => (audio.currentTime = seconds),
    volume: (value) => (audio.volume = value / 100),
    destroy: () => {
      audio.oncanplay = audio.onerror = audio.onpause = audio.onended = null;
      audio.pause();
      audio.removeAttribute("src");
    },
  };
  return new Promise((resolve, reject) => {
    const abandon = (message: string) => {
      clearTimeout(timer);
      engine.destroy();
      reject(new Error(message));
    };
    const timer = setTimeout(() => abandon("The preview took too long to load."), 10000);
    audio.oncanplay = () => {
      if (!active()) return abandon("Cancelled");
      clearTimeout(timer);
      audio.oncanplay = null;
      audio.onplay = () => on.playing(true);
      audio.onpause = () => on.playing(false);
      audio.ontimeupdate = () => on.time(audio.currentTime, audio.duration || 0);
      audio.onended = () => on.ended();
      audio.onerror = () => on.failed("The preview stopped loading.");
      engine.play();
      resolve(engine);
    };
    audio.onerror = () => abandon("The preview could not load.");
  });
}
