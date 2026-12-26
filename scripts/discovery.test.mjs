import { build } from "esbuild";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
const code = await build({
  stdin: {
    contents:
      'export * from "./lib/directory"; export * from "./lib/music"; export * from "./lib/recommend"; export { POST as lookup } from "./app/api/discover/route"',
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const { lookup, byArtist, normalize, key, unpack, buildDirectory, findSeeds, recommend, emptyFeedback, fitsFilters, noFilters, depthBands, openInSpotify } =
  await import(
    "data:text/javascript;base64," + Buffer.from(code.outputFiles[0].contents).toString("base64")
  );
const { tracks, leads, byName } = buildDirectory(
  unpack(JSON.parse(readFileSync("public/artists.json", "utf8"))),
);
function batch(track, song = false, trait = "", mode = 1, feedback = emptyFeedback) {
  return recommend(tracks, { seeds: [{ track, song }], mode, trait, feedback });
}
let complete = 0;
const recommended = new Set();
let videosFound = 0, broadOnly = 0;
const indexedStart = leads.findIndex(t => t.artist === "$NOT");
assert.ok(indexedStart >= 0);
const sample = [
  "Dave Matthews Band",
  "Remi Wolf",
  "Radiohead",
  "Beyoncé",
  "Nirvana",
  "Goose",
  "Tame Impala",
  "Dave",
  "Taylor Swift",
  "Nas",
  ...Array.from({ length: 40 }, (_, i) => leads[indexedStart + 50 + 47 * i].artist),
];
for (const name of sample) {
  const track = byName.get(normalize(name));
  assert.ok(track, name);
  for (const song of [true, false]) {
    const picks = batch(track, song);
    for(const {track,reason} of picks){
      recommended.add(byArtist(track));
      if(track.video||track.uri) videosFound++;
      if(reason.startsWith("More ")) broadOnly++;
    }
    if (picks.length === 5) complete++;
    assert.equal(new Set(picks.map((p) => byArtist(p.track))).size, picks.length);
    assert.ok(picks.every((p) => p.reason && byArtist(p.track) !== byArtist(track)));
    const videos = picks.map((p) => p.track.video).filter(Boolean);
    assert.equal(new Set(videos).size, videos.length);
  }
}
console.log(complete, "of 100 seed searches produced five distinct recommendations");
assert.equal(complete, 100);
console.log({distinct:recommended.size,videosFound,broadOnly});
const dmb = byName.get("davematthewsband");
assert.ok(!byName.get("dave").tags.includes("jam band"));
assert.equal(findSeeds(tracks, "remi wolfe")[0].track.artist, "Remi Wolf");
assert.equal(findSeeds(tracks, "Crash Into Me")[0].song, true);
assert.notDeepEqual(batch(dmb, false, "Acoustic songwriting"), batch(dmb, false, "Jam bands"));
assert.notDeepEqual(
  batch(dmb, true),
  batch(
    tracks.find((t) => t.title === "Ants Marching"),
    true,
  ),
);
const list = batch(dmb);
const again = batch(dmb, false, "", 1, { ...emptyFeedback, blocked: list.map((p) => byArtist(p.track)) });
assert.ok(again.every((p) => !list.some((prev) => prev.track.artist === p.track.artist)));
const next = batch(dmb, false, "", 1, { ...emptyFeedback, recent: list.map((p) => key(p.track)) });
assert.ok(next.every((p) => !list.some((prev) => key(prev.track) === key(p.track))));
console.log("Passed aliases, traits, distinct artists, suppression and repeat checks");
const disliked = list.map((p) => byArtist(p.track));
const adjusted = batch(dmb, false, "", 1, { ...emptyFeedback, skippedArtists: disliked });
assert.ok(adjusted.some(({track}) => !disliked.includes(byArtist(track))));
console.log(leads.length, "artists in the merged library");

const spiro = byName.get("siennaspiro");
for (const q of ["sienna spiro", "SIÉNNA  SPIRO", "siena spiro"]) {
  const hits = findSeeds(tracks, q);
  assert.equal(hits[0].track.artist, "Sienna Spiro");
  assert.equal(hits[0].song, false);
  assert.equal(hits.filter(h => h.song).length, 6);
}
for (const q of ["Die on this Hill", "Die on this Hill – Sienna Spiro", "Sienna Spiro: Die on this Hill"]) {
  const hit = findSeeds(tracks, q)[0];
  assert.equal(hit.track.title, "Die On This Hill");
  assert.equal(hit.track.artist, spiro.artist);
  assert.ok(hit.song);
}
const soul = batch(spiro);
console.log(soul.map(p => [p.track.artist,p.reason]));
assert.equal(soul.length, 5);
assert.ok(soul.some(p => ["Adele","Amy Winehouse","RAYE","Sam Smith"].includes(p.track.artist)));
assert.ok(soul.every(p => p.track.artist !== spiro.artist));
const mix = recommend(tracks, {seeds: [spiro,byName.get("nirvana")].map(track => ({track,song:false})),mode:1,trait:"",feedback:emptyFeedback});
for(const name of ["Sienna Spiro","Nirvana"]) assert.ok(mix.some(p=>p.reason.includes(name)),name);
assert.ok(videosFound >= 475);
assert.ok(recommended.size >= 240);

const deep = batch(spiro, false, "", 2);
assert.ok(deep.some(p => p.track.depth >= 60));
assert.ok(deep.reduce((n,p) => n + p.track.depth, 0) > batch(spiro, false, "", 0).reduce((n,p) => n + p.track.depth, 0));
const consumed = soul.map(p => key(p.track));
const filtered = batch(spiro, false, "", 1, {
  ...emptyFeedback, known: consumed.slice(0,2), liked: consumed.slice(2,4), recent: consumed.slice(4),
});
assert.equal(filtered.length, 5);
assert.ok(filtered.every(p => !consumed.includes(key(p.track))));
assert.equal(findSeeds(tracks, "sienna spiro die on")[0].track.title, "Die On This Hill");

// Recent artists are indexed, and house acts lead to each other.
for (const name of ["maxstyler", "oddmob", "chappellroan", "doechii"]) assert.ok(byName.get(name), name);
const scene = batch(byName.get("maxstyler"));
assert.equal(scene.length, 5);
assert.ok(scene.every(p => p.track.tags.some(tag => /house/.test(tag))));

assert.equal(tracks.filter(t => fitsFilters(t, noFilters)).length, tracks.length);
const tens = tracks.filter(t => fitsFilters(t, { era: 2010, band: "Deep cuts", genres: ["Electronic", "Latin"] }));
assert.ok(tens.length > 0);
assert.ok(tens.every(t => t.year >= 2010 && t.year < 2020 && t.depth >= 60 && ["Electronic", "Latin"].includes(t.genre)));
// Every song belongs to exactly one obscurity band.
assert.ok(tracks.every(t => depthBands.filter(b => fitsFilters(t, { ...noFilters, band: b.label })).length === 1));
assert.equal(openInSpotify({ artist: "A&B", title: "Song (feat. C)" }), "https://open.spotify.com/search/A%26B%20Song");
assert.equal(openInSpotify({ artist: "A", title: "B", uri: "spotify:track:3qhf5WajCHsJibQ7cQ2qYS" }), "https://open.spotify.com/track/3qhf5WajCHsJibQ7cQ2qYS");

const realFetch = globalThis.fetch;
try {
  globalThis.fetch = async () => Response.json({
    artists: [{name: "Unrelated artist", id: "123"}],
    data: [{artist: {name: "Unrelated artist", id: 456}, album: {id: 789}, title: "Song"}],
  });
  const result = await lookup(new Request("https://example.invalid/discover", {
    method: "POST", body: JSON.stringify({artist: "Artist missing from catalog"}),
  }));
  assert.equal(result.status, 404);
} finally {
  globalThis.fetch = realFetch;
}
console.log("Passed artist resolution, provider mismatch, blended seeds and deep cut checks");
