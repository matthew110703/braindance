import { Request, Response } from "express";
import { searchService, SearchService } from "./search.service.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiResponse } from "../../utils/apiResponse.js";
import {
  SearchMultiQuery,
  SearchMovieQuery,
  SearchTvQuery,
  SearchKeywordQuery,
  SearchFederatedQuery,
} from "./search.schema.js";

export class SearchController {
  constructor(private readonly service: SearchService = searchService) {}

  searchMulti = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as SearchMultiQuery;
    const result = await this.service.searchMulti(query);

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          result,
          `Multi-search results for '${query.query}' retrieved successfully`
        )
      );
  });

  searchMovies = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as SearchMovieQuery;
    const result = await this.service.searchMovies(query);

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          result,
          `Movie search results for '${query.query}' retrieved successfully`
        )
      );
  });

  searchTv = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as SearchTvQuery;
    const result = await this.service.searchTv(query);

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          result,
          `TV search results for '${query.query}' retrieved successfully`
        )
      );
  });

  searchKeywords = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as SearchKeywordQuery;
    const result = await this.service.searchKeywords(query);

    res
      .status(200)
      .json(
        new ApiResponse(
          200,
          result,
          `Keyword search results for '${query.query}' retrieved successfully`
        )
      );
  });

  searchFederated = asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as SearchFederatedQuery;
    const result = await this.service.searchFederated(query);
    res.status(200).json({
      success: true,
      data: result,
      results: result.results,
      page: result.page,
      totalPages: result.totalPages,
      totalResults: result.totalResults,
      hasNextPage: result.hasNextPage,
    });
  });

  getTrending = asyncHandler(async (_req: Request, res: Response) => {
    const chips = await this.service.getTrendingQueries();
    res.status(200).json({ success: true, data: chips });
  });
}

export const searchController = new SearchController();

