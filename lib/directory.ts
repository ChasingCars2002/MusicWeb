import { Track, byArtist, catalog, groupFor, key, unique } from "./music";

type Entry = [string, string[], number, [string, string, number[]?][]];

export async function loadDirectory(signal: AbortSignal) {
  const prefix = process.env.NEXT_PUBLIC_STATIC_SITE === "true" ? "./public/" : "/";
  const response = await fetch(prefix + "artists.json", { signal });
  if (!response.ok) throw Error("Artist index unavailable");
  const entries: Entry[] = await response.json();
  return unpack(entries);
}
export function unpack(entries: Entry[]) {
  return entries.flatMap(([artist, tags, depth, tracks]) => {
    const genre = groupFor(tags.join(" "));
    return tracks.map(([title, video, features]) => {
      const cover = "https://i.ytimg.com/vi/" + video + "/hqdefault.jpg";
      return { artist, title, video, features, tags, depth, genre, year: 0, cover, portrait: cover };
    });
  });
}

export function buildDirectory(index: Track[]) {
  const artists = new Map(index.map((t) => [byArtist(t), t]));
  const recordings = new Map(index.map((t) => [key(t), t]));
  const curated = catalog.map((t) => ({
    ...t,
    tags: t.tags ?? artists.get(byArtist(t))?.tags,
    features: recordings.get(key(t))?.features,
    video: t.video || recordings.get(key(t))?.video,
  }));
  const tracks = unique([...curated, ...index], key);
  const leads = unique(tracks, byArtist);
  const counts = new Map<string, number>();
  for (const t of leads) for (const tag of t.tags || []) counts.set(tag, 1 + (counts.get(tag) || 0));

  function neighbors(source: Track) {
    const tags = artists.get(byArtist(source))?.tags?.length
      ? artists.get(byArtist(source))!.tags!
      : source.tags || [];
    const genre = tags.length ? groupFor(tags.join(" ")) : source.genre;
    return leads
      .map((track) => {
        const common = track.tags?.filter((tag) => tags.includes(tag)) || [];
        // A specific shared scene carries more weight than a broad genre.
        const affinity = common.reduce((n, tag) => n + 1 / Math.sqrt(counts.get(tag) || 1), 0);
        const same = track.genre === genre && genre !== "Other";
        const score =
          affinity * 100 +
          (same ? 2 : 0) +
          (track.video ? 0.5 : 0) +
          (track.year && source.year ? 1 / (1 + Math.abs(track.year - source.year)) : 0) +
          Math.random() * 1.5;
        return { track, score, common, same };
      })
      .filter((row) => row.common.length || row.same)
      .sort((a, b) => b.score - a.score)
      .slice(0, 36)
      .map(({ track, common }) => ({
        ...track,
        relation: common.length ? common.slice(0, 2).join(" · ") : track.genre,
      }));
  }
  return {
    tracks,
    leads,
    neighbors,
    byName: new Map(leads.map((t) => [byArtist(t), t])),
    byTrack: new Map(tracks.map((t) => [key(t), t])),
  };
}
