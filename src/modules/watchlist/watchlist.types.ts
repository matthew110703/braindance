import { TMDBMovieDetails } from "../movie/movie.types.js";
import { TMDBTvDetails } from "../tv/tv.types.js";

export type WatchlistMediaKind = "movie" | "tv" | "anime";

export interface WatchlistActionResponse {
  success: boolean;
  message: string;
  media_id: number;
  media_type?: WatchlistMediaKind;
  count: number;
}

export interface WatchlistCheckResponse {
  media_id: number;
  media_type?: WatchlistMediaKind;
  item_present: boolean;
}

export type WatchlistHydratedItem = (TMDBMovieDetails | TMDBTvDetails | Record<string, unknown>) & {
  media_type: WatchlistMediaKind;
};

export interface WatchlistResponse {
  page: number;
  total_pages: number;
  total_results: number;
  results: WatchlistHydratedItem[];
}
