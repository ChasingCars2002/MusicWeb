import Studio from "@/components/Studio";

export default function Page() {
  return (
    <Studio
      sync={
        process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
          ? {
              url: process.env.NEXT_PUBLIC_SUPABASE_URL,
              anon: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
            }
          : undefined
      }
      client={process.env.SPOTIFY_CLIENT_ID || ""}
      hasYoutube={!!process.env.YOUTUBE_API_KEY}
      hasLastfm={!!process.env.LASTFM_API_KEY}
    />
  );
}
