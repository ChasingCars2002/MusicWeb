import { useEffect, useState } from "react";
import { api } from "@/lib/music";
import type { Found } from "@/lib/providers";

const none: Found = { artists: [], songs: [] };
const recent = new Map<string, Found>();
export async function searchOnline(query: string) {
  const id = query.trim().toLowerCase();
  const known = recent.get(id);
  if (known) return known;
  const found = await api<Found>("discover", { artist: query, search: true });
  if (recent.size >= 60) recent.delete(recent.keys().next().value!);
  recent.set(id, found);
  return found;
}
/** Artists and songs from online providers, looked up once typing pauses. */
export function useOnlineSearch(query: string, enabled: boolean) {
  const [state, setState] = useState({ query: "", found: none, searching: false });
  const text = query.trim();
  const wanted = enabled && text.length > 1 && !/https?:|spotify:/i.test(text);
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    setState((old) => ({ ...old, searching: true }));
    const timer = setTimeout(
      () =>
        searchOnline(text)
          .catch(() => none)
          .then((found) => {
            if (active) setState({ query: text, found, searching: false });
          }),
      350,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [text, wanted]);
  const current = wanted && state.query === text;
  return { found: current ? state.found : none, searching: wanted && !current };
}
