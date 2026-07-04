export type Dim = "sonic" | "emotional" | "lineage" | "surprise";

export const DIM_COLORS: Record<Dim, string> = {
  sonic: "#4FA3FF",
  emotional: "#FFB347",
  lineage: "#5BD9A3",
  surprise: "#B07CFF",
};

export const DIM_LABELS: Record<Dim, string> = {
  sonic: "Sonic",
  emotional: "Emotional",
  lineage: "Lineage",
  surprise: "Surprise",
};

export type Album = { title: string; year: number; note: string };

export type SimilarArtist = {
  name: string;
  sonic: string;
  emotional: string;
  lineage: string;
  hook: string;
  primary_dimension: Exclude<Dim, "surprise">;
  surprise_factor: "low" | "high";
};

export type SimilarPayload = {
  tags: string[];
  era: string;
  origin: string;
  bio: string;
  essential_track: string;
  deep_cut: string;
  trivia: string[];
  top_albums: Album[];
  similar: SimilarArtist[];
};

export type ArtistNode = {
  id: string; // artist name = unique id
  depth: number; // hops from seed
  expanded: boolean;
  tags?: string[];
  era?: string;
  origin?: string;
  bio?: string;
  essentialTrack?: string;
  deepCut?: string;
  trivia?: string[];
  albums?: Album[];
  reasons?: SimilarArtist; // why this node was linked in
  viaColor?: string;
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
  vx?: number;
  vy?: number;
};

export type ArtistLink = {
  id: string; // `${source}→${target}`
  source: string | ArtistNode;
  target: string | ArtistNode;
  dimension: Dim;
  color: string;
  surprise: boolean;
  reasonText: string;
};

/** A link with endpoints flattened to ids, for localStorage persistence. */
export type SavedLink = Omit<ArtistLink, "source" | "target"> & {
  source: string;
  target: string;
};

export type SavedWeb = {
  v: 1;
  nodes: ArtistNode[];
  links: SavedLink[];
  trail: string[];
};

/** An artist pinned to the user's crate (favorites). */
export type CrateItem = {
  id: string;
  era?: string;
  essentialTrack?: string;
  viaColor?: string;
};
