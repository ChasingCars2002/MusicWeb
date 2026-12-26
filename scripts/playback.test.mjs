import { build } from "esbuild";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const code = await build({
  stdin: {
    contents:
      'export * from "./lib/directory"; export * from "./lib/music"; export * from "./lib/search"; export * from "./lib/playback"; export { findSeeds } from "./lib/recommend"; export { POST as discover } from "./app/api/discover/route"; export { bestMatch, searchOnline } from "./lib/providers"; export { startPreview, startSpotifyEmbed, startYouTube } from "./lib/engines"',
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: "node",
  format: "esm",
});
const app = await import(
  "data:text/javascript;base64," + Buffer.from(code.outputFiles[0].contents).toString("base64")
);
const { tracks } = app.buildDirectory(app.unpack(JSON.parse(readFileSync("public/artists.json", "utf8"))));
const top = (q) => app.findSeeds(tracks, q)[0];

test("search forgives typos, stylized names, initials and word order", () => {
  for (const [query, artist] of Object.entries({
    radiohed: "Radiohead",
    beatles: "The Beatles",
    pink: "P!nk",
    acdc: "AC/DC",
    "asap rocky": "A$AP Rocky",
    rhcp: "Red Hot Chili Peppers",
    "fleetwod mac": "Fleetwood Mac",
    "earth wind fire": "Earth, Wind & Fire",
    "simon and garfunkel": "Simon & Garfunkel",
    "sigur ros": "Sigur Rós",
    "mathews band dave": "Dave Matthews Band",
  })) {
    assert.equal(top(query)?.track.artist, artist, query);
    assert.equal(top(query).song, false, query);
  }
  for (const query of ["creep by radiohead", "radiohed creap", "Radiohead - Creep"]) {
    assert.equal(top(query)?.track.title, "Creep", query);
    assert.equal(top(query).song, true, query);
  }
  assert.equal(top("zzqqxx"), undefined);
  // Short names must not drift to a neighbor.
  assert.equal(top("sza").track.artist, "SZA");
});
test("an exact name still offers longer names", () => {
  assert.ok(app.findSeeds(tracks, "dave").some((s) => s.track.artist === "Dave Matthews Band"));
});
test("every indexed track can start on at least one full player without a key", () => {
  const none = { youtubeSearch: false, spotifySearch: false };
  const index = app.unpack(JSON.parse(readFileSync("public/artists.json", "utf8")));
  assert.ok(index.every((t) => app.playbackPlan(t, "youtube", none)[0] !== "preview"));
  assert.ok(tracks.filter((t) => app.playbackPlan(t, "spotify", none)[0] === "spotify").length > 25000);
});
test("playback order follows the choice and keeps the other service as backup", () => {
  const none = { youtubeSearch: false, spotifySearch: false };
  const both = { video: "abcdefghijk", uri: "spotify:track:0d28khcov6AiegSCpG5TuT", artist: "A", title: "B" };
  assert.deepEqual(app.playbackPlan(both, "youtube", none), ["youtube", "spotify", "preview"]);
  assert.deepEqual(app.playbackPlan(both, "spotify", none), ["spotify", "youtube", "preview"]);
  assert.deepEqual(app.playbackPlan({ ...both, uri: undefined }, "spotify", none), ["youtube", "preview"]);
  assert.deepEqual(app.playbackPlan({ ...both, linked: true }, "spotify", none), ["youtube", "spotify", "preview"]);
  assert.deepEqual(app.playbackPlan({ ...both, format: "Live sessions" }, "spotify", none), ["youtube"]);
  assert.deepEqual(app.playbackPlan({ artist: "A", title: "B" }, "youtube", none), ["preview"]);
});

function mock(routes, run) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    for (const [part, body] of Object.entries(routes)) if (String(url).includes(part)) return Response.json(body);
    throw new Error("offline");
  };
  return Promise.resolve(run()).finally(() => (globalThis.fetch = real));
}
const post = async (body) => {
  const res = await app.discover(new Request("https://x.invalid", { method: "POST", body: JSON.stringify(body) }));
  return { status: res.status, ...(await res.json()) };
};
test("online search tells songs from artists and survives failing providers", async () => {
  await mock(
    {
      "search/artist": { data: [{ name: "Nova Kin", id: 2, nb_fan: 10 }] },
      "deezer.com/search?": {
        data: [{ artist: { name: "Nova Kin", id: 2 }, title: "Moonlit Gravel (Remastered)", rank: 9, album: { id: 1 } }],
      },
    },
    async () => {
      const song = await app.searchOnline("moonlit gravel");
      assert.equal(app.bestMatch("moonlit gravel", song).song.artist, "Nova Kin");
      const artist = await app.searchOnline("nova kinn");
      assert.equal(app.bestMatch("nova kinn", artist).artist.name, "Nova Kin");
      assert.equal(app.bestMatch("something else", artist), undefined);
    },
  );
  await mock({}, () => assert.rejects(app.searchOnline("no network here"), /unavailable/));
});
test("a misspelled artist resolves, merges sources and ranks agreement first", async () => {
  await mock(
    {
      "search/artist": { data: [{ name: "Velvet Harbour", id: 7, nb_fan: 900 }] },
      "artist/7/related": { data: [{ name: "Only Deezer", id: 8 }, { name: "Both Agree", id: 9 }] },
      "artist/7/top": { data: [{ artist: { name: "Velvet Harbour", id: 7 }, title: "Tide", rank: 5, album: { id: 3 } }] },
      "ws/2/artist/?": { artists: [{ id: "mb-1", name: "Velvet Harbour", tags: [{ name: "dream pop", count: 2 }] }] },
      "similar-artists": [{ name: "Both Agree", score: 5 }],
    },
    async () => {
      const data = await post({ artist: "velvet harbor" });
      assert.equal(data.track.artist, "Velvet Harbour");
      assert.equal(data.track.title, "Tide");
      assert.deepEqual(data.track.tags, ["dream pop"]);
      assert.equal(data.neighbors[0].artist, "Both Agree");
    },
  );
});

const events = Object.fromEntries(["playing", "time", "ended", "blocked", "failed"].map((name) => [name, () => {}]));
const swap = (t, values) => {
  for (const [name, value] of Object.entries(values)) {
    const had = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    t.after(() => (had ? Object.defineProperty(globalThis, name, had) : delete globalThis[name]));
  }
};

test("a player abandoned while its API loads leaves the new player alone", async (t) => {
  swap(t, {
    window: globalThis,
    document: { createElement: () => ({ remove() {} }), head: { append() {} } },
    location: { origin: "https://example.com" },
    YT: { Player: function () { throw new Error("YouTube started anyway"); } },
  });
  for (const [start, callback, api] of [
    [(host, active) => app.startYouTube(host, "video", 0, 50, active, events), "onYouTubeIframeAPIReady"],
    [
      (host, active) => app.startSpotifyEmbed(host, "spotify:track:1", 0, active, events),
      "onSpotifyIframeApiReady",
      { createController() { throw new Error("Spotify started anyway"); } },
    ],
  ]) {
    let live = true;
    let replaced = 0;
    const opening = start({ replaceChildren: () => replaced++ }, () => live);
    live = false;
    globalThis[callback](api);
    await assert.rejects(opening, /Cancelled/);
    assert.equal(replaced, 0, callback);
  }
});

test("a preview that times out or is abandoned never starts later", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let audio;
  swap(t, {
    Audio: class {
      plays = 0;
      constructor() { audio = this; }
      play() { this.plays++; return Promise.resolve(); }
      pause() {}
      removeAttribute() {}
    },
  });
  const slow = app.startPreview("clip", 50, () => true, events);
  t.mock.timers.tick(10001);
  await assert.rejects(slow, /too long/);
  audio.oncanplay?.();
  assert.equal(audio.plays, 0);
  const abandoned = app.startPreview("clip", 50, () => false, events);
  audio.oncanplay();
  await assert.rejects(abandoned, /Cancelled/);
  assert.equal(audio.plays, 0);
});
