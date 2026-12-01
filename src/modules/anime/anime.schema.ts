import { z } from "zod";

export const animeIdParamSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
  }),
});

export const animeSkipParamsSchema = z.object({
  params: z.object({
    id: z.coerce.number().int().positive(),
    episode: z.coerce.number().int().positive(),
  }),
});

export const animeDiscoverQuerySchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).max(100).default(1),
    perPage: z.coerce.number().int().min(1).max(24).default(18),
    genre: z.string().trim().max(60).optional(),
    format: z
      .enum(["ALL", "TV", "TV_SHORT", "MOVIE", "OVA", "ONA", "SPECIAL"])
      .default("ALL"),
    season: z.enum(["ALL", "WINTER", "SPRING", "SUMMER", "FALL"]).default("ALL"),
    year: z.coerce.number().int().min(1940).max(2035).optional(),
    status: z
      .enum(["ALL", "RELEASING", "FINISHED", "NOT_YET_RELEASED"])
      .default("ALL"),
    sort: z
      .enum(["TRENDING_DESC", "POPULARITY_DESC", "SCORE_DESC", "START_DATE_DESC"])
      .default("TRENDING_DESC"),
  }),
});
