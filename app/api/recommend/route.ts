import { serverCatalog } from "@/lib/serverCatalog";
import { clean, failure } from "@/lib/service";
import { Feedback, recommend, Seed } from "@/lib/recommend";
import { unique, byArtist } from "@/lib/music";
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!Array.isArray(body?.seeds) || !body.seeds.length || body.seeds.length > 5)
    return failure("Choose one to five favorites.");
  const db = await serverCatalog();
  const seeds: Seed[] = [];
  for (const input of body.seeds) {
    const track = db.byTrack.get(clean(input?.key, 500));
    if (!track) return failure("Unknown seed.", 404);
    seeds.push({ track, song: input.song === true });
  }
  const feedback: Feedback = { blocked: [], liked: [], known: [], recent: [] };
  for (const k of Object.keys(feedback) as (keyof Feedback)[]) {
    const values = body.feedback?.[k];
    if (Array.isArray(values)) feedback[k] = values.slice(0, 300).map((v) => clean(v, 500));
  }
  const mode = [0, 1, 2, 3].includes(body.mode) ? body.mode : 1;
  return Response.json({
    picks: recommend(db.tracks, {
      seeds: unique(seeds, (s) => byArtist(s.track)),
      trait: clean(body.trait),
      mode,
      feedback,
    }),
  });
}
