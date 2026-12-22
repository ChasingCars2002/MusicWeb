import { clean, failure } from "@/lib/service";

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data) return failure("Invalid request");
  try {
    let response: Response;
    if (data.action === "token") {
      const client_id = clean(data.client) || process.env.SPOTIFY_CLIENT_ID;
      if (!client_id) return failure("Set your Spotify client ID in Connections.");
      const form = new URLSearchParams({ client_id });
      if (data.refresh) {
        form.set("grant_type", "refresh_token");
        form.set("refresh_token", clean(data.refresh, 4096));
      } else {
        form.set("grant_type", "authorization_code");
        form.set("code", clean(data.code, 4096));
        form.set("code_verifier", clean(data.verifier));
        form.set("redirect_uri", clean(data.redirect, 512));
      }
      response = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        body: form,
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      });
    } else {
      const token = clean(data.token, 4096);
      if (!token) return failure("Connect Spotify first.", 401);
      const id = clean(data.id);
      const path: Record<string, string> = {
        play: "me/player/play?device_id=" + encodeURIComponent(clean(data.device)),
        top: "me/top/artists?limit=20",
        saved: "me/tracks?limit=50",
        list: "me/playlists?limit=50",
        create: "me/playlists",
        search: "search?type=track&limit=5&q=" + encodeURIComponent(clean(data.query, 300)),
        tracks: "playlists/" + id + "/items?limit=50",
        add: "playlists/" + id + "/items",
      };
      if (!Object.hasOwn(path, data.action)) return failure("Unknown operation");
      if (["tracks", "add"].includes(data.action) && !/^\w{22}$/.test(id))
        return failure("Invalid Spotify playlist ID.");
      const payload =
        data.action === "play"
          ? { uris: [data.uri], position_ms: data.position }
          : data.action === "create"
            ? { name: clean(data.name, 100) || "CrateDigger", public: false }
            : data.action === "add"
              ? {
                  uris: data.uris
                    ?.filter((v: string) => /^spotify:track:[a-zA-Z0-9]{22}$/.test(v))
                    .slice(0, 100),
                }
              : null;
      const options = {
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        cache: "no-store" as const,
        method: data.action === "play" ? "PUT" : payload ? "POST" : "GET",
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(12000),
      };
      response = await fetch("https://api.spotify.com/v1/" + path[data.action], options);
      if ([404, 405].includes(response.status) && ["tracks", "add"].includes(data.action)) {
        response = await fetch(
          "https://api.spotify.com/v1/" + path[data.action].replace("/items", "/tracks"),
          options,
        );
      }
    }
    if (!response.ok)
      return failure(
        response.status === 429
          ? "Spotify rate limit reached. Try again later."
          : response.status === 403
            ? "Spotify denied access. Check playlist ownership and app permissions."
            : "Spotify request failed (" + response.status + "). Check your connection and playlist.",
        response.status,
      );
    return Response.json(response.status === 204 ? {} : await response.json(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return failure("Spotify is unavailable. Check your network and retry.", 503);
  }
}
