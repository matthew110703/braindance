import type { Request, Response, NextFunction } from "express";

/**
 * Sets public HTTP Cache-Control headers on read-only catalog/search responses.
 */
export function cacheControl(maxAgeSeconds: number, swrSeconds = maxAgeSeconds * 2) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader(
      "Cache-Control",
      `public, max-age=${maxAgeSeconds}, s-maxage=${maxAgeSeconds}, stale-while-revalidate=${swrSeconds}`
    );
    next();
  };
}
