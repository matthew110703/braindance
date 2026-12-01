import { Router } from "express";
import { validate } from "../../middleware/validate.middleware.js";
import { cacheControl } from "../../middleware/cacheControl.middleware.js";
import { animeController } from "./anime.controller.js";
import {
  animeDiscoverQuerySchema,
  animeIdParamSchema,
  animeSkipParamsSchema,
} from "./anime.schema.js";

const router = Router();

router.get("/feed", cacheControl(300, 600), animeController.getFeed);
router.get(
  "/discover",
  cacheControl(300, 600),
  validate(animeDiscoverQuerySchema),
  animeController.discover
);
router.get("/schedule", cacheControl(600, 900), animeController.getSchedule);
router.get(
  "/:id/episodes/:episode/skip-times",
  cacheControl(86400, 172800),
  validate(animeSkipParamsSchema),
  animeController.getSkipTimes
);
router.get(
  "/:id",
  cacheControl(600, 1200),
  validate(animeIdParamSchema),
  animeController.getDetail
);

export default router;
