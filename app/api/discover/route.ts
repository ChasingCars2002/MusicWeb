import { clean, failure, json } from "@/lib/service";
import { Track, byArtist, catalog, cover, groupFor, normalize, unique } from "@/lib/music";

type Artist = { name: string; id: number; picture_medium?: string; nb_fan?: number };
type Song = {
  artist: Artist;
  title: string;
  rank: number;
  duration: number;
  release_date?: string;
  album: { id: number; cover_medium?: string };
};
type MBArtist = {
  id: string;
  name: string;
  tags?: { name: string; count: number }[];
  "life-span"?: { begin?: string };
};
type Relation = { artist?: MBArtist; type: string };
type Neighbor = { name: string; portrait?: string; listeners?: number; relation: string };
const deezer = "https://api.deezer.com/";
const musicbrainz = "https://musicbrainz.org/ws/2/artist/";
const lastfm = "https://ws.audioscrobbler.com/2.0/?format=json&";
const encode = encodeURIComponent;
const depth = (listeners: number) =>
  Math.min(99, Math.max(1, Math.round(130 - 17 * Math.log10(listeners + 1))));
const local = (artist: string) => catalog.find((t) => byArtist(t) === normalize(artist));

async function suggestArtists(input: string) {
  // Keep Lucene syntax out of user input. Prefix only the word still being typed.
  const words = input.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  if (!words?.length) return [];
  const query = "artist:(" + words.join(" AND ") + "*)";
  const result = await json<{ artists: MBArtist[] }>(
    musicbrainz + "?fmt=json&limit=8&query=" + encode(query),
  );
  return unique(result.artists, (artist) => normalize(artist.name)).map((artist) => artist.name);
}

async function metadata(name: string) {
  const response = await json<{ artists: MBArtist[] }>(
    musicbrainz + "?fmt=json&limit=3&query=" + encode('artist:"' + name.replace(/["\\]/g, "") + '"'),
  );
  const artist = response.artists.find((a) => normalize(a.name) === normalize(name));
  if (!artist) return;
  const tags =
    artist.tags
      ?.sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .map((t) => t.name) || [];
  const info = await json<{ relations: Relation[] }>(
    musicbrainz + artist.id + "?inc=artist-rels&fmt=json",
  ).catch(() => null);
  const related: Neighbor[] = (info?.relations || [])
    .filter(
      (r) => r.artist && /influenc|member|collaboration|support|subgroup|founded|involved/i.test(r.type),
    )
    .map((r) => ({ name: r.artist!.name, relation: r.type }));
  return { artist, tags, related };
}
async function tracks(name: string) {
  const search = await json<{ data: Song[] }>(deezer + "search?q=" + encode(name) + "&limit=12");
  const first = search.data?.find((t) => normalize(t.artist.name) === normalize(name));
  if (!first) return;
  const id = first.artist.id;
  const [similar, album, top] = await Promise.all([
    json<{ data: Artist[] }>(deezer + "artist/" + id + "/related?limit=14").catch(() => null),
    json<{ release_date: string; genres?: { data: { name: string }[] }; tracks?: { data: Song[] } }>(
      deezer + "album/" + first.album.id,
    ).catch(() => null),
    json<{ data: Song[] }>(deezer + "artist/" + id + "/top?limit=15").catch(() => null),
  ]);
  const related: Neighbor[] = (similar?.data || []).map((a) => ({
    name: a.name,
    portrait: a.picture_medium,
    listeners: a.nb_fan,
    relation: "Similar artist",
  }));
  const songs = unique(
    [
      first,
      ...(top?.data || search.data),
      ...(album?.tracks?.data || []).map((t) => ({ ...t, album: first.album })),
    ],
    (s) => normalize(s.title),
  ).filter((t) => t.artist.id === id);
  return { first, songs, album, related };
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const name = clean(body?.artist);
  if (!name) return failure("Enter an artist name.");
  if (body.suggest) {
    const artists = await suggestArtists(name).catch(() => []);
    return Response.json({ artists });
  }
  if (body.artwork) {
    try {
      const query =
        'artist:"' + name.replaceAll('"', "") + '" track:"' + clean(body.artwork).replaceAll('"', "") + '"';
      const result = await json<{ data: Song[] }>(deezer + "search?limit=1&q=" + encode(query));
      const song = result.data[0];
      return Response.json({ cover: song?.album.cover_medium, portrait: song?.artist.picture_medium });
    } catch {
      return Response.json({});
    }
  }
  const token = clean(body?.lastfm) || process.env.LASTFM_API_KEY;
  const lastParams = "&artist=" + encode(name) + "&api_key=" + encode(token || "");
  const [mb, dz, similar, info] = await Promise.all([
    metadata(name).catch(() => null),
    tracks(name).catch(() => null),
    token
      ? json<{ similarartists: { artist: { name: string }[] } }>(
          lastfm + "method=artist.getsimilar&limit=12" + lastParams,
        ).catch(() => null)
      : null,
    token
      ? json<{ artist: { name: string; stats: { listeners: string } } }>(
          lastfm + "method=artist.getinfo" + lastParams,
        ).catch(() => null)
      : null,
  ]);
  const lastName = info?.artist?.name;
  const artist = dz?.first.artist.name || mb?.artist.name ||
    (lastName && normalize(lastName) === normalize(name) ? lastName : undefined);
  if (!artist) return failure("No artist found. Check the spelling or try a starter seed if offline.", 404);
  const tags = unique([...(mb?.tags || []), ...(dz?.album?.genres?.data || []).map((t) => t.name)], (s) =>
    s.toLowerCase(),
  );
  const known = local(artist);
  const genre = known?.genre || groupFor(tags.join(" "));
  const listeners = Number(info?.artist?.stats?.listeners);
  const base: Track = {
    artist,
    mbid: mb && normalize(mb.artist.name)===normalize(artist) ? mb.artist.id : undefined,
    genre,
    tags,
    title: artist + " top track",
    depth: listeners ? depth(listeners) : (known?.depth ?? 50),
    year: 0,
    portrait: known?.portrait || dz?.first.artist.picture_medium,
    cover: known?.cover || dz?.first.album.cover_medium || cover(5),
  };
  const songs: Track[] = (dz?.songs || []).map((track) => ({
    ...base,
    title: track.title,
    duration: track.duration,
    cover: track.album.cover_medium || base.cover,
    year: parseInt(
      track.release_date || (track.album.id === dz?.first.album.id ? dz.album?.release_date : "") || "0",
    ),
    depth: listeners
      ? depth(listeners)
      : track.rank
        ? Math.max(1, 100 - Math.round(track.rank / 10000))
        : base.depth,
  }));
  // On static hosting Deezer may block cross-origin requests. MusicBrainz
  // recordings supplement the local catalog with individual songs.
  if (!songs.length && mb?.artist.id) {
    type Recording = { title: string; "first-release-date"?: string; length?: number };
    const results = await json<{ recordings: Recording[] }>(
      "https://musicbrainz.org/ws/2/recording/?fmt=json&limit=20&query=" +
        encode("arid:" + mb.artist.id + " AND primarytype:single"),
    ).catch(() => null);
    const recordings = unique(results?.recordings || [], (r) => normalize(r.title));
    for (const recording of recordings) {
      songs.push({
        ...base,
        title: recording.title,
        year: parseInt(recording["first-release-date"] || "0") || 0,
        duration: recording.length ? Math.round(recording.length / 1000) : undefined,
      });
    }
  }
  const related: Neighbor[] = [
    ...(similar?.similarartists?.artist || []).map((a) => ({
      name: a.name,
      relation: "Last.fm similarity",
    })),
    ...(dz?.related || []),
    ...(mb?.related || []),
  ];
  const neighbors = unique(related, (n) => normalize(n.name))
    .filter((n) => normalize(n.name) !== normalize(artist))
    .slice(0, 18)
    .map(
      (n, i): Track => ({
        ...(local(n.name) || {
          artist: n.name,
          title: n.name + " top track",
          year: 0,
          genre,
          depth: n.listeners ? depth(n.listeners) : 50,
          cover: n.portrait || cover(5 + (i % 4)),
          portrait: n.portrait,
        }),
        relation: n.relation,
      }),
    );
  return Response.json({ track: songs[0] || known || base, songs, neighbors });
}
