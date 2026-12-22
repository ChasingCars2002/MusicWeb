// On static hosting the browser calls provider APIs directly with the visitor's own keys.
import { POST as discover } from "@/app/api/discover/route";
import { POST as spotify } from "@/app/api/spotify/route";
import { POST as youtube } from "@/app/api/youtube/route";

const handlers: Record<string, (request: Request) => Promise<Response>> = { discover, spotify, youtube };

export function request(endpoint: string, body: object) {
  return handlers[endpoint](new Request(location.origin, {
    method: "POST",
    body: JSON.stringify(body),
  }));
}
