import { useEffect, useRef, useState } from "react";
import { api, cover, spotifyLink, Track } from "@/lib/music";

// Remembered per page view. Failures are kept too, so a missing cover is not requested again.
const found = new Map<string, Promise<string | undefined>>();
function lookup(track: Track) {
  const link = spotifyLink(track);
  const id = link || track.artist + "::" + track.title;
  let art = found.get(id);
  if (!art) {
    const search = () =>
      api<{ cover?: string }>("discover", { artist: track.artist, artwork: track.title }).then((r) => r.cover);
    art = (
      link
        ? fetch("https://open.spotify.com/oembed?url=" + encodeURIComponent(link), {
            signal: AbortSignal.timeout(6000),
          })
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error("No artwork"))))
            .then((data): string | undefined => data.thumbnail_url)
            .catch(search)
        : search()
    ).catch(() => undefined);
    found.set(id, art);
  }
  return art;
}
const generic = (src?: string) => !src || /(^|\/)cover-\d\.webp$/.test(src);

/** Cover image that finds real artwork once visible when the catalog only has a placeholder. */
export default function Art({ track, src, fallback = 6 }: { track: Track; src?: string; fallback?: number }) {
  const image = src || track.cover;
  const [real, setReal] = useState<{ track: Track; url: string }>();
  const element = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!generic(image) || track.format || track.title.endsWith(" top track") || !element.current) return;
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void lookup(track).then((url) => {
        if (active && url) setReal({ track, url });
      });
    });
    observer.observe(element.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [track, image]);
  return (
    <img
      ref={element}
      alt=""
      draggable={false}
      src={(real?.track === track && real.url) || image || cover(fallback)}
      onError={(e) => {
        const placeholder = cover(fallback);
        if (e.currentTarget.getAttribute("src") !== placeholder) e.currentTarget.src = placeholder;
      }}
    />
  );
}
