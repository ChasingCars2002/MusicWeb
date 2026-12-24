# OffShuffle

OffShuffle is a Next.js App Router app for exploring artists in a D3 constellation, swiping through tracks and building playlists. It starts with a curated catalog and six genre seeds. The crate and recent discovery history are saved in local storage.

## Public site

[Open OffShuffle](https://chasingcars2002.github.io/MusicWeb/). GitHub Pages serves the repository root. Run `node --env-file=.env.local site/build.mjs` for the connected site after changing the app and publish `index.html`, `site/app.js`, `site/app.css` and the original artwork under `public/` with your source changes.

This build runs in the visitor’s browser. It uses curated YouTube IDs, pasted videos, and search links. Enter a personal YouTube Data API key in Connections for in-app search. Spotify PKCE uses the full site URL above as its redirect URI, including the trailing slash. Artist autocomplete looks beyond the curated catalog using MusicBrainz. For a track without a video, paste a YouTube link in the player to remember the match on this browser. MusicBrainz and optional Last.fm requests go directly to their providers. Deezer availability depends on browser cross-origin permissions. The Next.js version below includes the server proxy and keyless search helper.

## Run locally

Use Node 24 and npm. Run the following from the checkout.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open http://127.0.0.1:3000. Use `NODE_USE_ENV_PROXY=1` when the machine requires an HTTP proxy. Run `npm run typecheck` to check types. Stop the development server before `npm run build`, then use `npm start` for production.

## Connections

All integrations are optional. Add the variables in `.env.local` before startup, or enter your own values under Connections for the current browser session.

- **YouTube** plays full videos in the official visible iframe. Direct links and curated IDs can play immediately. Other tracks use server-side search. The keyless lookup depends on public YouTube results and can fail on restricted networks. A `YOUTUBE_API_KEY` with YouTube Data API v3 enabled makes API search the first choice. Region, embedding and autoplay restrictions still apply. Use the player’s direct link if a video cannot play here.
- **Spotify** uses authorization code with PKCE. Register a Web API app with the exact callback shown in Connections, for example `http://127.0.0.1:3000/callback`. Use HTTPS on a deployed domain. Set `SPOTIFY_CLIENT_ID` or enter the public client ID in Connections. The browser keeps tokens in session storage. Import top artists, liked tracks or an accessible playlist. Spotify controls playlist access by account and app mode. Exports match artists and song names, skip unavailable tracks and show the count. Enable Spotify playback in Connections for Premium studio playback.
- **Metadata** comes from the Deezer public API, MusicBrainz and optionally Last.fm with `LASTFM_API_KEY`. Server caches are in memory for an hour. MusicBrainz requests are spaced by at least one second per process. The local catalog uses editorial obscurity estimates, generated artist illustrations and cover art when metadata is unavailable. Live discovery can use Last.fm listeners and Deezer rank.

## Controls

Search by artist or song, paste a YouTube or Spotify playlist URL, or pick a starter seed. Drag artists, pan, scroll to zoom, and click to play and expand. The genre legend filters the graph. In Swipe Deck use **J / ←** to skip, **L / →** to save, **Space** for playback, and **↑** for the artist graph. Toggle the 45-second hook to start at the beginning.

Select an artist in the constellation or press **Top 5** to play or save songs. Without a YouTube key, the panel lists up to five catalog tracks in unranked order. With a key, OffShuffle searches up to 50 embeddable music videos, checks artist credits and duration, and ranks up to five distinct titles by YouTube views. Each count belongs to the most viewed matching upload for that song. Rankings are cached for an hour to reduce API usage.

Explorer ranks up to 15 matching tracks by obscurity. Narrow filters may have fewer matches. Open **My Crate** to revisit artists, export a Spotify playlist, copy YouTube links, or download Markdown and CSV. Unresolved YouTube IDs export as search links.

## Artist directory

The two builds load `public/artists.json` separately from the application. Type a name, track, or exact style such as **grunge**, **k-pop** or **house** into search. Select **Explore** on a style to shuffle its artists. Shared tags, especially rare ones, guide the graph. Hover over a node to see matching tags. The graph recenters on the next selection when it reaches 40 nodes.

The index adds 1,951 artists and 12,736 track links before merging with the starter catalog. It contains facts extracted from the [Spotify and YouTube snapshot](https://www.kaggle.com/datasets/salvatorerastelli/spotify-and-youtube) and the [Spotify genre snapshot](https://www.kaggle.com/datasets/yamaerenay/spotify-dataset-19212020-160k-tracks), plus editorial tags. The source flags for official or licensed uploads and artist and title checks reduce mismatches. Video availability and attribution can change. Depth for imported artists is a rough estimate based on historical reach. Release years are left unknown where unavailable, so decade filters exclude those songs. The panel displays live rankings only with a YouTube key.

To rebuild, run the following from the repository root with Python 3 and GitHub CLI. Only the compact index ships to browsers.

```sh
gh api repos/mehak598/Spotify-YouTube-Exploratory-Data-Analysis/git/blobs/f24bb98a5d194dee3e3830bf4284f97c35046ab3 -H 'Accept: application/vnd.github.raw+json' > /tmp/songs.csv
gh api repos/akhopkar01/spotify-analyzed/git/blobs/ab30405cbbba2b45b6631de9dcde7e0efd5c768a -H 'Accept: application/vnd.github.raw+json' > /tmp/genres.csv
python3 scripts/catalog.py /tmp/songs.csv /tmp/genres.csv
```

Up to 25 recent artist lookups are cached in this browser for one hour with offline fallback for seven days. Clearing site storage removes cached discoveries along with saved crates. There is no shared user database.

## Discover

Start with one artist or song and add up to four more. The five picks combine genre tags, curated scenes, musical characteristics, feedback and the selected discovery style. The index uses rounded tempo, energy, acousticness, danceability and instrumentalness from the same track snapshot. These are approximate signals. Try “like Remi Wolf but more funky” or “Crash Into Me”. Use **Share seeds** to send the starting point or **Share mix** to include specific catalog tracks. Links use the URL fragment. Recipients can only resolve tracks in their own catalog. The install manifest supports adding the site to the home screen. Playback needs internet access.

Run `node scripts/discovery.test.mjs` for the 100-search coverage and ranking checks. Run `npm run typecheck`, `npm run build` and `npm run build:site` for both app builds.

## Optional Supabase connection

Use the project URL and **publishable** key from Supabase in the two NEXT_PUBLIC variables in the ignored .env.local file. No database password or secret key belongs in browser code. The Next.js build loads these variables automatically. The static site leaves account features disabled unless both variables are explicitly supplied to the build process. After the remote setup is approved and verified, use `node --env-file=.env.local site/build.mjs` to build a connected Pages site.

- The Supabase CLI must be signed in and linked to the intended project. Inspect existing tables, migrations, policies, buckets and auth settings first. Review the pending database dry run, settings diff and function with the project owner before applying remote changes.
- Migration `20261223021313_offshuffle_profiles.sql` restricts profile access to the signed-in owner and creates the private `offshuffle-crates` bucket for JSON snapshots up to 2 MiB. Snapshot paths start with the owner’s user ID. The migration also enables authenticated broadcasts for UUIDv4 room codes. Auth redirects and email confirmation are configured separately.
- The export function verifies the bearer token through Supabase Auth and reads the caller's crate under row-level security. It runs in the Supabase Edge runtime separately from Next.js.
- In Connections, sign in and explicitly save a profile to back up the crate, feedback and exploration history. Restore merges tracks and replaces history and feedback. Sign-out leaves browser data intact. Live rooms use a random code and authenticated broadcasts. Keep Connections open and share the code only with intended participants. Songs must be available in the recipient's catalog.
- For a read-only connection check run `node --env-file=.env.local scripts/check-supabase.mjs`. This checks Auth settings and sends a HEAD request for the profile columns without reading any profile data. The migration denies anonymous queries. A denial alone cannot verify signed-in access or establish which migrations have run. To test a known readable column, append the table and column names. The script reports the number of rows returned (up to three) without printing personal data. Run offline checks with `node --test scripts/check-supabase.test.mjs`.
