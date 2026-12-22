import { createClient } from "npm:@supabase/supabase-js@2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const respond = (body: object, status = 200) =>
    Response.json(body, { headers: { ...cors, "Cache-Control": "no-store" }, status });
  if (req.method !== "POST") return respond({ error: "Use POST" }, 405);
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return respond({ error: "Sign in first" }, 401);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const {
    data: { user },
  } = await db.auth.getUser(authorization.slice(7));
  if (!user) return respond({ error: "Invalid session" }, 401);
  const { data, error } = await db
    .from("offshuffle_profiles")
    .select("profile")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error || !Array.isArray(data?.profile?.crate))
    return respond({ error: "Save your crate first" }, 404);
  const csv = (value: unknown) =>
    '"' +
    String(value ?? "")
      .replace(/^[\s]*[=+@-]/, (v) => "'" + v)
      .replaceAll('"', '""') +
    '"';
  const rows = data.profile.crate.map((t: { artist: string; title: string; video?: string }) =>
    [
      t.artist,
      t.title,
      t.video && /^[\w-]{11}$/.test(t.video) ? "https://www.youtube.com/watch?v=" + t.video : "",
    ]
      .map(csv)
      .join(","),
  );
  return respond({ csv: ["Artist,Song,YouTube", ...rows].join("\r\n") });
});
