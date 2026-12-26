import { supabaseConfig } from "../lib/supabase-config.mjs";
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const { url = "", anon: publishable = "" } = supabaseConfig(process.env) ?? {};
const { outputFiles } = await build({
  entryPoints: ["site/main.tsx"],
  alias: { "@/lib/transport": "./site/transport.ts" },
  bundle: true,
  minify: true,
  jsx: "automatic",
  outfile: "site/app.js",
  target: "es2020",
  loader: { ".woff2": "dataurl" },
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_STATIC_SITE": '"true"',
    "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(url),
    "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(publishable),
    // Never put a deployment machine's credentials into a public build.
    "process.env.SPOTIFY_CLIENT_ID": '""',
    "process.env.YOUTUBE_API_KEY": '""',
    "process.env.LASTFM_API_KEY": '""',
  },
  write: false,
});
// Building without the variables would silently remove account features from the live site.
const published = await readFile("site/app.js", "utf8").catch(() => "");
if (!url && /sb_publishable_/.test(published) && !process.argv.includes("--no-accounts")) {
  console.error("The published build has Supabase accounts, but NEXT_PUBLIC_SUPABASE_URL is not set.");
  console.error("Run node --env-file=.env.local site/build.mjs, or pass --no-accounts to remove them.");
  process.exit(1);
}
const manifest = JSON.parse(await readFile("public/offshuffle.webmanifest", "utf8"));
for (const icon of manifest.icons) icon.src = "./public/" + icon.src;
await writeFile("offshuffle.webmanifest", JSON.stringify(manifest) + "\n");
const hash = createHash("sha256");
for (const file of outputFiles) {
  hash.update(file.contents);
  await writeFile(file.path, file.contents);
}
const version = hash.digest("hex").slice(0, 12);
await writeFile(
  "index.html",
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#101015" />
    <meta name="description" content="Discover connected artists, listen on YouTube and save your finds in OffShuffle." />
    <link rel="manifest" href="./offshuffle.webmanifest" />
    <link rel="icon" href="./public/icon.svg" />
    <link rel="apple-touch-icon" href="./public/icon192.png" />
    <title>OffShuffle · Music discovery</title>
    <link rel="stylesheet" href="./site/app.css?v=${version}" />
    <script defer src="./site/app.js?v=${version}"></script>
  </head>
  <body>
    <div id="root"><main class="center">Opening OffShuffle…</main></div>
  </body>
</html>
`,
);
