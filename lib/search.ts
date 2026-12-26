import type { Track } from "./music";

// Everything here is pure, so the browser, API routes and tests share one matcher.
const letters: Record<string, string> = { $: "s", ø: "o", æ: "ae", œ: "oe", ß: "ss", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i" };
/** Lower-case words with accents, apostrophes and stylized characters folded away. */
export function words(input: string) {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f'’‘`´]/g, "")
      .replace(/[$øæœßłđðþı]/g, (c) => letters[c])
      // P!nk, but not "Wham!" or "Help! I'm Alive".
      .replace(/(?<=\p{L})!(?=\p{L})/gu, "i")
      .replace(/&|\+/g, " and ")
      .match(/[\p{L}\p{N}]+/gu) || []
  );
}
export const fold = (input: string) => words(input).join("");
const withoutThe = (list: string[]) => (list.length > 1 && list[0] === "the" ? list.slice(1) : list);
/** Song title without credits, versions and remaster notes. */
export const coreTitle = (title: string) =>
  title.replace(/\s+-\s+.*$/, "").replace(/\s*[([].*$/, "") || title;

/** Edit distance counting swapped neighbours as one mistake. Returns limit + 1 when exceeded. */
export function distance(a: string, b: string, limit = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2] + 1);
      row[j] = cost;
      if (cost < best) best = cost;
    }
    if (best > limit) return limit + 1;
    before = previous;
    previous = row;
  }
  return Math.min(limit + 1, previous[b.length]);
}
/** Typos allowed for a word or name. Short names must match exactly. */
export const tolerance = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : length < 13 ? 2 : 3);

/** How well a provider's name answers the query, from 0 to 1. */
export function similarity(query: string, name: string) {
  const a = withoutThe(words(query)).join("");
  const b = withoutThe(words(name)).join("");
  if (!a || !b) return 0;
  // "be sweet" is a slightly worse match for "Besweet" than for "Be Sweet".
  if (a === b) return withoutThe(words(query)).join(" ") === withoutThe(words(name)).join(" ") ? 1 : 0.95;
  const limit = tolerance(a.length);
  const edits = distance(a, b, limit);
  if (edits <= limit) return 0.92 - edits * 0.06;
  if (b.startsWith(a)) return 0.55 + 0.25 * (a.length / b.length);
  if (a.length > 2 && b.includes(a)) return 0.4 + 0.2 * (a.length / b.length);
  return 0;
}
/** Song similarity accepts "title", "title artist", "artist title" and "title by artist". */
export function songSimilarity(query: string, song: { artist: string; title: string }) {
  const title = coreTitle(song.title);
  return Math.max(
    similarity(query, title),
    ...[`${title} ${song.artist}`, `${song.artist} ${title}`, `${title} by ${song.artist}`].map((text) =>
      similarity(query, text) > 0.7 ? Math.min(1, similarity(query, text) + 0.03) : 0,
    ),
  );
}

type Fields = {
  artist: string;
  bare: string;
  title: string;
  core: string;
  initials: string;
  artistWords: string[];
  titleWords: string[];
};
// Tracks are immutable in the catalog, so folded text is reused across keystrokes.
const folded = new WeakMap<Track, Fields>();
function fieldsOf(track: Track) {
  let fields = folded.get(track);
  if (!fields) {
    const artistWords = words(track.artist);
    const titleWords = words(track.title);
    const bare = withoutThe(artistWords);
    fields = {
      artistWords,
      titleWords,
      artist: artistWords.join(""),
      bare: bare.join(""),
      title: titleWords.join(""),
      core: fold(coreTitle(track.title)),
      initials: bare.length > 2 ? bare.map((w) => w[0]).join("") : "",
    };
    folded.set(track, fields);
  }
  return fields;
}

const aliases: Record<string, string> = {
  dmb: "Dave Matthews Band",
  atcq: "A Tribe Called Quest",
  kglw: "King Gizzard & the Lizard Wizard",
  bsb: "Backstreet Boys",
  rhcp: "Red Hot Chili Peppers",
  ratm: "Rage Against The Machine",
  qotsa: "Queens of the Stone Age",
  nin: "Nine Inch Nails",
  umo: "Unknown Mortal Orchestra",
};
export function artistQuery(input: string) {
  const trimmed = input.trim();
  return aliases[fold(trimmed)] || trimmed;
}

/**
 * rank 5 exact artist, 4 exact song, 3 artist starts with the query or is a close
 * misspelling, 2 artist contains the query, 1 any other song match.
 */
export type Hit = { track: Track; rank: number; edits: number };

const wordIndex = new WeakMap<Track[], Map<string, Set<number>>>();
function vocabulary(list: Track[]) {
  let index = wordIndex.get(list);
  if (!index) {
    index = new Map();
    for (let i = 0; i < list.length; i++) {
      const { artistWords, titleWords } = fieldsOf(list[i]);
      for (const word of [...artistWords, ...titleWords]) {
        const rows = index.get(word);
        if (rows) rows.add(i);
        else index.set(word, new Set([i]));
      }
    }
    wordIndex.set(list, index);
  }
  return index;
}
/** Tracks containing every query word, allowing typos. Finds "radiohed creap". */
function byWords(list: Track[], query: string[]): Hit[] {
  const index = vocabulary(list);
  let rows: Map<number, number> | undefined;
  for (const [position, word] of query.entries()) {
    const limit = Math.min(2, tolerance(word.length));
    const found = new Map<number, number>();
    index.forEach((tracks, candidate) => {
      const prefix = position === query.length - 1 && word.length > 1 && candidate.startsWith(word);
      const edits = prefix ? 0 : distance(word, candidate, limit);
      if (edits > limit) return;
      tracks.forEach((row) => {
        if (rows && !rows.has(row)) return;
        found.set(row, Math.min(edits, found.get(row) ?? Infinity));
      });
    });
    found.forEach((edits, row) => found.set(row, edits + (rows?.get(row) || 0)));
    rows = found;
    if (!rows.size) return [];
  }
  return Array.from(rows || [], ([row, edits]) => {
    const { artistWords } = fieldsOf(list[row]);
    const onlyArtist = query.every((word) =>
      artistWords.some((w) => w.startsWith(word) || distance(word, w, 2) <= Math.min(2, tolerance(word.length))),
    );
    return { track: list[row], edits, rank: onlyArtist ? 2 : 1 };
  });
}

export function searchLibrary(list: Track[], input: string): Hit[] {
  const query = words(artistQuery(input));
  const text = query.join("");
  if (!text) return [];
  const bare = withoutThe(query).join("");
  const spoken = query.filter((word) => word !== "by").join("");
  const hits: Hit[] = [];
  const limit = tolerance(bare.length);
  const typos: Hit[] = [];
  const artistEdits = new Map<string, number>();
  for (const track of list) {
    const f = fieldsOf(track);
    let rank = 0;
    if (f.artist === text || f.bare === bare) rank = 5;
    else if (
      f.title === text ||
      f.core === text ||
      [text, spoken].some((q) => q === f.artist + f.core || q === f.core + f.artist || q === f.artist + f.title || q === f.title + f.artist)
    )
      rank = 4;
    else if (f.artist.startsWith(text) || f.bare.startsWith(bare) || (text.length > 2 && f.initials === text)) rank = 3;
    else if (f.artist.includes(text)) rank = 2;
    else if (f.title.includes(text) || (f.artist + f.title).startsWith(text)) rank = 1;
    if (rank) hits.push({ track, rank, edits: 0 });
    else if (limit) {
      let edits = artistEdits.get(f.bare);
      if (edits === undefined) artistEdits.set(f.bare, (edits = distance(bare, f.bare, limit)));
      if (edits <= limit) typos.push({ track, rank: 3, edits });
      else if ((edits = distance(text, f.core, limit)) <= limit) typos.push({ track, rank: 1, edits });
    }
  }
  // Loose matching only helps when nothing already matches as typed.
  if (!hits.some((hit) => hit.rank >= 3)) {
    hits.push(...typos);
    if (query.length > 1) hits.push(...byWords(list, query));
  }
  hits.sort(
    (a, b) =>
      b.rank - a.rank ||
      a.edits - b.edits ||
      // Better-known names first. Within an artist the catalog order stands.
      (a.rank === 5 ? 0 : a.track.depth - b.track.depth) ||
      Number(!!b.track.video) - Number(!!a.track.video),
  );
  const seen = new Set<string>();
  return hits.filter(({ track }) => {
    const id = [track.artist, track.title, track.format].join("::").toLowerCase();
    return !seen.has(id) && seen.add(id);
  });
}
