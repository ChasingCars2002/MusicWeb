import { build } from "esbuild";
import { writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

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
    // Never put a deployment machine's credentials into a public build.
    "process.env.SPOTIFY_CLIENT_ID": '""',
    "process.env.YOUTUBE_API_KEY": '""',
    "process.env.LASTFM_API_KEY": '""',
  },
  write: false,
});
const hash = createHash("sha256");
for (const file of outputFiles) {
  hash.update(file.contents);
  await writeFile(file.path, file.contents);
}
const version = hash.digest("hex").slice(0, 12);
await writeFile("index.html", `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#101015" />
    <meta name="description" content="Discover connected artists, listen on YouTube and save your finds in CrateDigger." />
    <title>CrateDigger · Music discovery</title>
    <link rel="stylesheet" href="./site/app.css?v=${version}" />
    <script defer src="./site/app.js?v=${version}"></script>
  </head>
  <body>
    <div id="root"><main class="center">Opening CrateDigger…</main></div>
  </body>
</html>
`);
