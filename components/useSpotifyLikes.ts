import { useEffect, useRef } from "react";
import { Track } from "@/lib/music";
import { likedSongs } from "@/lib/spotify";

/**
 * Reports songs liked on Spotify while this tab is connected. Spotify sends no
 * event for a like, and its embedded player hides clicks from this page, so the
 * newest likes are read when the listener returns and once a minute during playback.
 */
export function useSpotifyLikes(connected: boolean, playing: boolean, onLiked: (tracks: Track[]) => void) {
  const report = useRef(onLiked);
  report.current = onLiked;
  const check = useRef<() => void>(() => {});
  useEffect(() => {
    if (!connected) return;
    // Likes from before connecting stay out. "Saved tracks" in Connections imports those.
    let latest: number | undefined;
    const connectedAt = Date.now();
    let first = true;
    let checked = 0;
    let busy = false;
    let live = true;
    const run = async () => {
      // The first list sets the starting point by Spotify's clock. If that check fails or
      // waits for a hidden tab, connection time stands in so later likes are not lost.
      const starting = first;
      first = false;
      if (busy || document.hidden || Date.now() - checked < 5000) return;
      busy = true;
      try {
        const songs = await likedSongs();
        if (!live) return;
        const newest = Math.max(0, ...songs.map((song) => song.added));
        const since = latest ?? (starting ? newest : connectedAt);
        latest = Math.max(since, newest);
        const fresh = songs.filter((song) => song.added > since);
        if (fresh.length) report.current(fresh.map((song) => song.track));
      } catch {
        /* The next check tries again. */
      } finally {
        busy = false;
        checked = Date.now();
      }
    };
    check.current = run;
    void run();
    window.addEventListener("focus", run);
    document.addEventListener("visibilitychange", run);
    return () => {
      live = false;
      check.current = () => {};
      window.removeEventListener("focus", run);
      document.removeEventListener("visibilitychange", run);
    };
  }, [connected]);
  useEffect(() => {
    if (!connected || !playing) return;
    const id = setInterval(() => check.current(), 60000);
    return () => clearInterval(id);
  }, [connected, playing]);
}
