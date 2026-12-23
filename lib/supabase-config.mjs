// Only these two values can cross the server-to-browser boundary.
export function supabaseConfig(env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  const anon = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!anon) return undefined;
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(anon))
    throw Error("OffShuffle requires a public sb_publishable_ key.");
  if (!url || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url))
    throw Error("Expected a hosted Supabase project URL.");
  return { url, anon };
}
