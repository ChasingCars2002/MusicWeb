import { Track, byArtist, collections, key, normalize, unique, searchLibrary } from "./music";
export type Seed = { track: Track; song: boolean };
export type Feedback = { skippedArtists?: string[]; blocked: string[]; known: string[]; recent: string[]; liked: string[] };
export const emptyFeedback: Feedback = { blocked: [], known: [], recent: [], liked: [] };
export const modes = ["Familiar", "Balanced", "Deep cuts", "Surprise me"];
export type PickSong = { track: Track; reason: string };
export type Options = {
  seeds: Seed[];
  mode: number;
  trait: string;
  feedback: Feedback;
  related?: Record<string, string[]>;
  salt?: number;
  /** Whether a song can play in full. Songs limited to a preview rank lower. */
  full?: (track: Track) => boolean;
};
const groups = collections.slice(1).map((c) => new Set(c.map(byArtist)));
const editorial: Record<string, string[]> = {};
for (const [trait, names] of Object.entries({
  "Soulful vocals":
    "Sienna Spiro|Adele|Amy Winehouse|RAYE|Paloma Faith|Sam Smith|Lola Young|Celeste|Olivia Dean|Elmiene|Yebba|Sekou|Duffy|Joss Stone",
  "Piano ballads":
    "Sienna Spiro|Adele|Lewis Capaldi|James Arthur|Sam Smith|Christina Perri|Birdy|Tom Odell|Freya Ridings|Sekou",
  "Acoustic songwriting":
    "Dave Matthews Band|Jack Johnson|John Mayer|Ben Harper|Guster|Dispatch|Counting Crows|Hootie & the Blowfish|Jason Mraz|Ed Sheeran|James Taylor|Tracy Chapman",
  "Jam bands":
    "Dave Matthews Band|Goose|Phish|The String Cheese Incident|Widespread Panic|Blues Traveler|Grateful Dead|Allman Brothers Band|Béla Fleck and the Flecktones",
  "Funky grooves":
    "Dave Matthews Band|Remi Wolf|Vulfpeck|Jungle|Breakbot|Thundercat|Chromeo|Jamiroquai|Prince|Parcels|Tom Misch|Bruno Mars|Red Hot Chili Peppers|Daft Punk",
  "Playful pop":
    "Remi Wolf|BENEE|Dominic Fike|Chappell Roan|Clairo|Rex Orange County|Lily Allen|Dua Lipa|Gwen Stefani|Charli XCX|Doja Cat",
  "Alt pop":
    "Remi Wolf|Rina Sawayama|Lava La Rue|Clairo|PinkPantheress|Lorde|Billie Eilish|Halsey|Melanie Martinez|Lana Del Rey|Florence + The Machine",
}))
  for (const name of names.split("|")) (editorial[normalize(name)] ??= []).push(trait);
export function traits(t: Track) {
  const f = t.features;
  return [
    ...(editorial[byArtist(t)] || []),
    ...(f?.length
      ? [
          f[1] >= 7 ? "High energy" : f[1] <= 4 ? "Low energy" : "",
          f[2] >= 5 ? "Acoustic" : "",
          f[3] >= 7 ? "Danceable" : "",
          f[4] >= 5 ? "Instrumental" : "",
        ].filter(Boolean)
      : []),
    ...(t.tags || []),
  ];
}
export function findSeeds(pool: Track[], q: string): Seed[] {
  const hits = searchLibrary(pool, q);
  const asArtist = ({ track }: { track: Track }) => ({ track, song: false });
  const asSong = ({ track }: { track: Track }) => ({ track, song: true });
  if (hits[0]?.rank === 5) {
    const exact = hits.filter((hit) => hit.rank === 5);
    const id = byArtist(exact[0].track);
    // "Dave" should still offer Dave Matthews Band, and "Magic" the song.
    const others = unique(
      hits.filter((hit) => hit.rank === 3),
      (hit) => byArtist(hit.track),
    ).slice(0, 2);
    const songs = hits.filter((hit) => hit.rank === 4).slice(0, 2);
    return [
      asArtist(exact[0]),
      ...others.map(asArtist),
      ...songs.map(asSong),
      ...exact.filter((hit) => byArtist(hit.track) === id).slice(0, 6).map(asSong),
    ];
  }
  const artists = unique(
    hits.filter((h) => h.rank === 3 || h.rank === 2),
    (h) => byArtist(h.track),
  ).slice(0, 4);
  let songs = hits.filter((h) => h.rank === 4 || h.rank === 1).slice(0, 5);
  // A near miss like "radiohed" lists that artist's songs too.
  if (!songs.length && artists.length)
    songs = hits.filter((h) => byArtist(h.track) === byArtist(artists[0].track)).slice(0, 6);
  return (
    hits[0]?.rank === 4
      ? [...songs.map(asSong), ...artists.map(asArtist)]
      : [...artists.map(asArtist), ...songs.map(asSong)]
  ).slice(0, 8);
}
function distance(a: number[], b: number[]) {
  return Math.min(
    1,
    Math.abs(a[0] - b[0]) / 120 + a.slice(1).reduce((n, x, i) => n + Math.abs(x - b[i + 1]), 0) / 36,
  );
}
function jitter(value: string, salt: number) {
  let h = salt + 1;
  for (const c of value) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) / 4294967296;
}
export function recommend(
  pool: Track[],
  { seeds, mode, trait, feedback, related = {}, salt = 0, full = (t) => !!t.video || !!t.uri }: Options,
): PickSong[] {
  if (!seeds.length) return [];
  const excluded = new Set([...seeds.map((s) => byArtist(s.track)), ...feedback.blocked]);
  const videos = new Set(seeds.map((s) => s.track.video).filter(Boolean));
  const hidden = new Set([
    ...feedback.known,
    ...feedback.recent,
    ...feedback.liked,
    ...seeds.map((s) => key(s.track)),
  ]);
  const likes = new Set(feedback.liked);
  const recent = new Set(feedback.recent.slice(0, 20));
  const recentArtists = new Set<string>();
  const skipped = new Set(feedback.skippedArtists);
  const frequency = new Map<string, number>();
  const positives = new Map<string, number>();
  for (const song of pool) {
    const trackId = key(song);
    for (const tag of song.tags || []) frequency.set(tag, (frequency.get(tag) || 0) + 1);
    if (recent.has(trackId)) recentArtists.add(byArtist(song));
    if (likes.has(trackId)) {
      for (const tag of traits(song)) positives.set(tag, (positives.get(tag) || 0) + 1);
    }
  }
  const inputs = seeds.map(({ track, song }) => ({
    track,
    song,
    id: byArtist(track),
    tags: traits(track),
  }));
  const scored = [];
  for (const track of pool) {
    const id = byArtist(track);
    if (
      excluded.has(id) ||
      hidden.has(key(track)) ||
      videos.has(track.video) ||
      track.format ||
      track.title.endsWith(" top track")
    )
      continue;
    const tags = unique(traits(track), (tag) => tag);
    const favored = trait && tags.includes(trait);
    const connections = inputs
      .map((s) => {
        const shared = s.tags.filter((g) => tags.includes(g));
        const scene = groups.some((group) => group.has(id) && group.has(s.id));
        // Providers list the closest artists first.
        const place = related[s.id]?.indexOf(id) ?? -1;
        const linked = place >= 0;
        const genre = track.genre === s.track.genre && track.genre !== "Other";
        const delta =
          (s.song || s.track.genre === "Other") && s.track.features?.length && track.features?.length
            ? distance(s.track.features, track.features)
            : null;
        const match = shared.filter(
          (g) => !["High energy", "Low energy", "Danceable", "Acoustic", "Instrumental"].includes(g),
        );
        // Common tags like pop offer weaker evidence than a specific shared style.
        const specificity = (tag: string) =>
          Math.min(12, 1.5 * Math.log2(1 + pool.length / (frequency.get(tag) || 1)));
        match.sort((a, b) => specificity(b) - specificity(a));
        const sonic =
          delta !== null &&
          delta < 0.22 &&
          Math.abs(track.features![0] - s.track.features![0]) < 14 &&
          Math.abs(track.features![1] - s.track.features![1]) <= 2;
        const reason = sonic
          ? "Similar tempo and energy to " + s.track.title
          : linked
            ? "Related to " + s.track.artist
            : match.length
              ? "Shares " + match.slice(0, 2).join(" and ").toLowerCase() + " with " + s.track.artist
              : scene
                ? "From the same scene as " + s.track.artist
                : genre
                  ? "More " + track.genre + " like " + s.track.artist
                  : delta !== null && delta < 0.14
                    ? "Similar rhythmic and acoustic profile to " + s.track.title
                    : "";
        const score =
          (linked ? 32 - Math.min(12, place * 0.6) : scene ? 21 : 0) +
          // A direct relation with no style labels is missing data, not a mismatch. It should
          // trail well-matched relations but still beat artists that only share a tag.
          (linked && !match.length && !track.tags?.length
            ? 28
            : Math.min(34, match.reduce((sum, tag) => sum + specificity(tag), 0) + (genre ? 6 : 0))) +
          (delta === null ? 0 : 20 * (1 - delta) ** 3);
        return { seed: s.id, reason, score: reason ? score : 0 };
      })
      .sort((a, b) => b.score - a.score);
    if (!connections[0].reason) continue;
    const affinity =
      connections[0].score + connections.slice(1).reduce((sum, c) => sum + c.score * 0.65, 0);
    const personal = tags.reduce((sum, tag) => sum + Math.min(3, positives.get(tag) || 0), 0);
    const score =
      affinity -
      (skipped.has(id) ? 45 : 0) -
      (recentArtists.has(id) ? 18 : 0) +
      (connections[0].score > 6 ? 25 : 0) +
      (favored ? 85 : 0) +
      Math.min(15, personal * 3) +
      (full(track) ? 22 : 0);
    const reason = favored ? "Picked for " + trait.toLowerCase() : connections[0].reason;
    const random = jitter(key(track), salt);
    scored.push({
      track,
      id,
      reason,
      seed: connections[0].seed,
      close: score + random * 0.8,
      deep: score * 0.58 + track.depth * 0.42 + random * 4,
      wild: score * 0.55 + random * 25 + track.depth * 0.08,
    });
  }
  const selected: PickSong[] = [];
  const represented = new Set<string>();
  for (const kind of (mode === 1
    ? ["close", "close", "close", "deep", "wild"]
    : Array(5).fill(["close", "close", "deep", "wild"][mode])) as ("close" | "deep" | "wild")[]) {
    let winner;
    let best = -Infinity;
    for (const item of scored) {
      if (excluded.has(item.id) || videos.has(item.track.video)) continue;
      const value = item[kind] + (inputs.length > 1 && !represented.has(item.seed) ? 20 : 0);
      if (value > best) {
        winner = item;
        best = value;
      }
    }
    if (!winner) break;
    represented.add(winner.seed);
    selected.push({ track: winner.track, reason: winner.reason });
    excluded.add(winner.id);
    if (winner.track.video) videos.add(winner.track.video);
  }
  return selected;
}
