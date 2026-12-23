import { supabaseConfig } from "../lib/supabase-config.mjs";

export async function checkSupabase(env, args = [], request = fetch) {
  const config = supabaseConfig(env);
  if (!config) throw Error("Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  const { url, anon } = config;
  const get = (path, method = "GET") => request(url + path, {
    method,
    headers: { apikey: anon },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  const auth = await get("/auth/v1/settings");
  if (!auth.ok) throw Error("Supabase Auth settings request failed (HTTP " + auth.status + ").");
  const settings = await auth.json();
  console.log("Connected to", url, "Email provider enabled:", settings.external?.email ?? "unknown");

  const [table, column] = args;
  if (table || column) {
    if (![table, column].every(s => /^[a-z_][a-z0-9_]*$/i.test(s || "")))
      throw Error("Provide a table name and column");
    const res = await get("/rest/v1/" + table + "?select=" + column + "&limit=3");
    if (!res.ok) throw Error("Read failed (HTTP " + res.status + ").");
    console.log("Rows read", (await res.json()).length);
    return;
  }

  // Ask for no rows or response body, even if the table is accidentally public.
  const res = await get("/rest/v1/offshuffle_profiles?select=user_id,profile,updated_at&limit=0", "HEAD");
  if (res.status === 401 || res.status === 403)
    return "Anonymous profile access denied as expected. Signed-in access remains unverified.";
  if (res.status === 404)
    throw Error("Profiles unavailable through the Data API. Check schema and API exposure before migrating.");
  if (!res.ok) throw Error("Profile check failed (HTTP " + res.status + ").");
  throw Error("Anonymous profile query accepted. Review grants and row security before enabling sync.");
}

if (import.meta.main) {
  checkSupabase(process.env, process.argv.slice(2)).then(result => {
    if (result) console.log(result);
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
