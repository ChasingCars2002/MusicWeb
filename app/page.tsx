import Studio from "@/components/Studio";

export default function Page() {
  return (
    <Studio
      client={process.env.SPOTIFY_CLIENT_ID || ""}
      hasYoutube={!!process.env.YOUTUBE_API_KEY}
      hasLastfm={!!process.env.LASTFM_API_KEY}
    />
  );
}
