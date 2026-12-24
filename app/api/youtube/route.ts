import { cached, clean, failure, get, json } from "@/lib/service";
import { topSongs, YouTubeError } from "@/lib/youtube";
import { formats, normalize } from "@/lib/music";
type Video = { video: string; title: string; channel: string; seconds?: number };

function parseResults(html: string) {
  const start = html.match(/(?:var ytInitialData = |window\["ytInitialData"\] = )/);
  if (!start) return [];
  const data = JSON.parse(html.slice(start.index! + start[0].length).split(/;\s*<\/script>/)[0]);
  const results: Video[] = [];
  function visit(item: any) {
    if (!item || typeof item !== "object" || results.length >= 25) return;
    const v = item.videoRenderer;
    if (v?.videoId) {
      const time = v.lengthText?.simpleText;
      results.push({
        video: v.videoId,
        title: v.title?.runs?.[0]?.text || "",
        channel: v.ownerText?.runs?.[0]?.text || "",
        seconds: time?.split(":").reduce((a: number, b: string) => a * 60 + Number(b), 0),
      });
    } else Object.values(item).forEach(visit);
  }
  visit(data.contents);
  return results;
}

async function lookup(query: string, key: string, format: string, exclude: string) {
  const q = encodeURIComponent(query);
  let results: Video[] = [];
  if (key) {
    const duration = format === formats[2] ? "&videoDuration=long" : "";
    const url =
      "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=10" +
      duration +
      "&q=" +
      q +
      "&key=" +
      encodeURIComponent(key);
    const data = await json<{
      items: { id: { videoId: string }; snippet: { title: string; channelTitle: string } }[];
    }>(url).catch(() => null);
    results = (data?.items || []).map((x) => ({
      video: x.id.videoId,
      title: x.snippet.title,
      channel: x.snippet.channelTitle,
    }));
  }
  if (!results.length && typeof window === "undefined") {
    const page = await get("https://www.youtube.com/results?search_query=" + q + "&hl=en");
    results = parseResults(await page.text());
  }
  const words = query
    .split(" official audio")[0]
    .split(/\s+/)
    .map(normalize)
    .filter((w) => w.length > 1);
  function score(v: Video) {
    const text = normalize(v.title + " " + v.channel);
    let value = words.filter((w) => text.includes(w)).length * 2;
    if (/cover|tutorial|karaoke|reaction|sped up|slowed/i.test(v.title)) value -= 12;
    if (format === formats[1])
      return value + (/live|session|tiny desk|boiler room|kexp/i.test(v.title) ? 9 : 0);
    if (format === formats[2]) return value + (/full album|mix|full set/i.test(v.title) ? 10 : 0);
    if (/official audio|topic$/i.test(v.title + " " + v.channel)) value += 4;
    if (/official|vevo/i.test(v.title + " " + v.channel)) value += 2;
    if (/live|remix/i.test(v.title)) value -= 4;
    return value;
  }
  const match = results
    .filter(
      (v) => v.video !== exclude && /^[\w-]{11}$/.test(v.video) && (!v.seconds || v.seconds > (format === formats[2] ? 1200 : 55)),
    )
    .sort((a, b) => score(b) - score(a))[0];
  if (!match) throw new Error("Missing result");
  return match;
}
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const query = clean(body?.query, 300);
  const key = clean(body?.youtube) || process.env.YOUTUBE_API_KEY || "";
  const format = clean(body?.format);
  const id = clean(body?.id);
  const exclude = clean(body?.exclude, 11);
  try {
    if (body?.action === "top") {
      if (!key) return failure("Connect a YouTube API key to see view counts.");
      const artist = clean(body.artist);
      if (!normalize(artist)) return failure("Choose an artist to see their top songs.");
      return Response.json({ songs: await topSongs(artist, key) });
    }
    if (/^[\w-]{11}$/.test(id)) {
      const data = await json<{ title: string; author_name: string }>(
        "https://www.youtube.com/oembed?format=json&url=" +
          encodeURIComponent("https://www.youtube.com/watch?v=" + id),
      );
      return Response.json({ title: data.title, artist: data.author_name });
    }
    if (!query) return failure("Enter an artist or track.");
    if (typeof window !== "undefined" && !key) {
      return failure("Find the video on YouTube and paste its link below, or add a key in Connections.");
    }
    return Response.json(
      await cached(JSON.stringify([query, key, format, exclude]), () => lookup(query, key, format, exclude)),
    );
  } catch (error) {
    if (error instanceof YouTubeError) return failure(error.message);
    return failure("YouTube search is unavailable. Try a direct video link or check Connections.", 503);
  }
}
