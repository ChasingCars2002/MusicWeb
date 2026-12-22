import { createRoot } from "react-dom/client";
import "@fontsource-variable/plus-jakarta-sans";
import "@/app/globals.css";
import Studio from "@/components/Studio";
import { finishLogin, redirectUrl } from "@/lib/spotify";

async function main() {
  const params = new URLSearchParams(location.search);
  if (params.has("state") && (params.has("code") || params.has("error"))) {
    const result = await finishLogin().then(
      () => "connected",
      () => "failed",
    );
    history.replaceState(null, "", redirectUrl() + "?spotify=" + result);
  }
  createRoot(document.getElementById("root")!).render(
    <Studio
      sync={
        process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
          ? {
              url: process.env.NEXT_PUBLIC_SUPABASE_URL,
              anon: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
            }
          : undefined
      }
      client=""
      hasYoutube={false}
      hasLastfm={false}
    />,
  );
}

void main();
