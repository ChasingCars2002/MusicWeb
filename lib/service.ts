const cache = new Map<string, { expires: number; value: Promise<unknown> }>();
let nextRequest = 0;
export async function cached<T>(input: string, load: () => Promise<T>): Promise<T> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  const id = btoa(String.fromCharCode(...new Uint8Array(digest)));
  const hit = cache.get(id);
  if (hit && Date.now() < hit.expires) return hit.value as Promise<T>;
  if (cache.size >= 500) cache.delete(cache.keys().next().value!);
  const value = load().catch((error) => {
    cache.delete(id);
    throw error;
  });
  cache.set(id, { expires: Date.now() + 3600000, value });
  return value;
}
export async function get(url: string, timeout = 5500) {
  if (url.startsWith("https://musicbrainz.org")) {
    const wait = Math.max(0, nextRequest - Date.now());
    if (wait > 3000) throw new Error("Busy");
    nextRequest = Date.now() + wait + 1100;
    if (wait) await new Promise((r) => setTimeout(r, wait));
  }
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
    headers: typeof window !== "undefined" ? {} : {
      "User-Agent": "CrateDigger/1.0 (https://github.com/ChasingCars2002/MusicWeb)",
      "Accept-Language": "en-US",
    },
  });
  if (!res.ok) throw new Error("Service unavailable");
  return res;
}
export const json = <T>(url: string) => cached<T>(url, async () => (await get(url)).json());
export const clean = (v: unknown, max = 160) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export function failure(error: string, status = 400) {
  return Response.json({ error }, { status });
}
