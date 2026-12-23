import { supabaseConfig } from "@/lib/supabase-config.mjs";
import Studio from "@/components/Studio";

export default function Page() {
  return (
    <Studio
      sync={supabaseConfig(process.env)}
      client={process.env.SPOTIFY_CLIENT_ID || ""}
      hasYoutube={!!process.env.YOUTUBE_API_KEY}
      hasLastfm={!!process.env.LASTFM_API_KEY}
    />
  );
}
