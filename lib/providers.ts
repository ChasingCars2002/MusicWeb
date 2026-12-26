// Keyless metadata providers. Each call can fail on its own without losing the rest.
import { cached, get, json } from "./service";
import { jsonp } from "./jsonp";
import { Track, cover, groupFor, normalize, unique } from "./music";
import { coreTitle, similarity, songSimilarity, words } from "./search";

export type FoundArtist = { name: string; portrait?: string; fans?: number; id?: number; mbid?: string; hint?: string };
export type Found = { artists: FoundArtist[]; songs: Track[] };
export type DeezerArtist = { name: string; id: number; picture_medium?: string; nb_fan?: number };
export type DeezerSong = {
  artist: DeezerArtist;
  title: string;
  rank?: number;
  duration?: number;
  release_date?: string;
  preview?: string;
  album?: { id: number; cover_medium?: string };
};
type ItunesSong = {
  artistName: string;
  trackName: string;
  previewUrl?: string;
  artworkUrl100?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  trackTimeMillis?: number;
};
export type MBArtist = {
  id: string;
  name: string;
  score?: number;
  disambiguation?: string;
  tags?: { name: string; count: number }[];
  aliases?: { name: string }[];
};
const encode = encodeURIComponent;

/** Deezer sends no CORS headers, so browsers use its JSONP output instead. */
export function deezer<T>(path: string, fresh = false): Promise<T> {
  const url = "https://api.deezer.com/" + path;
  const load = async () => {
    const data = typeof window === "undefined" ? await (await get(url)).json() : await jsonp(url + "&output=jsonp");
    // Quota and lookup errors arrive with status 200.
    if (data?.error) throw new Error(data.error.message || "Deezer unavailable");
    return data as T;
  };
  return fresh ? load() : cached(url, load);
}
export const depthFromFans = (fans: number) =>
  Math.min(99, Math.max(1, Math.round(130 - 17 * Math.log10(fans + 1))));

export function deezerTrack(song: DeezerSong, base: Partial<Track> = {}): Track {
  const art = song.album?.cover_medium;
  return {
    genre: "Other",
    depth: song.rank ? Math.min(99, Math.max(1, 100 - Math.round(song.rank / 10000))) : 50,
    ...base,
    artist: song.artist.name,
    title: song.title,
    deezer: song.artist.id,
    duration: song.duration,
    year: parseInt(song.release_date || "") || 0,
    portrait: base.portrait || song.artist.picture_medium,
    cover: art || base.cover || cover(6),
  };
}
async function itunesSongs(query: string, limit: number) {
  const { results } = await json<{ results: ItunesSong[] }>(
    "https://itunes.apple.com/search?media=music&entity=song&limit=" + limit + "&term=" + encode(query),
  );
  return (results || []).filter((s) => s.artistName && s.trackName);
}
function itunesTrack(song: ItunesSong): Track {
  const tag = song.primaryGenreName?.toLowerCase();
  return {
    artist: song.artistName,
    title: song.trackName,
    genre: groupFor(tag || ""),
    tags: tag ? [tag] : [],
    depth: 50,
    year: parseInt(song.releaseDate || "") || 0,
    duration: song.trackTimeMillis ? Math.round(song.trackTimeMillis / 1000) : undefined,
    cover: song.artworkUrl100?.replace("100x100", "300x300") || cover(6),
  };
}
export async function searchMusicBrainz(input: string, limit = 8) {
  // Keep Lucene syntax out of user input. Prefix only the word still being typed.
  const terms = words(input);
  if (!terms.length) return [];
  const last = terms.length - 1;
  const typed = terms.map((w, i) => (i === last ? w + "*" : w)).join(" AND ");
  const loose = terms.map((w) => (w.length > 3 ? w + "~" : w)).join(" AND ");
  const query = `artist:(${typed}) OR alias:(${typed}) OR artist:(${loose})`;
  const { artists } = await json<{ artists: MBArtist[] }>(
    "https://musicbrainz.org/ws/2/artist/?fmt=json&limit=" + limit + "&query=" + encode(query),
  );
  return artists || [];
}

/** Waits for every provider, but only briefly once one has answered. */
function settle<T>(tasks: Promise<T>[], grace: number) {
  return new Promise<(T | undefined)[]>((resolve) => {
    const values: (T | undefined)[] = tasks.map(() => undefined);
    let left = tasks.length;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      clearTimeout(timer);
      resolve([...values]);
    };
    tasks.forEach((task, i) =>
      task
        .then((value) => {
          values[i] = value;
          timer ??= setTimeout(finish, grace);
        })
        .catch(() => {})
        .finally(() => {
          if (!--left) finish();
        }),
    );
  });
}

/** Search artists and songs beyond the bundled catalog. */
export async function searchOnline(query: string): Promise<Found> {
  const q = encode(query);
  const empty: Found = { artists: [], songs: [] };
  const sources: Promise<Found>[] = [
    deezer<{ data: DeezerArtist[] }>("search/artist?limit=6&q=" + q).then(({ data }) => ({
      ...empty,
      artists: (data || []).map((a) => ({ name: a.name, portrait: a.picture_medium, fans: a.nb_fan, id: a.id })),
    })),
    deezer<{ data: DeezerSong[] }>("search?limit=12&q=" + q).then(({ data }) => ({
      ...empty,
      songs: (data || []).map((s) => deezerTrack(s)),
    })),
    searchMusicBrainz(query).then((found) => ({
      ...empty,
      artists: found.map((a) => ({
        // An alias match ("Prince Rogers Nelson") should count as the artist's own name.
        name: a.name,
        mbid: a.id,
        hint: a.aliases?.some((alias) => similarity(query, alias.name) >= 0.95) ? query : a.disambiguation,
      })),
    })),
    itunesSongs(query, 12).then((found) => ({ ...empty, songs: found.map(itunesTrack) })),
  ];
  const results = (await settle(sources, 1200)).filter((r): r is Found => !!r);
  if (!results.length) throw new Error("Online search is unavailable. Check your connection and try again.");
  const artists = new Map<string, FoundArtist>();
  for (const artist of results.flatMap((r) => r.artists)) {
    if (!artist?.name || !normalize(artist.name)) continue;
    const id = normalize(artist.name);
    artists.set(id, { ...artist, ...artists.get(id) });
  }
  return {
    artists: Array.from(artists.values())
      .map((artist) => ({ artist, score: artistScore(query, artist) }))
      .filter((row) => row.score > 0.4)
      .sort((a, b) => b.score - a.score)
      .map((row) => row.artist)
      .slice(0, 8),
    songs: unique(
      results.flatMap((r) => r.songs).filter((s) => s.artist && normalize(s.title)),
      (s) => normalize(s.artist + coreTitle(s.title)),
    )
      .map((song, i) => ({ song, score: songSimilarity(query, song) - i * 0.002 - song.depth / 2000 }))
      .sort((a, b) => b.score - a.score)
      .map((row) => row.song)
      .slice(0, 10),
  };
}
export function artistScore(query: string, artist: FoundArtist) {
  const fame = Math.min(0.08, Math.log10((artist.fans || 0) + 1) / 100);
  // Nearly every song title is also the name of some artist without an audience.
  const unheard = artist.fans !== undefined && artist.fans < 300 ? 0.06 : 0;
  return Math.max(similarity(query, artist.name), artist.hint === query ? 0.95 : 0) + fame - unheard;
}
/** Decide whether free text names an artist or a song. */
export function bestMatch(query: string, { artists, songs }: Found): { artist: FoundArtist } | { song: Track } | undefined {
  const artist = artists[0] && artistScore(query, artists[0]);
  const song = songs[0] ? songSimilarity(query, songs[0]) : 0;
  if (artist && artist >= 0.6 && artist >= song - 0.02) return { artist: artists[0] };
  if (song >= 0.6) return { song: songs[0] };
}

/** ListenBrainz ranks artists that the same people play in one sitting. */
export async function listenedTogether(mbid: string) {
  const algorithm = "session_based_days_7500_session_300_contribution_5_threshold_10_limit_100_filter_True_skip_30";
  const rows = await json<{ name: string; score: number }[]>(
    "https://labs.api.listenbrainz.org/similar-artists/json?artist_mbids=" + mbid + "&algorithm=" + algorithm,
  );
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row.name && row.score)
    .slice(0, 25)
    .map((row) => row.name);
}

/** A 30-second clip for songs that neither full player can find. */
export async function findPreview(artist: string, title: string) {
  const fits = (a: string, t: string) =>
    similarity(artist, a) > 0.75 && similarity(coreTitle(title), coreTitle(t)) > 0.8;
  const query = artist + " " + coreTitle(title);
  const apple = await itunesSongs(query, 8).catch(() => []);
  const match = apple.find((s) => s.previewUrl && fits(s.artistName, s.trackName));
  if (match) return { url: match.previewUrl!, source: "iTunes" };
  // Deezer preview links expire, so these are never cached.
  const { data } = await deezer<{ data: DeezerSong[] }>("search?limit=8&q=" + encode(query), true);
  const song = data?.find((s) => s.preview && fits(s.artist.name, s.title));
  return song && { url: song.preview!, source: "Deezer" };
}
/** Cover art for a song that ships without its own. */
export async function findArtwork(artist: string, title: string) {
  const query = `artist:"${artist.replaceAll('"', "")}" track:"${coreTitle(title).replaceAll('"', "")}"`;
  const { data } = await deezer<{ data: DeezerSong[] }>("search?limit=1&q=" + encode(query));
  const song = data?.[0];
  return { cover: song?.album?.cover_medium, portrait: song?.artist.picture_medium };
}
