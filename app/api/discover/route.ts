import { clean, failure, json } from "@/lib/service";
import { Track, byArtist, catalog, cover, groupFor, normalize, unique } from "@/lib/music";
import { similarity, words } from "@/lib/search";
import {
  DeezerArtist,
  DeezerSong,
  MBArtist,
  deezer,
  deezerTrack,
  depthFromFans as depth,
  findArtwork,
  findPreview,
  listenedTogether,
  searchMusicBrainz,
  searchOnline,
} from "@/lib/providers";

type Relation = { artist?: MBArtist; type: string };
type Neighbor = { name: string; portrait?: string; listeners?: number; relation: string; id?: number };
const lastfm = "https://ws.audioscrobbler.com/2.0/?format=json&";
const encode = encodeURIComponent;
const local = (artist: string) => catalog.find((t) => byArtist(t) === normalize(artist));
// Accept small misspellings, but never a merely related name.
const sameArtist = (query: string, name: string) => similarity(query, name) >= 0.8;
function closest<T extends { name: string }>(query: string, list: T[] = []) {
  return list
    .filter((a) => a?.name && sameArtist(query, a.name))
    .sort((a, b) => similarity(query, b.name) - similarity(query, a.name))[0];
}

async function metadata(name: string) {
  const found = await searchMusicBrainz(name, 10);
  const artist =
    closest(name, found) || found.find((a) => a.aliases?.some((alias) => similarity(name, alias.name) >= 0.95));
  if (!artist) return;
  const tags =
    artist.tags
      ?.filter((t) => t.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((t) => t.name) || [];
  const [info, together] = await Promise.all([
    json<{ relations: Relation[] }>(
      "https://musicbrainz.org/ws/2/artist/" + artist.id + "?inc=artist-rels&fmt=json",
    ).catch(() => null),
    listenedTogether(artist.id).catch(() => []),
  ]);
  const related: Neighbor[] = (info?.relations || [])
    .filter((r) => r.artist && /influenc|member|collaboration|support|subgroup|founded|involved/i.test(r.type))
    .map((r) => ({ name: r.artist!.name, relation: r.type }));
  const listeners: Neighbor[] = together.map((name) => ({ name, relation: "Listeners also play" }));
  return { artist, tags, related, listeners };
}
async function tracks(name: string) {
  const found = await deezer<{ data: DeezerArtist[] }>("search/artist?limit=10&q=" + encode(name));
  // Tribute acts share names, so prefer the largest following among equal matches.
  const artist = closest(name, (found.data || []).sort((a, b) => (b.nb_fan || 0) - (a.nb_fan || 0)));
  if (!artist?.id) return;
  const [similar, top] = await Promise.all([
    deezer<{ data: DeezerArtist[] }>("artist/" + artist.id + "/related?limit=20").catch(() => null),
    deezer<{ data: DeezerSong[] }>("artist/" + artist.id + "/top?limit=20").catch(() => null),
  ]);
  const songs = unique(
    (top?.data || []).filter((s) => s.artist?.id === artist.id),
    (s) => normalize(s.title),
  );
  const album = songs[0]?.album
    ? await deezer<{ genres?: { data: { name: string }[] } }>("album/" + songs[0].album.id + "?limit=1").catch(() => null)
    : null;
  const related: Neighbor[] = (similar?.data || []).map((a) => ({
    name: a.name,
    id: a.id,
    portrait: a.picture_medium,
    listeners: a.nb_fan,
    relation: "Similar artist",
  }));
  return { artist, songs, genres: album?.genres?.data?.map((g) => g.name.toLowerCase()) || [], related };
}
/** Two popular songs each, so artists outside the catalog can be recommended and played. */
async function neighborSongs(list: Track[]) {
  const songs = await Promise.all(
    list.map((artist) => topTwo(artist).catch(() => [])),
  );
  return songs.flat();
}
async function topTwo(artist: Track) {
  let id = artist.deezer;
  if (!id) {
    const found = await deezer<{ data: DeezerArtist[] }>("search/artist?limit=5&q=" + encode(artist.artist));
    id = closest(artist.artist, found.data)?.id;
  }
  if (!id) return [];
  const { data } = await deezer<{ data: DeezerSong[] }>("artist/" + id + "/top?limit=3");
  const { genre, tags, depth, portrait } = artist;
  return (data || [])
    .filter((s) => s.artist?.id === id)
    .slice(0, 2)
    .map((s) => deezerTrack(s, { genre, tags, portrait, depth }));
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (Array.isArray(body?.neighbors)) {
    const list: Track[] = body.neighbors
      .slice(0, 8)
      .filter((t: any) => clean(t?.artist))
      .map((t: any) => ({
        artist: clean(t.artist),
        deezer: Number.isSafeInteger(t.deezer) ? t.deezer : undefined,
        genre: clean(t.genre) || "Other",
        tags: Array.isArray(t.tags) ? t.tags.slice(0, 10).map((v: unknown) => clean(v, 60)).filter(Boolean) : [],
        depth: Number(t.depth) || 50,
        portrait: clean(t.portrait, 500) || undefined,
      }));
    return Response.json({ songs: await neighborSongs(list) });
  }
  const name = clean(body?.artist);
  if (!name || !words(name).length) return failure("Enter an artist or song name.");
  if (body.search) {
    try {
      return Response.json(await searchOnline(name));
    } catch (error) {
      return failure((error as Error).message, 503);
    }
  }
  if (body.preview) {
    const found = await findPreview(name, clean(body.preview)).catch(() => undefined);
    return found ? Response.json(found) : failure("No preview found for this song.", 404);
  }
  if (body.artwork) return Response.json(await findArtwork(name, clean(body.artwork)).catch(() => ({})));

  const token = clean(body?.lastfm) || process.env.LASTFM_API_KEY;
  const lastParams = "&autocorrect=1&artist=" + encode(name) + "&api_key=" + encode(token || "");
  const [mb, dz, similar, info] = await Promise.all([
    metadata(name).catch(() => null),
    tracks(name).catch(() => null),
    token
      ? json<{ similarartists: { artist: { name: string }[] } }>(
          lastfm + "method=artist.getsimilar&limit=20" + lastParams,
        ).catch(() => null)
      : null,
    token
      ? json<{ artist: { name: string; stats: { listeners: string } } }>(
          lastfm + "method=artist.getinfo" + lastParams,
        ).catch(() => null)
      : null,
  ]);
  const lastName = info?.artist?.name;
  const resolved =
    dz?.artist.name || mb?.artist.name || (lastName && sameArtist(name, lastName) ? lastName : undefined);
  if (!resolved) return failure("No artist found. Check the spelling or try a starter seed if offline.", 404);
  // Keep the catalog's spelling when a provider prefers capitals.
  const known = local(resolved);
  const artist = known?.artist || resolved;
  // Providers can settle on different artists for a misspelled name. Keep one.
  const brainz = mb && similarity(artist, mb.artist.name) >= 0.9 ? mb : null;
  const tags = unique([...(brainz?.tags || []), ...(dz?.genres || [])], (s) => s.toLowerCase());
  const genre = known?.genre || groupFor(tags.join(" "));
  const listeners = Number(info?.artist?.stats?.listeners) || dz?.artist.nb_fan || 0;
  const base: Track = {
    artist,
    mbid: brainz?.artist.id,
    deezer: dz?.artist.id,
    genre,
    tags,
    title: artist + " top track",
    depth: listeners ? depth(listeners) : (known?.depth ?? 50),
    year: 0,
    portrait: known?.portrait || dz?.artist.picture_medium,
    cover: known?.cover || dz?.songs[0]?.album?.cover_medium || cover(5),
  };
  const songs: Track[] = (dz?.songs || []).map((song) => ({
    ...deezerTrack(song, { genre, tags, portrait: base.portrait, cover: base.cover }),
    artist,
    mbid: base.mbid,
  }));
  // When Deezer is unreachable, MusicBrainz singles still give individual songs.
  if (!songs.length && brainz) {
    type Recording = { title: string; "first-release-date"?: string; length?: number };
    const results = await json<{ recordings: Recording[] }>(
      "https://musicbrainz.org/ws/2/recording/?fmt=json&limit=20&query=" +
        encode("arid:" + brainz.artist.id + " AND primarytype:single"),
    ).catch(() => null);
    for (const recording of unique(results?.recordings || [], (r) => normalize(r.title))) {
      songs.push({
        ...base,
        title: recording.title,
        year: parseInt(recording["first-release-date"] || "0") || 0,
        duration: recording.length ? Math.round(recording.length / 1000) : undefined,
      });
    }
  }
  // Artists named by several sources are the strongest matches.
  const votes = new Map<string, { neighbor: Neighbor; score: number }>();
  for (const [list, weight] of [
    [(similar?.similarartists?.artist || []).map((a) => ({ name: a.name, relation: "Last.fm similarity" })), 1],
    [dz?.related || [], 1],
    [brainz?.listeners || [], 0.9],
    [brainz?.related || [], 0.5],
  ] as [Neighbor[], number][]) {
    list.forEach((neighbor, i) => {
      const id = normalize(neighbor.name || "");
      if (!id || id === normalize(artist)) return;
      const row = votes.get(id);
      const score = weight / (1 + i / 8);
      votes.set(id, { neighbor: { ...neighbor, ...row?.neighbor }, score: score + (row?.score || 0) });
    });
  }
  const neighbors = Array.from(votes.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 30)
    .map(
      ({ neighbor: n }, i): Track => ({
        ...(local(n.name) || {
          artist: n.name,
          title: n.name + " top track",
          year: 0,
          // Its real styles are unknown. Copying this artist's tags would fake a perfect match.
          genre,
          depth: n.listeners ? depth(n.listeners) : 50,
          cover: n.portrait || cover(5 + (i % 4)),
          portrait: n.portrait,
        }),
        deezer: n.id,
        relation: n.relation,
      }),
    );
  return Response.json({ track: songs[0] || known || base, songs, neighbors });
}
