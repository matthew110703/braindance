import { tmdbAdapter, TMDBAdapter } from "../../adapters/tmdb.adapter.js";
import { animeService } from "../anime/anime.service.js";
import { withTieredCache } from "../../utils/tieredCache.util.js";
import {
  SearchMultiQuery,
  SearchMovieQuery,
  SearchTvQuery,
  SearchKeywordQuery,
  SearchFederatedQuery,
} from "./search.schema.js";
import {
  TMDBSearchMultiResponse,
  TMDBSearchMovieResponse,
  TMDBSearchTvResponse,
  TMDBSearchKeywordResponse,
} from "./search.types.js";

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p";

const TMDB_GENRE_NAME_BY_ID: Record<number, string> = {
  28: "Action",
  12: "Adventure",
  16: "Animation",
  35: "Comedy",
  80: "Crime",
  99: "Documentary",
  18: "Drama",
  10751: "Family",
  14: "Fantasy",
  36: "History",
  27: "Horror",
  10402: "Music",
  9648: "Mystery",
  10749: "Romance",
  878: "Sci-Fi",
  53: "Thriller",
  10752: "War",
  37: "Western",
  10759: "Action & Adventure",
  10765: "Sci-Fi & Fantasy",
};

export interface FederatedCard {
  id: number;
  malId?: number | null;
  tmdbId?: number | null;
  type: "movie" | "tv" | "anime";
  title: string;
  meta: string;
  badge?: string;
  format?: string;
  imageUrl: string;
  backdropUrl?: string;
  rating?: number;
  overview?: string;
  year?: string;
  genres?: string[];
  genreIds?: number[];
  _popularity?: number;
  _score?: number;
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function computeTextMatch(query: string, title: string): number {
  const q = normalizeTitleKey(query);
  const t = normalizeTitleKey(title);
  if (!q || !t) return 0;
  if (t === q) return 1.0;
  if (t.startsWith(q)) return 0.85;
  if (t.includes(q)) return 0.65;
  const qWords = q.split(" ").filter(Boolean);
  const matchedWords = qWords.filter((w) => t.includes(w)).length;
  return qWords.length > 0 ? 0.45 * (matchedWords / qWords.length) : 0;
}

function mapTmdbRawToFederatedCard(item: Record<string, unknown>, forcedType?: "movie" | "tv"): FederatedCard | null {
  const rawType = forcedType ?? (item.media_type as string | undefined);
  if (rawType === "person" || rawType === "collection") return null;
  if (!forcedType && rawType && rawType !== "movie" && rawType !== "tv") return null;
  const isTv =
    rawType === "tv" ||
    (!rawType && "first_air_date" in item && !("title" in item));
  const isMovie =
    rawType === "movie" ||
    (!rawType && !isTv && "title" in item);
  if (!isTv && !isMovie) return null;
  const type: "movie" | "tv" = isTv ? "tv" : "movie";
  const numId = Number(item.id);
  if (!Number.isInteger(numId) || numId <= 0) return null;
  const title = String(isTv ? item.name ?? "" : item.title ?? "").trim();
  if (!title) return null;

  const posterPath = item.poster_path as string | null | undefined;
  const backdropPath = item.backdrop_path as string | null | undefined;
  const dateStr = String(isTv ? item.first_air_date ?? "" : item.release_date ?? "");
  const year = dateStr.length >= 4 ? dateStr.slice(0, 4) : undefined;
  const voteAvg = typeof item.vote_average === "number" ? item.vote_average : 0;
  const genreIds = Array.isArray(item.genre_ids) ? (item.genre_ids as number[]) : [];
  const genres = genreIds
    .map((id) => TMDB_GENRE_NAME_BY_ID[id])
    .filter((g): g is string => Boolean(g));

  return {
    id: numId,
    type,
    title,
    meta: isTv ? "TV Series" : "Movie",
    imageUrl: posterPath ? `${TMDB_IMAGE_BASE}/w500${posterPath}` : "",
    backdropUrl: backdropPath ? `${TMDB_IMAGE_BASE}/w1280${backdropPath}` : undefined,
    rating: voteAvg > 0 ? Number(voteAvg.toFixed(1)) : undefined,
    overview: typeof item.overview === "string" ? item.overview : "",
    year,
    genreIds,
    genres,
    _popularity: typeof item.popularity === "number" ? item.popularity : 0,
  };
}

export class SearchService {
  constructor(private readonly adapter: TMDBAdapter = tmdbAdapter) {}

  async searchMulti(query: SearchMultiQuery): Promise<TMDBSearchMultiResponse> {
    const key = `tmdb:search:multi:${query.query.toLowerCase()}:${query.page}:${query.language}:${query.include_adult}`;
    return withTieredCache(
      key,
      () => this.adapter.get<TMDBSearchMultiResponse>("/search/multi", query as Record<string, unknown>),
      { ttlMs: 3 * 60 * 1000, persistL2: false }
    );
  }

  async searchMovies(query: SearchMovieQuery): Promise<TMDBSearchMovieResponse> {
    const key = `tmdb:search:movie:${query.query.toLowerCase()}:${query.page}:${query.year ?? ""}:${query.primary_release_year ?? ""}`;
    return withTieredCache(
      key,
      () => this.adapter.get<TMDBSearchMovieResponse>("/search/movie", query as Record<string, unknown>),
      { ttlMs: 3 * 60 * 1000, persistL2: false }
    );
  }

  async searchTv(query: SearchTvQuery): Promise<TMDBSearchTvResponse> {
    const key = `tmdb:search:tv:${query.query.toLowerCase()}:${query.page}:${query.year ?? ""}:${query.first_air_date_year ?? ""}`;
    return withTieredCache(
      key,
      () => this.adapter.get<TMDBSearchTvResponse>("/search/tv", query as Record<string, unknown>),
      { ttlMs: 3 * 60 * 1000, persistL2: false }
    );
  }

  async searchKeywords(query: SearchKeywordQuery): Promise<TMDBSearchKeywordResponse> {
    return this.adapter.get<TMDBSearchKeywordResponse>(
      "/search/keyword",
      query as Record<string, unknown>
    );
  }

  async searchFederated(params: SearchFederatedQuery) {
    const cacheKey = `search:federated:${JSON.stringify(params)}`;
    return withTieredCache(
      cacheKey,
      async () => {
        const { query, type, page, year, genre, sort, language, include_adult } = params;

        if (type === "anime") {
          const anime = await animeService.search(query, page, 24);
          let items = anime.results.map((a, idx) => ({
            ...a,
            _popularity: anime.rawNodes[idx]?.popularity ?? Math.max(10, 100 - idx * 3),
          })) as FederatedCard[];
          items = this.applyFiltersAndSort(items, query, { year, genre, sort });
          return {
            results: items.map(({ _popularity, _score, ...rest }) => rest),
            page: anime.pageInfo.currentPage,
            totalPages: anime.pageInfo.lastPage,
            totalResults: anime.pageInfo.total,
            hasNextPage: anime.pageInfo.hasNextPage,
          };
        }

        if (type === "movie") {
          const res = await this.searchMovies({
            query,
            page,
            language,
            include_adult,
            primary_release_year: year,
          });
          let items = (res.results ?? [])
            .map((m) => mapTmdbRawToFederatedCard(m as unknown as Record<string, unknown>, "movie"))
            .filter((c): c is FederatedCard => Boolean(c));
          items = this.applyFiltersAndSort(items, query, { year, genre, sort });
          return {
            results: items.map(({ _popularity, _score, ...rest }) => rest),
            page: res.page || page,
            totalPages: res.total_pages || 1,
            totalResults: res.total_results || items.length,
            hasNextPage: (res.page || page) < (res.total_pages || 1),
          };
        }

        if (type === "tv") {
          const res = await this.searchTv({
            query,
            page,
            language,
            include_adult,
            first_air_date_year: year,
          });
          let items = (res.results ?? [])
            .map((t) => mapTmdbRawToFederatedCard(t as unknown as Record<string, unknown>, "tv"))
            .filter((c): c is FederatedCard => Boolean(c));
          items = this.applyFiltersAndSort(items, query, { year, genre, sort });
          return {
            results: items.map(({ _popularity, _score, ...rest }) => rest),
            page: res.page || page,
            totalPages: res.total_pages || 1,
            totalResults: res.total_results || items.length,
            hasNextPage: (res.page || page) < (res.total_pages || 1),
          };
        }

        // Federated "all": TMDB Multi + AniList in parallel
        const [tmdbSettled, animeSettled] = await Promise.allSettled([
          this.searchMulti({ query, page, language, include_adult }),
          query.trim().length >= 2 ? animeService.search(query, page, 20) : Promise.resolve(null),
        ]);

        const tmdbRes = tmdbSettled.status === "fulfilled" ? tmdbSettled.value : null;
        const animeRes = animeSettled.status === "fulfilled" ? animeSettled.value : null;

        const tmdbCards: FederatedCard[] = (tmdbRes?.results ?? [])
          .map((item) => mapTmdbRawToFederatedCard(item as unknown as Record<string, unknown>))
          .filter((c): c is FederatedCard => Boolean(c));

        const animeCards: FederatedCard[] = (animeRes?.results ?? []).map((a, idx) => ({
          ...a,
          _popularity: animeRes?.rawNodes[idx]?.popularity ?? Math.max(10, 100 - idx * 3),
        }));

        // Deduplicate cross-listed anime appearing in TMDB TV/Animation
        const animeByTitleYear = new Map<string, FederatedCard>();
        for (const a of animeCards) {
          animeByTitleYear.set(`${normalizeTitleKey(a.title)}::${a.year ?? ""}`, a);
          animeByTitleYear.set(normalizeTitleKey(a.title), a);
        }

        const dedupedTmdb: FederatedCard[] = [];
        for (const t of tmdbCards) {
          const isAnim = (t.genreIds ?? []).includes(16);
          const match =
            animeByTitleYear.get(`${normalizeTitleKey(t.title)}::${t.year ?? ""}`) ??
            (isAnim ? animeByTitleYear.get(normalizeTitleKey(t.title)) : undefined);
          if (match) {
            if (!match.tmdbId) match.tmdbId = t.id;
            continue;
          }
          dedupedTmdb.push(t);
        }

        let merged = [...dedupedTmdb, ...animeCards];
        merged = this.applyFiltersAndSort(merged, query, { year, genre, sort });

        const totalPages = Math.max(tmdbRes?.total_pages ?? 1, animeRes?.pageInfo.lastPage ?? 1);
        const totalResults = (tmdbRes?.total_results ?? 0) + (animeRes?.pageInfo.total ?? 0);

        return {
          results: merged.map(({ _popularity, _score, ...rest }) => rest),
          page,
          totalPages,
          totalResults,
          hasNextPage: page < totalPages,
        };
      },
      { ttlMs: 3 * 60 * 1000, persistL2: true }
    );
  }

  private applyFiltersAndSort(
    items: FederatedCard[],
    query: string,
    filters: { year?: string; genre?: string; sort?: string }
  ): FederatedCard[] {
    let filtered = items;
    if (filters.year) {
      filtered = filtered.filter((item) => item.year === filters.year);
    }
    if (filters.genre && filters.genre.toLowerCase() !== "all") {
      const target = filters.genre.trim().toLowerCase();
      filtered = filtered.filter((item) =>
        (item.genres ?? []).some((g) => g.toLowerCase().includes(target))
      );
    }

    const maxPop = Math.max(1, ...filtered.map((i) => i._popularity ?? 1));

    const scored = filtered.map((item) => {
      const textMatch = computeTextMatch(query, item.title);
      const normPop = Math.min(1, Math.log10(1 + (item._popularity ?? 0)) / Math.log10(1 + maxPop));
      const normRating = Math.min(1, (item.rating ?? 6.5) / 10);
      const relevance = textMatch * 0.5 + normPop * 0.3 + normRating * 0.2;
      return { ...item, _score: relevance };
    });

    if (filters.sort === "rating") {
      scored.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (filters.sort === "popularity") {
      scored.sort((a, b) => (b._popularity ?? 0) - (a._popularity ?? 0));
    } else if (filters.sort === "newest") {
      scored.sort((a, b) => Number(b.year ?? 0) - Number(a.year ?? 0));
    } else {
      scored.sort((a, b) => (b._score ?? 0) - (a._score ?? 0));
    }

    return scored;
  }

  async getTrendingQueries() {
    return withTieredCache(
      "search:trending:chips",
      async () => {
        const [tmdbSettled, animeSettled] = await Promise.allSettled([
          this.adapter.get<{ results?: Array<{ title?: string; name?: string }> }>("/trending/all/day"),
          animeService.getFeed(),
        ]);

        const chips: string[] = [];
        const seen = new Set<string>();
        const push = (label?: string) => {
          const clean = label?.trim();
          if (!clean) return;
          const k = clean.toLowerCase();
          if (seen.has(k)) return;
          seen.add(k);
          chips.push(clean);
        };

        const tmdbList =
          tmdbSettled.status === "fulfilled" ? tmdbSettled.value.results ?? [] : [];
        const animeList =
          animeSettled.status === "fulfilled" ? animeSettled.value.trending ?? [] : [];

        for (let i = 0; i < 6; i++) {
          if (tmdbList[i]) push(tmdbList[i].title || tmdbList[i].name);
          if (animeList[i]) push(animeList[i].title);
        }

        return chips.slice(0, 10);
      },
      { ttlMs: 30 * 60 * 1000, persistL2: true }
    );
  }
}

export const searchService = new SearchService();
