import { accessToken } from "./spotify";

let sdk: Promise<void> | undefined;
function loadSDK() {
  if (window.Spotify?.Player) return Promise.resolve();
  if (!sdk)
    sdk = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      const timeout = setTimeout(fail, 12000);
      function fail() {
        clearTimeout(timeout);
        sdk = undefined;
        script.remove();
        reject(new Error("Spotify playback is unavailable. Check your connection."));
      }
      window.onSpotifyWebPlaybackSDKReady = () => {
        clearTimeout(timeout);
        resolve();
      };
      script.onerror = fail;
      script.src = "https://sdk.scdn.co/spotify-player.js";
      document.head.append(script);
    });
  return sdk;
}
export async function premiumDevice(
  volume: number,
  update: (state: Spotify.PlaybackState) => void,
  fail: (message: string) => void,
) {
  await loadSDK();
  return new Promise<{ device: string; player: Spotify.Player }>((resolve, reject) => {
    const player = new Spotify.Player({
      name: "CrateDigger",
      volume: volume / 100,
      getOAuthToken: (cb) => {
        accessToken()
          .then(cb)
          .catch(() => error("Reconnect Spotify to play."));
      },
    });
    let ready = false;
    const timer = setTimeout(() => error("Spotify player timed out."), 15000);
    function error(message: string) {
      clearTimeout(timer);
      if (ready) fail(message);
      else {
        player.disconnect();
        reject(new Error(message));
      }
    }
    player.addListener("ready", ({ device_id }) => {
      clearTimeout(timer);
      ready = true;
      resolve({ device: device_id, player });
    });
    player.addListener("player_state_changed", (state) => {
      if (state) update(state);
    });
    player.addListener("account_error", () => error("Spotify Premium is required for this player."));
    player.addListener("authentication_error", () => error("Reconnect Spotify to use playback."));
    player.addListener("initialization_error", () => error("This browser cannot play Spotify."));
    player.addListener("playback_error", () => error("Track unavailable on Spotify."));
    player
      .connect()
      .then((ok) => {
        if (!ok) error("Unable to start Spotify.");
      })
      .catch(() => error("Spotify connection failed."));
  });
}
