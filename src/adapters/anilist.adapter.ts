import { ApiError } from "../utils/apiError.js";
import { logger } from "../config/logger.config.js";

const ANILIST_ENDPOINT = "https://graphql.anilist.co";
const ANISKIP_ENDPOINT = "https://api.aniskip.com/v2/skip-times";

export class AniListRateLimitError extends ApiError {
  constructor(retryAfterSeconds = 60) {
    super(429, `AniList rate limited. Retry after ${retryAfterSeconds}s.`);
  }
}

export async function postAniListGraphQL<TData>(
  query: string,
  variables: Record<string, unknown>,
  signal?: AbortSignal
): Promise<TData> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const response = await fetch(ANILIST_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "User-Agent": "Braindance/1.0 (+https://afterlife.local)",
      },
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });

    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after") || 60);
      throw new AniListRateLimitError(Number.isFinite(retryAfter) ? retryAfter : 60);
    }

    if (!response.ok) {
      throw new ApiError(
        response.status >= 500 ? 502 : response.status,
        `AniList GraphQL HTTP ${response.status}`
      );
    }

    const json = (await response.json()) as {
      data?: TData;
      errors?: Array<{ message?: string; status?: number }>;
    };

    if (json.errors?.length && !json.data) {
      const first = json.errors[0];
      throw new ApiError(first?.status || 502, first?.message || "AniList GraphQL error");
    }

    if (!json.data) {
      throw new ApiError(502, "AniList returned empty payload");
    }

    return json.data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if ((err as Error)?.name === "AbortError") {
      throw new ApiError(504, "AniList request timed out or was aborted");
    }
    logger.error({ err }, "[AniListAdapter] GraphQL request failed");
    throw new ApiError(502, "Failed to reach AniList API");
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

export interface RawAniSkipResult {
  intervalId: string;
  skipType: "op" | "ed" | "recap" | "mixed-op" | "mixed-ed";
  startTime: number;
  endTime: number;
  episodeLength?: number;
}

export async function fetchAniSkipIntervals(
  malId: number,
  episode: number
): Promise<RawAniSkipResult[]> {
  if (!malId || malId <= 0 || !episode || episode <= 0) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const url = `${ANISKIP_ENDPOINT}/${malId}/${episode}?types[]=op&types[]=ed&types[]=recap&episodeLength=0`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      found?: boolean;
      results?: Array<{
        skipId?: string;
        skipType?: string;
        interval?: { startTime?: number; endTime?: number };
        episodeLength?: number;
      }>;
    };
    if (!json.found || !Array.isArray(json.results)) return [];
    return json.results
      .filter(
        (r) =>
          r.interval &&
          typeof r.interval.startTime === "number" &&
          typeof r.interval.endTime === "number" &&
          r.interval.endTime > r.interval.startTime
      )
      .map((r, idx) => ({
        intervalId: r.skipId || `${r.skipType || "op"}-${idx}`,
        skipType: (r.skipType as RawAniSkipResult["skipType"]) || "op",
        startTime: r.interval!.startTime!,
        endTime: r.interval!.endTime!,
        episodeLength: r.episodeLength,
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}
