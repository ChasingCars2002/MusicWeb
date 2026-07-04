import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import type { SimilarPayload } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    tags: {
      type: "array",
      items: { type: "string" },
      description: "Exactly 3 short descriptive tags",
    },
    era: {
      type: "string",
      description: 'Active era, e.g. "1990s–present"',
    },
    origin: {
      type: "string",
      description: 'Where they formed or grew up, e.g. "Bristol, England"',
    },
    bio: {
      type: "string",
      description: "2-3 sentence liner-note style portrait of the artist",
    },
    essential_track: {
      type: "string",
      description: "The single best entry-point track",
    },
    deep_cut: {
      type: "string",
      description: "A lesser-known track for listeners ready to go deeper",
    },
    trivia: {
      type: "array",
      items: { type: "string" },
      description: "Exactly 3 surprising facts, each under 25 words",
    },
    top_albums: {
      type: "array",
      description: "Exactly 3 essential albums",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          year: { type: "integer" },
          note: { type: "string", description: "Under 12 words" },
        },
        required: ["title", "year", "note"],
        additionalProperties: false,
      },
    },
    similar: {
      type: "array",
      description: "Exactly 6 similar artists",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          sonic: { type: "string", description: "One sentence on sonic similarity" },
          emotional: { type: "string", description: "One sentence on emotional similarity" },
          lineage: { type: "string", description: "One sentence on influence/lineage connection" },
          hook: { type: "string", description: "One-line pitch for the listener" },
          primary_dimension: { type: "string", enum: ["sonic", "emotional", "lineage"] },
          surprise_factor: { type: "string", enum: ["low", "high"] },
        },
        required: [
          "name",
          "sonic",
          "emotional",
          "lineage",
          "hook",
          "primary_dimension",
          "surprise_factor",
        ],
        additionalProperties: false,
      },
    },
  },
  required: [
    "tags",
    "era",
    "origin",
    "bio",
    "essential_track",
    "deep_cut",
    "trivia",
    "top_albums",
    "similar",
  ],
  additionalProperties: false,
} as const;

function buildPrompt(artist: string, existing: string[]): string {
  const exclusions = existing.length
    ? `\n\nThese artists are already on the graph — do NOT include any of them in "similar":\n${existing.join(", ")}`
    : "";

  return `You are the engine of a music-discovery web. For the artist "${artist}", produce:

- "tags": exactly 3 short descriptive tags for ${artist}.
- "era": the era they were/are active, e.g. "1990s–present".
- "origin": where they formed or grew up, e.g. "Bristol, England".
- "bio": 2-3 sentences on who they are and why they matter — vivid and opinionated,
  written like a great liner note, not an encyclopedia entry.
- "essential_track": the single best entry-point track for a new listener.
- "deep_cut": one lesser-known track for a listener ready to go deeper (must differ from essential_track).
- "trivia": exactly 3 genuinely surprising facts about ${artist}, each under 25 words.
- "top_albums": exactly 3 essential albums, each with "title", "year", and a "note" under 12 words.
- "similar": exactly 6 similar artists. For each:
  - "name"
  - "sonic": one sentence on how they sound similar.
  - "emotional": one sentence on the shared emotional territory.
  - "lineage": one sentence on the influence/lineage connection.
  - "hook": a one-line pitch that would make a listener press play.
  - "primary_dimension": the strongest connection — "sonic", "emotional", or "lineage".
  - "surprise_factor": "low" or "high".

Exactly 1 of the 6 must have "surprise_factor": "high" — a deliberately unexpected leap across genre or era that still shares something deep with ${artist}. The other 5 must be "low".${exclusions}`;
}

export async function POST(req: Request) {
  let body: { artist?: unknown; existing?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const artist = typeof body.artist === "string" ? body.artist.trim() : "";
  const existing = Array.isArray(body.existing)
    ? body.existing.filter((e): e is string => typeof e === "string")
    : [];

  if (!artist) {
    return NextResponse.json({ error: "Missing 'artist'" }, { status: 400 });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: "Server is missing ANTHROPIC_API_KEY — add it to .env.local or your Vercel project settings." },
      { status: 500 },
    );
  }

  try {
    const response = await client.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 8192,
      thinking: { type: "disabled" }, // keep latency low for interactive expansion
      output_config: {
        format: { type: "json_schema", schema: RESPONSE_SCHEMA },
      },
      messages: [{ role: "user", content: buildPrompt(artist, existing) }],
    });

    if (response.stop_reason === "refusal") {
      return NextResponse.json(
        { error: "The model declined this request." },
        { status: 502 },
      );
    }
    if (response.stop_reason === "max_tokens") {
      return NextResponse.json(
        { error: "Response was truncated — try again." },
        { status: 502 },
      );
    }

    const text = response.content.find((b) => b.type === "text")?.text;
    if (!text) {
      return NextResponse.json(
        { error: "Empty response from the model." },
        { status: 502 },
      );
    }

    const payload = JSON.parse(text) as SimilarPayload;
    // Belt-and-suspenders: drop any artist the model included despite the exclusion list.
    const lowerExisting = new Set(existing.map((e) => e.toLowerCase()));
    payload.similar = payload.similar.filter(
      (s) => !lowerExisting.has(s.name.toLowerCase()),
    );
    return NextResponse.json(payload);
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return NextResponse.json(
        { error: "Server is missing a valid ANTHROPIC_API_KEY." },
        { status: 500 },
      );
    }
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json(
        { error: "Rate limited — wait a moment and try again." },
        { status: 429 },
      );
    }
    if (err instanceof Anthropic.APIConnectionError) {
      return NextResponse.json(
        { error: "Could not reach the Anthropic API." },
        { status: 502 },
      );
    }
    if (err instanceof Anthropic.APIError) {
      return NextResponse.json(
        { error: `Anthropic API error (${err.status}).` },
        { status: 502 },
      );
    }
    console.error("similar route error", err);
    return NextResponse.json({ error: "Unexpected server error." }, { status: 500 });
  }
}
