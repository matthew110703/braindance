import {
  fetchAniSkipIntervals,
  postAniListGraphQL,
  type RawAniSkipResult,
} from "../../adapters/anilist.adapter.js";
import { withTieredCache } from "../../utils/tieredCache.util.js";

const CARD_FIELDS = `
  id
  idMal
  title { romaji english native }
  episodes
  nextAiringEpisode { episode airingAt timeUntilAiring }
  status
  format
  seasonYear
  season
  startDate { year month day }
  averageScore
  duration
  genres
  description(asHtml: false)
  studios(isMain: true) { nodes { name } }
  trailer { id site thumbnail }
  coverImage { large extraLarge color }
  bannerImage
`;

const LANDING_QUERY = `
query AnimeLanding($perPage: Int, $season: MediaSeason, $seasonYear: Int) {
  trending: Page(page: 1, perPage: $perPage) {
    media(type: ANIME, isAdult: false, sort: TRENDING_DESC) { ${CARD_FIELDS} }
  }
  popular: Page(page: 1, perPage: $perPage) {
    media(type: ANIME, isAdult: false, sort: POPULARITY_DESC) { ${CARD_FIELDS} }
  }
  topScored: Page(page: 1, perPage: $perPage) {
    media(type: ANIME, isAdult: false, sort: SCORE_DESC) { ${CARD_FIELDS} }
  }
  thisSeason: Page(page: 1, perPage: $perPage) {
    media(type: ANIME, isAdult: false, season: $season, seasonYear: $seasonYear, sort: POPULARITY_DESC) {
      ${CARD_FIELDS}
    }
  }
  airing: Page(page: 1, perPage: $perPage) {
    media(type: ANIME, isAdult: false, status: RELEASING, sort: POPULARITY_DESC) { ${CARD_FIELDS} }
  }
}
`;

const DISCOVER_QUERY = `
query AnimeDiscover(
  $page: Int,
  $perPage: Int,
  $genre: String,
  $format: MediaFormat,
  $season: MediaSeason,
  $seasonYear: Int,
  $status: MediaStatus,
  $sort: [MediaSort]
) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { total currentPage lastPage hasNextPage }
    media(
      type: ANIME,
      isAdult: false,
      genre: $genre,
      format: $format,
      season: $season,
      seasonYear: $seasonYear,
      status: $status,
      sort: $sort
    ) {
      ${CARD_FIELDS}
    }
  }
}
`;

const SCHEDULE_QUERY = `
query AnimeSchedule($start: Int, $end: Int, $page: Int) {
  Page(page: $page, perPage: 50) {
    pageInfo { hasNextPage }
    airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
      id
      airingAt
      timeUntilAiring
      episode
      media {
        ${CARD_FIELDS}
      }
    }
  }
}
`;

const SEASON_NODE_FIELDS = `
  id
  idMal
  type
  format
  status
  title { romaji english native }
  episodes
  nextAiringEpisode { episode airingAt timeUntilAiring }
  season
  seasonYear
  startDate { year month day }
  averageScore
  coverImage { large extraLarge }
  relations {
    edges {
      relationType
      node {
        id
        idMal
        type
        format
        status
        title { romaji english native }
        episodes
        season
        seasonYear
        startDate { year month day }
        averageScore
        coverImage { large extraLarge }
      }
    }
  }
`;

const SEASON_LINKS_QUERY = `
query AnimeSeasonLinks($ids: [Int]) {
  Page(page: 1, perPage: 50) {
    media(id_in: $ids, type: ANIME, isAdult: false) {
      ${SEASON_NODE_FIELDS}
    }
  }
}
`;

const DETAIL_QUERY = `
query AnimeDetail($id: Int) {
  Media(id: $id, type: ANIME, isAdult: false) {
    ${CARD_FIELDS}
    streamingEpisodes { title thumbnail }
    characters(perPage: 12, sort: [ROLE, RELEVANCE, ID]) {
      edges {
        role
        node {
          id
          name { full }
          image { medium large }
        }
        voiceActors(language: JAPANESE, sort: RELEVANCE) {
          id
          name { full }
          languageV2
          image { medium }
        }
      }
    }
    recommendations(perPage: 16, sort: RATING_DESC) {
      nodes { mediaRecommendation { ${CARD_FIELDS} } }
    }
    relations {
      edges {
        relationType
        node { ${SEASON_NODE_FIELDS} }
      }
    }
  }
}
`;

const SEARCH_QUERY = `
query AnimeSearch($page: Int, $perPage: Int, $search: String) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { total currentPage lastPage hasNextPage }
    media(type: ANIME, isAdult: false, search: $search, sort: SEARCH_MATCH) {
      ${CARD_FIELDS}
      popularity
      synonyms
    }
  }
}
`;

const SUMMARY_QUERY = `
query AnimeSummary($id: Int) {
  Media(id: $id, type: ANIME, isAdult: false) {
    ${CARD_FIELDS}
  }
}
`;

export interface AniListRawNode {
  id: number;
  idMal?: number | null;
  type?: string;
  format?: string | null;
  status?: string | null;
  title?: { romaji?: string | null; english?: string | null; native?: string | null } | null;
  episodes?: number | null;
  nextAiringEpisode?: {
    episode?: number | null;
    airingAt?: number | null;
    timeUntilAiring?: number | null;
  } | null;
  season?: string | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null; month?: number | null; day?: number | null } | null;
  averageScore?: number | null;
  duration?: number | null;
  genres?: string[] | null;
  description?: string | null;
  popularity?: number | null;
  synonyms?: string[] | null;
  studios?: { nodes?: Array<{ name?: string | null }> | null } | null;
  trailer?: { id?: string | null; site?: string | null; thumbnail?: string | null } | null;
  coverImage?: { large?: string | null; extraLarge?: string | null; color?: string | null } | null;
  bannerImage?: string | null;
  streamingEpisodes?: Array<{ title?: string | null; thumbnail?: string | null }> | null;
  characters?: {
    edges?: Array<{
      role?: string | null;
      node?: {
        id?: number | null;
        name?: { full?: string | null } | null;
        image?: { medium?: string | null; large?: string | null } | null;
      } | null;
      voiceActors?: Array<{
        id?: number | null;
        name?: { full?: string | null } | null;
        languageV2?: string | null;
        image?: { medium?: string | null } | null;
      }> | null;
    }> | null;
  } | null;
  recommendations?: {
    nodes?: Array<{ mediaRecommendation?: AniListRawNode | null }> | null;
  } | null;
  relations?: {
    edges?: Array<{ relationType?: string | null; node?: AniListRawNode | null }> | null;
  } | null;
}

const CHAIN_RELATIONS = new Set(["PREQUEL", "SEQUEL"]);
const MAINLINE_TV_FORMATS = new Set(["TV", "TV_SHORT", "ONA"]);
const CHAIN_BRIDGE_FORMATS = new Set(["TV", "TV_SHORT", "ONA", "MOVIE", "SPECIAL"]);
const RELATED_RELATIONS = new Set(["SIDE_STORY", "SPIN_OFF", "SUMMARY", "PARENT", "ALTERNATIVE"]);

export function currentAnimeSeason(): {
  season: "WINTER" | "SPRING" | "SUMMER" | "FALL";
  seasonYear: number;
} {
  const now = new Date();
  const month = now.getUTCMonth() + 1;
  const year = now.getUTCFullYear();
  if (month <= 3) return { season: "WINTER", seasonYear: year };
  if (month <= 6) return { season: "SPRING", seasonYear: year };
  if (month <= 9) return { season: "SUMMER", seasonYear: year };
  return { season: "FALL", seasonYear: year };
}

function pickTitle(node: AniListRawNode): string {
  return (
    node.title?.english?.trim() ||
    node.title?.romaji?.trim() ||
    node.title?.native?.trim() ||
    `Anime #${node.id}`
  );
}

function plainSynopsis(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function resolveAvailableEpisodes(node: AniListRawNode): {
  availableEpisodes: number;
  isOpenEnded: boolean;
} {
  if (node.status === "NOT_YET_RELEASED") {
    return { availableEpisodes: 0, isOpenEnded: false };
  }
  if (typeof node.episodes === "number" && node.episodes > 0) {
    return { availableEpisodes: node.episodes, isOpenEnded: false };
  }
  const nextEp = node.nextAiringEpisode?.episode;
  if (typeof nextEp === "number" && nextEp > 1) {
    return { availableEpisodes: nextEp - 1, isOpenEnded: true };
  }
  const streamingCount = node.streamingEpisodes?.length ?? 0;
  return { availableEpisodes: Math.max(streamingCount, 24), isOpenEnded: true };
}

export function mapAniListNodeToCard(node: AniListRawNode) {
  const rating =
    typeof node.averageScore === "number" && node.averageScore > 0
      ? Number((node.averageScore / 10).toFixed(1))
      : undefined;
  const year =
    node.seasonYear || node.startDate?.year
      ? String(node.seasonYear || node.startDate?.year)
      : undefined;
  const studios =
    node.studios?.nodes
      ?.map((s) => s.name?.trim())
      .filter((n): n is string => Boolean(n)) ?? [];

  const nextAiring =
    node.nextAiringEpisode?.episode && typeof node.nextAiringEpisode.timeUntilAiring === "number"
      ? {
          episode: node.nextAiringEpisode.episode,
          airingAt: node.nextAiringEpisode.airingAt ?? null,
          timeUntilAiring: node.nextAiringEpisode.timeUntilAiring,
        }
      : null;

  const badge =
    node.status === "RELEASING"
      ? "AIRING"
      : node.status === "NOT_YET_RELEASED"
      ? "UPCOMING"
      : undefined;

  return {
    id: node.id,
    malId: node.idMal ?? null,
    type: "anime" as const,
    title: pickTitle(node),
    meta: node.format || "TV",
    format: node.format || "TV",
    status: node.status || undefined,
    badge,
    imageUrl: node.coverImage?.extraLarge || node.coverImage?.large || "",
    backdropUrl: node.bannerImage || node.coverImage?.extraLarge || node.coverImage?.large || "",
    rating,
    overview: plainSynopsis(node.description),
    year,
    genres: node.genres ?? [],
    studios,
    episodes: node.episodes ?? null,
    nextAiring,
    trailerKey:
      node.trailer?.site?.toLowerCase() === "youtube" && node.trailer?.id
        ? node.trailer.id
        : undefined,
  };
}

function dateSortTuple(node: AniListRawNode): [number, number, number, number] {
  const y = node.startDate?.year ?? node.seasonYear ?? 9999;
  const m = node.startDate?.month ?? 13;
  const d = node.startDate?.day ?? 32;
  return [y, m, d, node.id];
}

function compareDateTuple(a: AniListRawNode, b: AniListRawNode): number {
  const ta = dateSortTuple(a);
  const tb = dateSortTuple(b);
  for (let i = 0; i < 4; i++) {
    if (ta[i] !== tb[i]) return ta[i] - tb[i];
  }
  return 0;
}

async function loadFranchiseGraph(root: AniListRawNode): Promise<Map<number, AniListRawNode>> {
  const nodes = new Map<number, AniListRawNode>([[root.id, root]]);
  const collectNeighbors = (node: AniListRawNode): number[] => {
    const ids: number[] = [];
    for (const edge of node.relations?.edges ?? []) {
      const target = edge.node;
      if (!target?.id || nodes.has(target.id)) continue;
      if (target.type && target.type !== "ANIME") continue;
      if (!edge.relationType || !CHAIN_RELATIONS.has(edge.relationType)) continue;
      if (target.format && !CHAIN_BRIDGE_FORMATS.has(target.format)) continue;
      ids.push(target.id);
    }
    return ids;
  };

  let pending = collectNeighbors(root);
  for (let hop = 0; hop < 2 && pending.length > 0; hop++) {
    const batch = [...new Set(pending)].sort((a, b) => a - b);
    try {
      const data = await postAniListGraphQL<{ Page?: { media?: AniListRawNode[] | null } }>(
        SEASON_LINKS_QUERY,
        { ids: batch }
      );
      const next = new Set<number>();
      for (const fetched of data.Page?.media ?? []) {
        if (!fetched?.id) continue;
        nodes.set(fetched.id, fetched);
        for (const neighborId of collectNeighbors(fetched)) {
          next.add(neighborId);
        }
      }
      pending = [...next];
    } catch {
      break;
    }
  }
  return nodes;
}

function buildTopologicalSeasons(
  root: AniListRawNode,
  graph: Map<number, AniListRawNode>
) {
  // Build directed edges: prequel -> sequel
  const adj = new Map<number, Set<number>>();
  const inDegree = new Map<number, number>();
  for (const id of graph.keys()) {
    adj.set(id, new Set());
    inDegree.set(id, 0);
  }

  for (const [id, node] of graph.entries()) {
    for (const edge of node.relations?.edges ?? []) {
      const otherId = edge.node?.id;
      if (!otherId || !graph.has(otherId)) continue;
      if (edge.relationType === "SEQUEL") {
        if (!adj.get(id)!.has(otherId)) {
          adj.get(id)!.add(otherId);
          inDegree.set(otherId, (inDegree.get(otherId) ?? 0) + 1);
        }
      } else if (edge.relationType === "PREQUEL") {
        if (!adj.get(otherId)!.has(id)) {
          adj.get(otherId)!.add(id);
          inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
        }
      }
    }
  }

  // Kahn's topological sort breaking ties by chronological startDate
  const queue = [...graph.keys()]
    .filter((id) => (inDegree.get(id) ?? 0) === 0)
    .sort((a, b) => compareDateTuple(graph.get(a)!, graph.get(b)!));

  const orderedIds: number[] = [];
  const visited = new Set<number>();

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    orderedIds.push(curr);

    for (const nextId of adj.get(curr) ?? []) {
      inDegree.set(nextId, (inDegree.get(nextId) ?? 1) - 1);
      if ((inDegree.get(nextId) ?? 0) <= 0 && !visited.has(nextId)) {
        queue.push(nextId);
        queue.sort((a, b) => compareDateTuple(graph.get(a)!, graph.get(b)!));
      }
    }
  }

  // Append any cycle leftovers chronologically
  for (const id of [...graph.keys()].sort((a, b) => compareDateTuple(graph.get(a)!, graph.get(b)!))) {
    if (!visited.has(id)) orderedIds.push(id);
  }

  let seasonCounter = 0;
  const seasons = orderedIds
    .map((id) => graph.get(id)!)
    .filter((n) => MAINLINE_TV_FORMATS.has(n.format ?? "") || n.format === "MOVIE" || n.id === root.id)
    .map((node) => {
      const title = pickTitle(node);
      const isMovie = node.format === "MOVIE";
      const partMatch = title.match(/\b(?:part|cour)\s*(\d+)\b/i);
      const explicitSeasonMatch = title.match(/\bseason\s*(\d+)\b/i);
      let label: string;
      let seasonNumber: number | undefined;

      if (isMovie) {
        label = "Movie";
      } else {
        if (explicitSeasonMatch) {
          seasonNumber = Number(explicitSeasonMatch[1]);
          seasonCounter = Math.max(seasonCounter, seasonNumber);
          label = partMatch
            ? `Season ${seasonNumber} Part ${partMatch[1]}`
            : `Season ${seasonNumber}`;
        } else if (/final season/i.test(title)) {
          seasonCounter += 1;
          seasonNumber = seasonCounter;
          label = partMatch ? `Final Part ${partMatch[1]}` : "Final Season";
        } else {
          seasonCounter += 1;
          seasonNumber = seasonCounter;
          label = partMatch
            ? `Season ${seasonCounter} Part ${partMatch[1]}`
            : `Season ${seasonCounter}`;
        }
      }

      const { availableEpisodes } = resolveAvailableEpisodes(node);
      return {
        id: node.id,
        malId: node.idMal ?? null,
        seasonNumber,
        entryType: isMovie ? ("canon_movie" as const) : ("season" as const),
        label,
        title,
        format: node.format || "TV",
        status: node.status || "FINISHED",
        episodes: node.episodes ?? null,
        availableEpisodes,
        year: node.seasonYear || node.startDate?.year || undefined,
        season: node.season || undefined,
        posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || "",
        rating:
          typeof node.averageScore === "number" && node.averageScore > 0
            ? Number((node.averageScore / 10).toFixed(1))
            : undefined,
        nextAiring:
          node.nextAiringEpisode?.episode &&
          typeof node.nextAiringEpisode.timeUntilAiring === "number"
            ? {
                episode: node.nextAiringEpisode.episode,
                airingAt: node.nextAiringEpisode.airingAt ?? null,
                timeUntilAiring: node.nextAiringEpisode.timeUntilAiring,
              }
            : null,
      };
    });

  const seasonIds = new Set(seasons.map((s) => s.id));
  const relatedMap = new Map<number, ReturnType<typeof mapRelated>>();
  function mapRelated(edgeType: string, node: AniListRawNode) {
    return {
      id: node.id,
      relationType: edgeType,
      title: pickTitle(node),
      format: node.format || "SPECIAL",
      status: node.status || "FINISHED",
      year: node.seasonYear || node.startDate?.year || undefined,
      episodes: node.episodes ?? null,
      posterUrl: node.coverImage?.extraLarge || node.coverImage?.large || "",
      rating:
        typeof node.averageScore === "number" && node.averageScore > 0
          ? Number((node.averageScore / 10).toFixed(1))
          : undefined,
    };
  }

  for (const edge of root.relations?.edges ?? []) {
    const node = edge.node;
    if (!node?.id || seasonIds.has(node.id)) continue;
    if (node.type && node.type !== "ANIME") continue;
    if (!edge.relationType || !RELATED_RELATIONS.has(edge.relationType)) continue;
    if (!relatedMap.has(node.id)) {
      relatedMap.set(node.id, mapRelated(edge.relationType, node));
    }
  }

  return { seasons, relatedEntries: [...relatedMap.values()] };
}

class AnimeService {
  async getFeed() {
    const { season, seasonYear } = currentAnimeSeason();
    return withTieredCache(
      `anime:feed:${season}:${seasonYear}`,
      async () => {
        const data = await postAniListGraphQL<{
          trending?: { media?: AniListRawNode[] };
          popular?: { media?: AniListRawNode[] };
          topScored?: { media?: AniListRawNode[] };
          thisSeason?: { media?: AniListRawNode[] };
          airing?: { media?: AniListRawNode[] };
        }>(LANDING_QUERY, { perPage: 18, season, seasonYear });

        const trending = (data.trending?.media ?? []).map(mapAniListNodeToCard);
        const popular = (data.popular?.media ?? []).map(mapAniListNodeToCard);
        const topScored = (data.topScored?.media ?? []).map(mapAniListNodeToCard);
        const thisSeason = (data.thisSeason?.media ?? []).map(mapAniListNodeToCard);
        const airing = (data.airing?.media ?? []).map(mapAniListNodeToCard);

        const spotlightItems = trending
          .filter((item) => Boolean(item.backdropUrl))
          .slice(0, 5)
          .map((item) => ({ ...item, badge: "FEATURED ANIME" }));
        const spotlightAnime = spotlightItems[0] ?? trending[0] ?? null;

        return {
          spotlightAnime,
          spotlightItems,
          trending,
          popular,
          topScored,
          thisSeason,
          airing,
        };
      },
      { ttlMs: 5 * 60 * 1000, persistL2: true }
    );
  }

  async discover(params: {
    page: number;
    perPage: number;
    genre?: string;
    format: string;
    season: string;
    year?: number;
    status: string;
    sort: string;
  }) {
    const cacheKey = `anime:discover:${JSON.stringify(params)}`;
    return withTieredCache(
      cacheKey,
      async () => {
        const variables: Record<string, unknown> = {
          page: params.page,
          perPage: params.perPage,
          sort: [params.sort],
        };
        if (params.genre && params.genre !== "All Genres") variables.genre = params.genre;
        if (params.format !== "ALL") variables.format = params.format;
        if (params.season !== "ALL") variables.season = params.season;
        if (params.year) variables.seasonYear = params.year;
        if (params.status !== "ALL") variables.status = params.status;

        const data = await postAniListGraphQL<{
          Page?: {
            pageInfo?: {
              total?: number;
              currentPage?: number;
              lastPage?: number;
              hasNextPage?: boolean;
            };
            media?: AniListRawNode[];
          };
        }>(DISCOVER_QUERY, variables);

        const pageInfo = data.Page?.pageInfo;
        return {
          results: (data.Page?.media ?? []).map(mapAniListNodeToCard),
          page: pageInfo?.currentPage ?? params.page,
          totalPages: pageInfo?.lastPage ?? 1,
          totalResults: pageInfo?.total ?? 0,
          hasNextPage: Boolean(pageInfo?.hasNextPage),
        };
      },
      { ttlMs: 5 * 60 * 1000, persistL2: true }
    );
  }

  async getSchedule() {
    const nowSec = Math.floor(Date.now() / 1000);
    const startOfWindow = nowSec - 12 * 3600;
    const endOfWindow = nowSec + 7 * 86400;
    const bucketKey = Math.floor(nowSec / 600);

    return withTieredCache(
      `anime:schedule:${bucketKey}`,
      async () => {
        const data = await postAniListGraphQL<{
          Page?: {
            airingSchedules?: Array<{
              id: number;
              airingAt: number;
              timeUntilAiring: number;
              episode: number;
              media?: AniListRawNode | null;
            }>;
          };
        }>(SCHEDULE_QUERY, { start: startOfWindow, end: endOfWindow, page: 1 });

        const items = (data.Page?.airingSchedules ?? [])
          .filter((entry) => Boolean(entry.media?.id))
          .map((entry) => ({
            id: entry.id,
            airingAt: entry.airingAt,
            timeUntilAiring: entry.timeUntilAiring,
            episode: entry.episode,
            dayOfWeek: new Date(entry.airingAt * 1000).getUTCDay(),
            media: mapAniListNodeToCard(entry.media!),
          }));

        return { items };
      },
      { ttlMs: 10 * 60 * 1000, persistL2: true }
    );
  }

  async getDetail(id: number) {
    return withTieredCache(
      `anime:detail:v2:${id}`,
      async () => {
        const data = await postAniListGraphQL<{ Media?: AniListRawNode | null }>(
          DETAIL_QUERY,
          { id }
        );
        const media = data.Media;
        if (!media?.id) return null;

        const card = mapAniListNodeToCard(media);
        const { availableEpisodes, isOpenEnded } = resolveAvailableEpisodes(media);
        const graph = await loadFranchiseGraph(media);
        const { seasons, relatedEntries } = buildTopologicalSeasons(media, graph);

        const stills = (media.streamingEpisodes ?? []).reduce<
          Array<{ episode: number; title: string; image?: string }>
        >((acc, entry, index) => {
          const title = entry.title?.trim() || `Episode ${index + 1}`;
          const match = title.match(/episode\s*(\d+)/i) || title.match(/(\d+)/);
          const episode = match ? Number(match[1]) : index + 1;
          if (!Number.isFinite(episode) || episode < 1) return acc;
          acc.push({
            episode,
            title,
            image: entry.thumbnail?.trim() || undefined,
          });
          return acc;
        }, []);

        const characters = (media.characters?.edges ?? [])
          .filter((edge) => Boolean(edge.node?.id))
          .map((edge) => {
            const va = edge.voiceActors?.[0];
            return {
              id: edge.node!.id!,
              name: edge.node!.name?.full?.trim() || "Unknown",
              role: edge.role || "SUPPORTING",
              imageUrl: edge.node!.image?.large || edge.node!.image?.medium || "",
              voiceActor: va?.id
                ? {
                    id: va.id,
                    name: va.name?.full?.trim() || "Unknown",
                    language: va.languageV2 || "Japanese",
                    imageUrl: va.image?.medium || undefined,
                  }
                : null,
            };
          });

        const recommendations = (media.recommendations?.nodes ?? [])
          .map((n) => n.mediaRecommendation)
          .filter((m): m is AniListRawNode => Boolean(m?.id))
          .map(mapAniListNodeToCard);

        return {
          card,
          synopsis: plainSynopsis(media.description) || card.overview || "",
          episodes: availableEpisodes,
          isOpenEnded,
          idMal: media.idMal ?? null,
          studios: card.studios,
          trailer:
            media.trailer?.id && media.trailer?.site
              ? {
                  id: media.trailer.id,
                  site: media.trailer.site,
                  thumbnail: media.trailer.thumbnail ?? undefined,
                }
              : null,
          nextAiring: card.nextAiring,
          recommendations,
          stills,
          seasons,
          relatedEntries,
          characters,
        };
      },
      { ttlMs: 15 * 60 * 1000, persistL2: true }
    );
  }

  async getSummary(id: number) {
    return withTieredCache(
      `anime:summary:${id}`,
      async () => {
        const data = await postAniListGraphQL<{ Media?: AniListRawNode | null }>(
          SUMMARY_QUERY,
          { id }
        );
        return data.Media?.id ? mapAniListNodeToCard(data.Media) : null;
      },
      { ttlMs: 6 * 60 * 60 * 1000, persistL2: true }
    );
  }

  async search(query: string, page = 1, perPage = 20, signal?: AbortSignal) {
    const normalized = query.trim().toLowerCase();
    if (normalized.length < 2) {
      return {
        results: [],
        rawNodes: [] as AniListRawNode[],
        pageInfo: { currentPage: 1, lastPage: 1, hasNextPage: false, total: 0 },
      };
    }

    return withTieredCache(
      `anime:search:${normalized}:${page}:${perPage}`,
      async () => {
        const data = await postAniListGraphQL<{
          Page?: {
            pageInfo?: {
              total?: number;
              currentPage?: number;
              lastPage?: number;
              hasNextPage?: boolean;
            };
            media?: AniListRawNode[];
          };
        }>(SEARCH_QUERY, { page, perPage, search: query.trim() }, signal);

        const rawNodes = data.Page?.media ?? [];
        const pageInfo = data.Page?.pageInfo;
        return {
          results: rawNodes.map(mapAniListNodeToCard),
          rawNodes,
          pageInfo: {
            currentPage: pageInfo?.currentPage ?? page,
            lastPage: pageInfo?.lastPage ?? page,
            hasNextPage: Boolean(pageInfo?.hasNextPage),
            total: pageInfo?.total ?? 0,
          },
        };
      },
      { ttlMs: 5 * 60 * 1000, persistL2: true }
    );
  }

  async getSkipTimes(anilistId: number, episode: number): Promise<RawAniSkipResult[]> {
    const summary = await this.getSummary(anilistId);
    const malId = summary?.malId;
    if (!malId) return [];

    return withTieredCache(
      `aniskip:${malId}:${episode}`,
      () => fetchAniSkipIntervals(malId, episode),
      { ttlMs: 7 * 24 * 60 * 60 * 1000, persistL2: true }
    );
  }
}

export const animeService = new AnimeService();
