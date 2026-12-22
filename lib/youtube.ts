import { normalize, unique } from "./music";
import { cached } from "./service";

type VideoDetails = {
  id: string;
  snippet: { title: string; channelTitle: string };
  statistics: { viewCount?: string };
  contentDetails: { duration: string };
  status: { embeddable: boolean };
};
export type RankedSong = { video: string; title: string; views: number; duration: number };

export class YouTubeError extends Error {}

async function youtube<T>(route: string, params: Record<string, string>, key: string): Promise<T> {
  const url = "https://www.googleapis.com/youtube/v3/" + route + "?" + new URLSearchParams(params);
  const res = await fetch(url, {
    headers: { "X-Goog-Api-Key": key },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  if (!res.ok) {
    const reason = data.error?.errors?.[0]?.reason || "";
    if (/quota|limit/i.test(reason) || res.status === 429)
      throw new YouTubeError("YouTube quota reached. Check your project's quota or try again later.");
    throw new YouTubeError(
      "YouTube rejected the request. Check the key, API activation and website restrictions.",
    );
  }
  return data;
}

function videos(ids: string[], key: string) {
  return youtube<{ items: VideoDetails[] }>(
    "videos",
    {
      part: "snippet,statistics,contentDetails,status",
      id: ids.join(","),
      fields:
        "items(id,snippet(title,channelTitle),statistics(viewCount),contentDetails(duration),status(embeddable))",
    },
    key,
  );
}

function songTitle(artist: string, video: VideoDetails) {
  const { title, channelTitle } = video.snippet;
  const name = normalize(artist);
  const channel = normalize(channelTitle).replace(/(vevo|topic|officialmusic|official)$/, "");
  const parts = title.split(/\s+[-–—|]\s+/);
  const credit = parts[0].split(/\s+(?:ft\.?|feat\.?|featuring|with|x|&)\s+|,\s+/i)[0];
  const credited = parts.length > 1 && (normalize(parts[0]) === name || normalize(credit) === name);
  if (!credited && channel !== name) return "";
  if (
    /\b(?:karaoke|tutorial|cover by|reaction|interview|full album|full concert|compilation|shorts|tribute|sped up|slowed down)\b/i.test(
      title,
    )
  )
    return "";
  const song = credited ? parts.slice(1).join(" - ") : title;
  return song
    .replace(
      /\s*[\[(](?:official|music video|audio|lyric|visuali[sz]er|live\b|remaster|hd\b|4k\b|feat\.|ft\.)[^\])]*[\])]/gi,
      "",
    )
    .replace(/\s+(?:ft\.|feat\.|official (?:music |lyric )?video|official audio)\s*.*$/i, "")
    .trim();
}

export function topSongs(artist: string, key: string) {
  return cached(JSON.stringify(["top-songs", normalize(artist), key]), async () => {
    const search = await youtube<{ items: { id: { videoId: string } }[] }>(
      "search",
      {
        q: '"' + artist + '"',
        type: "video",
        part: "snippet",
        videoCategoryId: "10",
        order: "viewCount",
        videoEmbeddable: "true",
        maxResults: "50",
        fields: "items(id/videoId)",
      },
      key,
    );
    const ids = search.items.map((item) => item.id.videoId).filter(Boolean);
    if (!ids.length) return [];
    const { items } = await videos(ids, key);
    const songs: RankedSong[] = [];
    for (const item of items) {
      const title = songTitle(artist, item);
      const time = item.contentDetails.duration.match(/^PT(?:(\d+)M)?(?:(\d+)S)?$/);
      const views = Number(item.statistics.viewCount);
      if (!title || !item.status.embeddable || !Number.isFinite(views) || !time) continue;
      const duration = Number(time[1] || 0) * 60 + Number(time[2] || 0);
      if (duration < 60 || duration > 1200) continue;
      songs.push({ video: item.id, title, views, duration });
    }
    songs.sort((a, b) => b.views - a.views);
    return unique(songs, (s) => normalize(s.title)).slice(0, 5);
  });
}
