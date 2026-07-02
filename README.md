# The Music Web

An interactive graph-based music discovery app. Seed an artist and Claude generates
similar artists as an ever-growing force-directed web. Every connection is typed by
*why* it exists — sonic, emotional, lineage, or surprise — so the graph itself becomes
a map of how music relates.

## How it works

- Start from one artist → get 6 connected artists (5 kindred + 1 deliberate "surprise" leap)
- Click any node to expand it → the web grows
- Every edge is colored by its similarity dimension:
  - **Sonic** `#4FA3FF` — how they sound
  - **Emotional** `#FFB347` — shared emotional territory
  - **Lineage** `#5BD9A3` — influence and descent
  - **Surprise** `#B07CFF` (dashed) — an unexpected leap across genre or era
- Rich detail panel: top 3 albums, essential entry-point track, hooks, era, tags
- Legend chips double as dimension filters; "✦ Surprise me" expands a random
  unexpanded node (preferring surprise leaps); breadcrumb trail tracks how far you've wandered

## Stack

- Next.js (App Router) + TypeScript, React 18
- D3.js force-directed graph
- Anthropic SDK (`@anthropic-ai/sdk`) on a server route at `/api/similar`
  using structured outputs for guaranteed-valid JSON

## Setup

```bash
npm install

# .env.local
ANTHROPIC_API_KEY=sk-ant-...

npm run dev
```

Open http://localhost:3000, type an artist, and start wandering.

## Deploy

Push to GitHub, import the repo in [Vercel](https://vercel.com), and add
`ANTHROPIC_API_KEY` in the project's environment variables. The API key lives
server-side only — it is never exposed to the client.

## Architecture

```
/app
  /api/similar/route.ts   ← server route, calls the Anthropic API
  /page.tsx               ← client component with the D3 graph
  /layout.tsx             ← fonts (Space Grotesk + Playfair Display)
  /globals.css            ← theme, scrollbars, reduced-motion support
/lib
  /types.ts               ← ArtistNode, ArtistLink, Dim, payload types
```
