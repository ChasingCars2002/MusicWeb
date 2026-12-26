import { request } from "@/lib/transport";
import starters from "./starters.json";
import { coreTitle } from "./search";

export type Track = {
  artist: string;
  title: string;
  genre: string;
  features?: number[];
  mbid?: string;
  year: number;
  depth: number;
  cover: string;
  portrait?: string;
  video?: string;
  linked?: boolean;
  uri?: string;
  deezer?: number;
  duration?: number;
  format?: string;
  tags?: string[];
  relation?: string;
};

export type Settings = { youtube: string; lastfm: string; spotify: string };
export const genres = [
  "Psych Pop",
  "Indie Rock",
  "Electronic",
  "Funk & Soul",
  "Hip-Hop",
  "Pop",
  "Rock & Metal",
  "Country & Folk",
  "Latin",
  "Jazz & Blues",
  "Global",
  "Other",
];
export const colors = [
  "#ac83ff",
  "#65dfc2",
  "#6abaff",
  "#ffad64",
  "#ff79b0",
  "#ffa2ee",
  "#fa776c",
  "#f6cf64",
  "#8eaaef",
  "#ed966e",
  "#89da80",
  "#a5a9bc",
];
export const color = (track: Track) => colors[Math.max(0, genres.indexOf(track.genre))];
const assetRoot = process.env.NEXT_PUBLIC_STATIC_SITE === "true" ? "./public/" : "/";
export const cover = (id: number) => assetRoot + "cover-" + id + ".webp";
export const seeds = [
  "90s Boom Bap",
  "Indie Funk & Nu-Disco",
  "Underground Electronic",
  "Classic Rock & Psych",
  "Jam Bands & Acoustic Rock",
  "Alt-Pop & Indie Soul",
];
export const formats = ["Studio tracks", "Live sessions", "Albums & mixes"];
export const key = (t: Track) => [t.artist, t.title, t.format || formats[0]].join("::").toLowerCase();
export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
export function unique<T>(items: T[], id: (item: T) => string) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const value = id(item);
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}
export const byArtist = (track: Track) => normalize(track.artist);

export { artistQuery, searchLibrary } from "./search";
export const groupFor = (tag: string) => {
  if (!tag) return "Other";
  if (/latin|reggaeton|mexican|sertanejo|cumbia|salsa|bachata|brazil|pagode/i.test(tag)) return genres[8];
  if (/afrobeats|bollywood|punjabi|filmi|desi|reggae|dancehall|bhangra/i.test(tag)) return genres[10];
  if (/hip.hop|\brap\b|boom bap|drill|trap/i.test(tag)) return genres[4];
  if (/jazz|blues/i.test(tag)) return genres[9];
  if (/country|folk|bluegrass|americana/i.test(tag)) return genres[7];
  if (/funk|soul|disco|r&b/i.test(tag)) return genres[3];
  if (/electro|techno|ambient|house|edm|trance|dubstep|phonk|drum and bass/i.test(tag)) return genres[2];
  if (/psych|dream|synth.pop/i.test(tag)) return genres[0];
  if (/indie|shoegaze/i.test(tag)) return genres[1];
  if (/rock|metal|punk|grunge|jam band/i.test(tag)) return genres[6];
  if (/pop|idol/i.test(tag)) return genres[5];
  return "Other";
};

// Each entry remains usable without a metadata service. Depth is an editorial
// estimate on a 0 (mainstream) to 100 (deep cut) scale.
type Entry = [string, string, number, number, number, string?, number?];
const records: Entry[][] = [
  [
    ["Tame Impala", "The Less I Know The Better", 2015, 0, 15, "2SUwOgmvzK4", 216],
    ["Mac DeMarco", "Chamber of Reflection", 2014, 1, 28, "pQsF3pzOc54", 232],
    ["MGMT", "Electric Feel", 2007, 0, 19, "MmZexg8sxyk", 230],
    ["Pond", "Paint Me Silver", 2017, 0, 76, "5Xml6eYn5Eg"],
    ["Khruangbin", "Time (You and I)", 2020, 3, 39, "oc50wHexbwg"],
    ["Glass Animals", "Gooey", 2014, 2, 25, "IIA1XQnAv5s"],
    ["Melody’s Echo Chamber", "I Follow You", 2012, 0, 68],
    ["Air", "La femme d’argent", 1998, 2, 51],
    ["King Gizzard & the Lizard Wizard", "Work This Time", 2014, 1, 57],
    ["Toro y Moi", "Ordinary Pleasure", 2019, 3, 59],
    ["Beach House", "Space Song", 2015, 1, 31, "RBtlPT23PTM"],
    ["Unknown Mortal Orchestra", "Multi-Love", 2015, 0, 55, "bEtDVy55shI"],
    ["Daft Punk", "Instant Crush", 2013, 2, 12, "a5uQMwRMHcs"],
    ["Tyler, The Creator", "See You Again", 2017, 4, 17, "TGgcC5xg9YI"],
    ["Gorillaz", "Feel Good Inc.", 2005, 2, 13, "HyHNuVaZJ-k"],
    ["The Strokes", "Reptilia", 2003, 1, 22, "b8-tXG8KrWs"],
    ["Mild High Club", "Homage", 2016, 0, 65],
    ["Crumb", "Locket", 2017, 0, 58, "BqnG_Ei35JE"],
    ["Men I Trust", "Show Me How", 2018, 1, 41, "OZRYzH0Q0pU"],
    ["Temples", "Shelter Song", 2014, 0, 79],
    ["Jungle", "Back On 74", 2023, 3, 23, "q3lX2p_Uy9I"],
    ["The Marias", "No One Noticed", 2024, 1, 36],
    ["Still Woozy", "Goodie Bag", 2017, 0, 53],
    ["Babe Rainbow", "Something New", 2017, 0, 83],
    ["Washed Out", "Feel It All Around", 2009, 2, 64],
    ["Djo", "End of Beginning", 2022, 0, 26],
    ["Tame Impala", "Let It Happen", 2015, 0, 22, "pFptt7Cargc"],
    ["Tame Impala", "Borderline", 2020, 0, 17, "2g5xkLqIElU"],
    ["Phoenix", "1901", 2009, 1, 32],
    ["Yeah Yeah Yeahs", "Maps", 2003, 1, 33],
    ["The Shins", "New Slang", 2001, 1, 48],
    ["Interpol", "Evil", 2004, 1, 42],
    ["LCD Soundsystem", "All My Friends", 2007, 2, 38],
    ["Animal Collective", "My Girls", 2009, 0, 61],
    ["The Avalanches", "Since I Left You", 2000, 2, 51],
    ["Justice", "D.A.N.C.E.", 2007, 2, 29],
    ["Arctic Monkeys", "Fluorescent Adolescent", 2007, 1, 15],
    ["Hot Chip", "Ready for the Floor", 2008, 2, 48],
    ["Fontaines D.C.", "Starburster", 2024, 1, 36],
    ["Yard Act", "The Overload", 2022, 1, 64],
    ["Japanese Breakfast", "Be Sweet", 2021, 1, 42],
    ["Wet Leg", "Chaise Longue", 2021, 1, 39, "Zd9jeJk2UHQ"],
    ["The Last Dinner Party", "Nothing Matters", 2023, 1, 41],
    ["boygenius", "Not Strong Enough", 2023, 1, 32],
    ["Ethel Cain", "American Teenager", 2022, 0, 39],
    ["The Warning", "MORE", 2023, 1, 53],
    ["Magdalena Bay", "Image", 2024, 0, 54],
    ["Nation of Language", "Across That Fine Line", 2021, 2, 76],
    ["Geese", "Cowboy Nudes", 2023, 1, 67],
    ["King Hannah", "Big Swimmer", 2024, 1, 85],
    ["Alvvays", "After the Earthquake", 2022, 1, 47],
    ["Weyes Blood", "It’s Not Just Me, It’s Everybody", 2022, 0, 46],
    ["The Cure", "Just Like Heaven", 1987, 1, 21],
    ["The Smiths", "How Soon Is Now?", 1985, 1, 19],
    ["New Order", "Blue Monday", 1983, 2, 26],
    ["Cocteau Twins", "Lorelei", 1984, 0, 51],
    ["Pixies", "Where Is My Mind?", 1988, 1, 23],
    ["Talking Heads", "Once in a Lifetime", 1980, 1, 25],
    ["Prince", "When Doves Cry", 1984, 3, 12],
    ["Kate Bush", "Cloudbusting", 1985, 0, 31],
    ["Joy Division", "Atmosphere", 1980, 1, 39],
    ["The Replacements", "Bastards of Young", 1985, 1, 56],
    ["The Chameleons", "Second Skin", 1983, 1, 79],
    ["Sonic Youth", "Teen Age Riot", 1988, 1, 43],
    ["The Stone Roses", "I Wanna Be Adored", 1989, 1, 39],
    ["Galaxie 500", "Tugboat", 1988, 1, 74],
    ["Dinosaur Jr.", "Freak Scene", 1988, 1, 58],
    ["Tame Impala", "Feels Like We Only Go Backwards", 2012, 0, 27, "wycjnCCgUes"],
    ["Tame Impala", "New Person, Same Old Mistakes", 2015, 0, 29],
  ],
  [
    ["A Tribe Called Quest", "Electric Relaxation", 1993, 4, 26, "WHRnvjCkTsw"],
    ["Nas", "N.Y. State of Mind", 1994, 4, 20, "hI8A14Qcv68"],
    ["Wu-Tang Clan", "C.R.E.A.M.", 1993, 4, 18, "PBwAxmrE194"],
    ["Gang Starr", "Mass Appeal", 1994, 4, 41],
    ["Mobb Deep", "Shook Ones, Pt. II", 1995, 4, 27, "yoYZf-lBF_U"],
    ["The Pharcyde", "Runnin’", 1995, 4, 43],
    ["Pete Rock & C.L. Smooth", "They Reminisce Over You", 1992, 4, 51],
    ["Black Moon", "Who Got Da Props", 1993, 4, 74],
    ["Jeru the Damaja", "Come Clean", 1994, 4, 68],
    ["Digable Planets", "Rebirth of Slick", 1992, 4, 47],
    ["De La Soul", "Stakes Is High", 1996, 4, 39],
    ["Black Star", "Definition", 1998, 4, 46],
    ["Souls of Mischief", "93 ’til Infinity", 1993, 4, 57],
    ["O.C.", "Time’s Up", 1994, 4, 86],
    ["Common", "I Used to Love H.E.R.", 1994, 4, 42],
    ["The Roots", "You Got Me", 1999, 4, 36],
    ["Big L", "Put It On", 1995, 4, 49],
  ],
  [
    ["Jungle", "Casio", 2018, 3, 25, "7nJRGARveVc"],
    ["Parcels", "Tieduprightnow", 2018, 3, 39],
    ["L’Impératrice", "Vanille fraise", 2015, 3, 53],
    ["Franc Moody", "Dopamine", 2017, 3, 69],
    ["Breakbot", "Baby I’m Yours", 2010, 3, 36, "6okxuiiHx2w"],
    ["Vulfpeck", "Dean Town", 2016, 3, 48],
    ["Tom Misch", "It Runs Through Me", 2018, 3, 34],
    ["Mildlife", "The Magnificent Moon", 2018, 3, 80],
    ["Poolside", "Harvest Moon", 2012, 3, 61],
    ["Roosevelt", "Fever", 2016, 3, 54],
    ["Dabeull", "You & I", 2019, 3, 70],
    ["Chromeo", "Jealous", 2014, 3, 45],
    ["Kraak & Smaak", "Squeeze Me", 2008, 3, 81],
    ["The Internet", "Girl", 2015, 3, 37],
    ["Thundercat", "Them Changes", 2015, 3, 31],
    ["KAYTRANADA", "Lite Spots", 2016, 3, 41],
  ],
  [
    ["Four Tet", "Two Thousand and Seventeen", 2017, 2, 44],
    ["Floating Points", "LesAlpx", 2019, 2, 64],
    ["Burial", "Archangel", 2007, 2, 53],
    ["Bicep", "Glue", 2017, 2, 34, "A7ZxRs45tTg"],
    ["Bonobo", "Kerala", 2017, 2, 31, "S0Q4gqBUs7c"],
    ["Jon Hopkins", "Open Eye Signal", 2013, 2, 47],
    ["Nicolas Jaar", "Space Is Only Noise If You Can See", 2011, 2, 59],
    ["Caribou", "Odessa", 2010, 2, 49],
    ["DJ Koze", "Pick Up", 2018, 2, 60],
    ["Ross From Friends", "Talk To Me You’ll Understand", 2016, 2, 68],
    ["Leon Vynehall", "It’s Just", 2014, 2, 84],
    ["Kelly Lee Owens", "Melt!", 2020, 2, 77],
    ["Aphex Twin", "Avril 14th", 2001, 2, 35],
    ["Boards of Canada", "Roygbiv", 1998, 2, 55],
    ["Overmono", "So U Kno", 2021, 2, 58],
    ["Jamie xx", "Gosh", 2015, 2, 29, "hTGJfRPLe08"],
  ],
  [
    ["Pink Floyd", "Time", 1973, 0, 12],
    ["The Doors", "Riders on the Storm", 1971, 1, 20],
    ["Jefferson Airplane", "White Rabbit", 1967, 0, 40],
    ["Jimi Hendrix", "All Along the Watchtower", 1968, 1, 16, "TLV4_xaYynY"],
    ["Cream", "White Room", 1968, 1, 39],
    ["The Zombies", "Time of the Season", 1968, 0, 42],
    ["Love", "Alone Again Or", 1967, 0, 63],
    ["Can", "Vitamin C", 1972, 0, 69],
    ["The Beatles", "Strawberry Fields Forever", 1967, 0, 9, "HtUH9z_Oey8"],
    ["King Crimson", "Starless", 1974, 1, 52],
    ["Led Zeppelin", "Kashmir", 1975, 1, 16],
    ["T. Rex", "Cosmic Dancer", 1971, 1, 48],
    ["The Velvet Underground", "Sunday Morning", 1967, 1, 43],
    ["The Kinks", "Waterloo Sunset", 1967, 1, 37],
    ["13th Floor Elevators", "You’re Gonna Miss Me", 1966, 0, 83],
    ["Donovan", "Hurdy Gurdy Man", 1968, 0, 56],
    ["The Byrds", "Eight Miles High", 1966, 0, 44],
    ["The Who", "I Can See for Miles", 1967, 1, 30],
    ["The Beach Boys", "Good Vibrations", 1966, 0, 21],
    ["The Rolling Stones", "She’s a Rainbow", 1967, 0, 31],
    ["Small Faces", "Itchycoo Park", 1967, 0, 64],
    ["The Electric Prunes", "I Had Too Much to Dream", 1966, 0, 81],
    ["Grateful Dead", "Sugar Magnolia", 1970, 1, 42],
    ["David Bowie", "Life on Mars?", 1971, 1, 21],
    ["Fleetwood Mac", "Dreams", 1977, 1, 9],
    ["Supertramp", "The Logical Song", 1979, 1, 32],
    ["Neu!", "Hallogallo", 1972, 2, 78],
    ["Yes", "Roundabout", 1971, 1, 48],
    ["Kraftwerk", "The Model", 1978, 2, 42],
    ["Funkadelic", "Maggot Brain", 1971, 3, 44],
    ["Roxy Music", "More Than This", 1982, 1, 38],
    ["Steely Dan", "Do It Again", 1972, 1, 32],
  ],
  [
    ["Dave Matthews Band", "Crash Into Me", 1996, 1, 18, "k7in-9E3ImQ"],
    ["John Mayer", "Waiting on the World to Change", 2006, 1, 16, "oBIxScJ5rlY"],
    ["Blues Traveler", "Run-Around", 1994, 1, 41, "ousaiByU1ko"],
    ["Phish", "Free", 1996, 1, 49],
    ["Jack Johnson", "Better Together", 2005, 1, 26],
    ["Counting Crows", "Mr. Jones", 1993, 1, 23, "-oqAU5VxFWs"],
    ["Ben Harper", "Steal My Kisses", 1999, 3, 40],
    ["Guster", "Satellite", 2006, 1, 55],
    ["O.A.R.", "Shattered (Turn the Car Around)", 2008, 1, 48],
    ["Hootie & the Blowfish", "Let Her Cry", 1994, 1, 32, "1aVHLL5egRY"],
    ["Dispatch", "The General", 1997, 1, 58],
    ["The String Cheese Incident", "Colorado Bluebird Sky", 2014, 1, 78],
    ["Widespread Panic", "Ain’t Life Grand", 1994, 1, 66],
    ["Béla Fleck and the Flecktones", "The Sinister Minister", 1990, 3, 72],
    ["Goose", "Hungersite", 2022, 1, 60],
    ["Dave Matthews Band", "Ants Marching", 1994, 1, 22],
    ["Dave Matthews Band", "The Space Between", 2001, 1, 27],
    ["Dave Matthews Band", "Satellite", 1994, 1, 35],
    ["Dave Matthews Band", "What Would You Say", 1994, 1, 30],
  ],
  [
    ["Remi Wolf", "Photo ID", 2020, 3, 39, "9HM8VSkH0LU"],
    ["Dominic Fike", "3 Nights", 2018, 1, 26, "OWKzRngush4"],
    ["BENEE", "Supalonely", 2019, 0, 32, "Rb6Scz-5YOs"],
    ["Chappell Roan", "Red Wine Supernova", 2023, 0, 14, "VS6ixn2berk"],
    ["Rex Orange County", "Loving Is Easy", 2017, 3, 35, "39IU7ADaXmQ"],
    ["Clairo", "Sofia", 2019, 1, 28, "L9l8zCOwEII"],
    ["Rina Sawayama", "XS", 2020, 0, 43],
    ["Omar Apollo", "Evergreen", 2022, 3, 33],
    ["PinkPantheress", "Pain", 2021, 2, 26],
    ["Lava La Rue", "Magpie", 2022, 3, 78],
    ["Dora Jar", "Multiply", 2021, 0, 74],
    ["Yaeji", "Raingurl", 2017, 2, 52],
    ["Faye Webster", "Kingston", 2018, 1, 38],
    ["Arlo Parks", "Eugene", 2020, 3, 48],
    ["Biig Piig", "Feels Right", 2020, 2, 63],
    ["Remi Wolf", "Disco Man", 2020, 3, 49],
    ["Remi Wolf", "Sexy Villain", 2021, 3, 43],
    ["Remi Wolf", "Cinderella", 2024, 3, 36],
    ["Remi Wolf", "Liz", 2021, 3, 53],
    ["Tyla", "Water", 2023, 3, 18, "XoiOOiuH8iI"],
    ["ILLIT", "Magnetic", 2024, 0, 21, "Vk5-c_v4gMU"],
    ["Laufey", "From The Start", 2023, 3, 24, "lSD_L-xic9o"],
    ["ROSÉ", "On The Ground", 2021, 0, 15, "CKZvWhCqx1s"],
    ["Benson Boone", "Beautiful Things", 2024, 0, 13, "Oa_RSwwpPaA"],
    ["Doechii", "DENIAL IS A RIVER", 2024, 4, 27],
    ["FLO", "Cardboard Box", 2022, 3, 46],
    ["Lola Young", "Messy", 2024, 0, 26],
  ],
];
function starterUri(artist: string, title: string) {
  const id = (starters as Record<string, string>)[[artist, title, formats[0]].join("::").toLowerCase()];
  return id && "spotify:track:" + id;
}
export const collections: Track[][] = records.map((list, set) =>
  list.map(([artist, title, year, genre, depth, video, duration], i) => ({
    artist,
    title,
    year,
    genre: genres[genre],
    depth,
    video,
    // Spotify IDs from the track snapshot, keyed like key().
    uri: starterUri(artist, title),
    duration,
    cover: cover(
      set && i >= 15
        ? (set + i) % 9
        : set || [0, 5, 6, 4, 7, 2, 6, 3, 4, 7, 8, 2, 3, 6, 7, 8][i] || (i > 15 ? 5 + (i % 4) : 0),
    ),
    portrait:
      !set && i < 16
        ? assetRoot + "artist-" + i + ".webp"
        : video
          ? "https://i.ytimg.com/vi/" + video + "/hqdefault.jpg"
          : undefined,
  })),
);
// Pages has no keyless server search. Prioritize tracks that can play in full.
export function playbackOrder(list: Track[], youtubeKey: string) {
  if (process.env.NEXT_PUBLIC_STATIC_SITE !== "true" || youtubeKey) return list;
  const ready = (t: Track) => !!t.video || !!spotifyLink(t);
  return [...list.filter(ready), ...list.filter((t) => !ready(t))];
}
// Keep provider identifiers separate from discovery scenes and YouTube IDs.
const spiroSingles: [string, string][] = [
  [
    "Die On This Hill",
    "spotify:track:2gYTC8DsplN3RNdpdBcCOQ"
  ],
  [
    "Great Expectation",
    "spotify:track:7ujApz6iFP3PmKIDGcaGbe"
  ],
  [
    "Pure",
    "spotify:track:31IKMjvv6Oskp4hjGVeYsT"
  ],
  [
    "He’s Not My Baby, I’m His",
    "spotify:track:7b7lOKaExY2zqFdOzIAiuJ"
  ],
  [
    "We’re Not In Love",
    "spotify:track:6H5jM1w0NQaHEQq7UDLlaW"
  ],
  [
    "Time, You & Me",
    "spotify:track:1lvBK83WkwHsfdsRCtygsI"
  ]
];
const vocalTracks: [string, string, string, number, string[]][] = [
  ["Olivia Dean", "So Easy (To Fall In Love)", "spotify:track:6sGIMrtIzQjdzNndVxe397", 20, ["british soul", "uk pop"]],
  ["Celeste", "Strange", "spotify:track:7sq2z9oX2S0CvgTqCZ0ko4", 44, ["british soul", "neo soul"]],
  ["Freya Ridings", "Lost Without You", "spotify:track:7uLdawuhktmbZL7U0P01mg", 45, ["uk pop", "piano pop"]],
  ["Elmiene", "Someday", "spotify:track:7mGIEdzSzlTYjPtiDsXbVM", 60, ["british soul", "neo soul"]],
  ["Sekou", "Better Man", "spotify:track:7qqOrc0Uvpvl5NvoAPRGLE", 64, ["british soul", "uk pop"]],
  ["Yebba", "My Mind", "spotify:track:4QNPS79DeAUoSYmBynfWTN", 49, ["neo soul", "singer-songwriter"]],
];
export function spotifyLink(t: Track) {
  const id = t.uri?.match(/^spotify:track:([A-Za-z0-9]{22})$/)?.[1];
  return id ? "https://open.spotify.com/track/" + id : undefined;
}
/** The song itself when its ID is known, otherwise a Spotify search for it. */
export const openInSpotify = (t: Track) =>
  spotifyLink(t) || "https://open.spotify.com/search/" + encodeURIComponent(t.artist + " " + coreTitle(t.title));
export const catalog: Track[] = [
  ...collections.flat(),
  ...vocalTracks.map(([artist, title, uri, depth, tags]) => ({
    artist, title, uri, genre: groupFor(tags.join(" ")), year: 0, depth, tags, cover: cover(3),
  })),
  ...spiroSingles.map(([title, uri]) => ({
    artist: "Sienna Spiro", title, uri, genre: genres[3], year: 0, depth: 35,
    tags: ["british soul", "uk pop"], cover: cover(3),
  })),
];
export const defaults = collections[0];
export function queryFor(t: Track) {
  if (t.format === formats[1]) return t.artist + " live session Tiny Desk KEXP Boiler Room";
  if (t.format === formats[2]) return t.artist + " full album mix";
  return t.artist + " - " + t.title + " official audio";
}
export function youtubeId(input: string) {
  try {
    const u = new URL(input);
    const id =
      u.hostname === "youtu.be"
        ? u.pathname.slice(1)
        : /(^|\.)youtube(?:-nocookie)?\.com$/.test(u.hostname)
          ? u.searchParams.get("v") || u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]
          : "";
    return id && /^[\w-]{11}$/.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}
export function youtubeLink(t: Track) {
  return t.video
    ? "https://www.youtube.com/watch?v=" + t.video
    : "https://www.youtube.com/results?search_query=" + encodeURIComponent(queryFor(t));
}
export async function api<T>(endpoint: string, body: object): Promise<T> {
  const res = await request(endpoint, body);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Request failed. Try again.");
  return data;
}
export async function resolve(t: Track, youtube: string, exclude?: string) {
  if (t.video) return t;
  const result = await api<{ video: string; title: string }>(
    process.env.NEXT_PUBLIC_STATIC_SITE === "true" ? "youtube" : "playback",
    {
      query: queryFor(t),
      exclude,
      youtube,
      format: t.format,
    },
  );
  return { ...t, video: result.video, title: t.format && t.format !== formats[0] ? result.title : t.title };
}

export const decade = (t: Track) => Math.floor(t.year / 10) * 10;
/** The same bands as the labels on Discover picks. */
export const depthBands = [
  { label: "Popular", from: 0, to: 35 },
  { label: "Off the radar", from: 35, to: 60 },
  { label: "Deep cuts", from: 60, to: 101 },
];
export type DeckFilters = { era: number; band: string; genres: string[] };
export const noFilters: DeckFilters = { era: 0, band: "", genres: [] };
export const filtersOn = (f: DeckFilters) => +!!f.era + +!!f.band + f.genres.length;
export function fitsFilters(t: Track, f: DeckFilters) {
  const band = depthBands.find((b) => b.label === f.band);
  return (
    (!f.era || decade(t) === f.era) &&
    (!band || (t.depth >= band.from && t.depth < band.to)) &&
    (!f.genres.length || f.genres.includes(t.genre))
  );
}
