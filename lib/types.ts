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
  essential_track: string;
  top_albums: Album[];
  similar: SimilarArtist[];
};

export type ArtistNode = {
  id: string; // artist name = unique id
  depth: number; // hops from seed
  expanded: boolean;
  tags?: string[];
  era?: string;
  essentialTrack?: string;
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
