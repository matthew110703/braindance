import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { ApiError } from "../../utils/apiError.js";
import { animeService } from "./anime.service.js";

export class AnimeController {
  getFeed = asyncHandler(async (_req: Request, res: Response) => {
    const data = await animeService.getFeed();
    res.status(200).json({ success: true, data });
  });

  discover = asyncHandler(async (req: Request, res: Response) => {
    const q = req.query as unknown as {
      page: number;
      perPage: number;
      genre?: string;
      format: string;
      season: string;
      year?: number;
      status: string;
      sort: string;
    };
    const data = await animeService.discover(q);
    res.status(200).json({ success: true, data, ...data });
  });

  getSchedule = asyncHandler(async (_req: Request, res: Response) => {
    const data = await animeService.getSchedule();
    res.status(200).json({ success: true, data });
  });

  getDetail = asyncHandler(async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const detail = await animeService.getDetail(id);
    if (!detail) {
      throw new ApiError(404, `Anime ${id} not found`);
    }
    res.status(200).json({ success: true, data: detail });
  });

  getSkipTimes = asyncHandler(async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const episode = Number(req.params.episode);
    const intervals = await animeService.getSkipTimes(id, episode);
    res.status(200).json({ success: true, data: intervals });
  });
}

export const animeController = new AnimeController();
