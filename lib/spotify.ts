import { api, byArtist, catalog, cover, groupFor, normalize, Track } from "./music";
import { coreTitle, similarity } from "./search";

const oauth = "cd-oauth";
const auth = "cd-session";
type Session = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires: number;
  client: string;
};
export const spotifySession = (): Session | null => JSON.parse(sessionStorage.getItem(auth) || "null");
export const disconnect = () => sessionStorage.removeItem(auth);
const base64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...Array.from(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
export const redirectUrl = () =>
  process.env.NEXT_PUBLIC_STATIC_SITE === "true"
    ? new URL("./", location.href).href
    : location.origin + "/callback";
export function playlistId(input: string) {
  return input.match(
    /^(?:https:\/\/open\.spotify\.com\/(?:intl-\w+\/)?playlist\/|spotify:playlist:)([a-zA-Z0-9]{22})(?:[/?#]|$)/i,
  )?.[1];
}
export async function connect(client: string) {
  if (!crypto.subtle) throw new Error("Use HTTPS or a loopback address for Spotify sign-in.");
  const verifier = base64(crypto.getRandomValues(new Uint8Array(48)));
  const state = crypto.randomUUID();
  const challenge = base64(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
  );
  sessionStorage.setItem(oauth, JSON.stringify({ state, verifier, client }));
  const params = new URLSearchParams({
    client_id: client,
    response_type: "code",
    redirect_uri: redirectUrl(),
    state,
    code_challenge_method: "S256",
    code_challenge: challenge,
    scope:
      "streaming user-read-email user-read-private user-modify-playback-state user-top-read user-library-read playlist-read-private playlist-read-collaborative playlist-modify-private playlist-modify-public",
  });
  location.assign("https://accounts.spotify.com/authorize?" + params);
}
function save(session: Session) {
  sessionStorage.setItem(
    auth,
    JSON.stringify({ ...session, expires: Date.now() + session.expires_in * 1000 - 30000 }),
  );
}
export async function finishLogin() {
  const query = new URLSearchParams(location.search);
  const pending = JSON.parse(sessionStorage.getItem(oauth) || "null");
  sessionStorage.removeItem(oauth);
  if (!pending || pending.state !== query.get("state") || !query.get("code"))
    throw new Error("Spotify sign-in was cancelled or expired.");
  const session = await api<Session>("spotify", {
    action: "token",
    ...pending,
    code: query.get("code"),
    redirect: redirectUrl(),
  });
  save({ ...session, client: pending.client });
}

let refreshing: Promise<Session> | undefined;
export async function accessToken() {
  let session = spotifySession();
  if (!session) throw new Error("Connect Spotify first.");
  if (session.expires < Date.now()) {
    const previous = session;
    refreshing ??= api<Session>("spotify", {
      action: "token",
      client: previous.client,
      refresh: previous.refresh_token,
    })
      .then((result) => {
        const updated = { ...previous, ...result };
        if (spotifySession()?.access_token === previous.access_token) save(updated);
        return updated;
      })
      .finally(() => {
        refreshing = undefined;
      });
    session = await refreshing;
  }
  return session.access_token;
}
async function spotify<T>(action: string, params: object = {}): Promise<T> {
  return api<T>("spotify", { action, token: await accessToken(), ...params });
}
type Artist = { name: string; genres?: string[]; popularity?: number; images?: { url: string }[] };
type Song = {
  name: string;
  uri: string;
  artists: Artist[];
  album: { images: { url: string }[]; release_date: string };
  duration_ms: number;
};
export type Playlist = { name: string; id: string };
export async function playlists() {
  return (await spotify<{ items: Playlist[] }>("list")).items.filter(Boolean);
}
function toTrack(artist: Artist, song?: Song): Track {
  const base = catalog.find((t) => byArtist(t) === normalize(artist.name)) || {
    artist: artist.name,
    genre: groupFor(artist.genres?.join(" ") || ""),
    year: 0,
    depth: 100 - (artist.popularity ?? 50),
    title: artist.name + " top track",
    portrait: artist.images?.[0]?.url,
    cover: artist.images?.[0]?.url || cover(6),
  };
  if (!song) return base;
  return {
    ...base,
    video: undefined,
    uri: song.uri,
    title: song.name,
    year: parseInt(song.album.release_date) || 0,
    duration: song.duration_ms / 1000,
    cover: song.album.images[0]?.url || base.cover,
  };
}
export async function importSeeds(action: string, id?: string) {
  const { items } = await spotify<{ items: (Artist | { track?: Song; item?: Song })[] }>(action, { id });
  const output = items.flatMap((row) => {
    if (!row) return [];
    const song = "name" in row ? undefined : row.item || row.track;
    const artist = "name" in row ? row : song?.artists?.[0];
    return artist ? [toTrack(artist, song)] : [];
  });
  if (!output.length) throw new Error("No accessible music found in this selection.");
  return output;
}
/** The newest Liked Songs, latest first, with the time each was liked. */
export async function likedSongs() {
  const { items } = await spotify<{ items: { added_at: string; track?: Song; item?: Song }[] }>("saved");
  return items.flatMap((row) => {
    const song = row?.item || row?.track;
    return song?.artists?.[0] ? [{ added: Date.parse(row.added_at) || 0, track: toTrack(song.artists[0], song) }] : [];
  });
}
export async function spotifyUri(t: Track) {
  if (t.uri?.startsWith("spotify:track:")) return t.uri;
  const artist = t.artist.replaceAll('"', "");
  const title = coreTitle(t.title).replaceAll('"', "");
  const placeholder = t.title.endsWith(" top track");
  // Field filters are strict, so fall back to plain text before giving up.
  for (const query of [
    `artist:"${artist}"` + (placeholder ? "" : ` track:"${title}"`),
    placeholder ? "" : artist + " " + title,
  ]) {
    if (!query) continue;
    const res = await spotify<{ tracks: { items: Song[] } }>("search", { query });
    const match = res.tracks.items.find(
      (s) =>
        s?.artists.some((a) => similarity(t.artist, a.name) > 0.8) &&
        (placeholder || similarity(title, coreTitle(s.name)) > 0.8),
    );
    if (match) return match.uri;
  }
}
export async function playSpotify(t: Track, device: string, position: number, active: () => boolean) {
  const uri = await spotifyUri(t);
  if (!uri) throw new Error("No Spotify match found.");
  if (active()) await spotify("play", { device, uri, position: Math.floor(position * 1000) });
}
export async function exportSpotify(crate: Track[], id: string, name: string, progress?: (done: number) => void) {
  const uris: string[] = [];
  for (const [index, t] of crate.entries()) {
    const uri = await spotifyUri(t);
    if (uri) uris.push(uri);
    progress?.(index + 1);
  }
  if (!uris.length) throw new Error("Spotify found no matching tracks.");
  const dest = id || (await spotify<Playlist>("create", { name })).id;
  let count = 0;
  try {
    for (; count < uris.length; count += 100)
      await spotify("add", { id: dest, uris: uris.slice(count, count + 100) });
  } catch {
    throw new Error(
      "Playlist " + dest + " received " + count + " confirmed tracks. Check Spotify before retrying.",
    );
  }
  return { id: dest, count: uris.length };
}
