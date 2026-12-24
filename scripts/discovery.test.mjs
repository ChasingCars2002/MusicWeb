import { build } from "esbuild";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
const code = await build({
  stdin: {
    contents:
      'export * from "./lib/directory"; export * from "./lib/music"; export * from "./lib/recommend"',
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const { byArtist, normalize, key, unpack, buildDirectory, findSeeds, recommend, emptyFeedback } =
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
  ...Array.from({ length: 40 }, (_, i) => leads[170 + 47 * i].artist),
];
for (const name of sample) {
  const track = byName.get(normalize(name));
  assert.ok(track, name);
  for (const song of [true, false]) {
    const picks = batch(track, song);
    if (picks.length === 5) complete++;
    assert.equal(new Set(picks.map((p) => byArtist(p.track))).size, picks.length);
    assert.ok(picks.every((p) => p.reason && byArtist(p.track) !== byArtist(track)));
    const videos = picks.map((p) => p.track.video).filter(Boolean);
    assert.equal(new Set(videos).size, videos.length);
  }
}
console.log(complete, "of 100 seed searches produced five distinct recommendations");
assert.ok(complete >= 90);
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
