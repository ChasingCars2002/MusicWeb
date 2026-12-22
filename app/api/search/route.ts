import { serverCatalog } from "@/lib/serverCatalog";
import { clean, failure } from "@/lib/service";
import { findSeeds } from "@/lib/recommend";
import { POST as discover } from "../discover/route";
export async function POST(req: Request) {
  const q = clean((await req.json().catch(() => null))?.query);
  if (!q) return failure("Enter a search.");
  const matches = findSeeds((await serverCatalog()).tracks, q);
  if (matches.length) return Response.json({ matches });
  const res = await discover(
    new Request(req.url, { method: "POST", body: JSON.stringify({ artist: q, suggest: true }) }),
  );
  const { artists } = await res.json();
  return Response.json({ matches, artists });
}
