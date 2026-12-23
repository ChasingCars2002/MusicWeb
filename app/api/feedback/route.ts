import { supabaseConfig } from "@/lib/supabase-config.mjs";
import { failure } from "@/lib/service";
async function sync(req: Request) {
  const config = supabaseConfig(process.env);
  if (!config) return failure("Account sync is not configured.", 503);
  const { url, anon: apikey } = config;
  const authorization = req.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return failure("Sign in first.", 401);
  const headers = { authorization, apikey, "content-type": "application/json" };
  const user = await fetch(url + "/auth/v1/user", { headers, cache: "no-store" });
  if (!user.ok) return failure("Sign in again.", 401);
  const { id } = await user.json();
  const write = req.method === "POST";
  const profile = write ? await req.json().catch(() => null) : null;
  if (
    write &&
    (!Array.isArray(profile?.crate) ||
      !profile.crate.every(
        (t: any) =>
          typeof t?.artist === "string" &&
          typeof t.title === "string" &&
          typeof t.cover === "string" &&
          typeof t.genre === "string",
      ) ||
      !["recent", "liked", "blocked", "known"].every(
        (k) =>
          Array.isArray(profile.taste?.[k]) &&
          profile.taste[k].every((v: unknown) => typeof v === "string"),
      ))
  )
    return failure("Invalid profile.");
  const response = await fetch(
    url +
      "/rest/v1/offshuffle_profiles" +
      (write ? "?on_conflict=user_id" : "?select=profile&user_id=eq." + encodeURIComponent(id)),
    {
      method: req.method,
      headers: { ...headers, Prefer: "resolution=merge-duplicates" },
      cache: "no-store",
      body: write
        ? JSON.stringify({
            user_id: id,
            profile: { crate: profile.crate, taste: profile.taste },
            updated_at: new Date().toISOString(),
          })
        : undefined,
    },
  );
  if (!response.ok) return failure("Profile storage unavailable.", 503);
  return Response.json(write ? { saved: true } : { profile: (await response.json())[0]?.profile || null }, {
    headers: { "Cache-Control": "no-store" },
  });
}
export const GET = sync;
export const POST = sync;
