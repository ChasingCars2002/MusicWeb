import { Track, formats, spotifyLink } from "./music";

export type Provider = "youtube" | "spotify";
export type Source = Provider | "preview";
export type Abilities = { youtubeSearch: boolean; spotifySearch: boolean };

/**
 * Sources to try for a track, best first. A song that cannot start on the
 * chosen service moves on to the other one, then to a 30-second preview.
 */
export function playbackPlan(track: Track, preferred: Provider, can: Abilities): Source[] {
  const studio = !track.format || track.format === formats[0];
  const available: Record<Provider, boolean> = {
    youtube: !!track.video || can.youtubeSearch,
    // Spotify has no equivalent for live sessions and mixes.
    spotify: studio && (!!spotifyLink(track) || can.spotifySearch),
  };
  // A pasted or hand-matched link is an explicit choice of video.
  const first = track.linked && track.video ? "youtube" : preferred;
  const order: Provider[] = first === "youtube" ? ["youtube", "spotify"] : ["spotify", "youtube"];
  const plan: Source[] = order.filter((source) => available[source]);
  if (studio && !(track.linked && track.artist === "YouTube")) plan.push("preview");
  return plan;
}
/** The service a listener will hear first, for labels. */
export const playsOn = (track: Track, preferred: Provider, can: Abilities) => playbackPlan(track, preferred, can)[0];
export const sourceName = { youtube: "YouTube", spotify: "Spotify", preview: "30-second preview" };
