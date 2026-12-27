import "server-only";
import { findRelease, latestRelease, oldestClubId } from "@masar/db";
import { getDb } from "../db";
import { logger } from "../logger";
import { textRegistry } from "./registry";
import { createPublishedReader } from "./resolver";

/** قارئ الإصدار المنشور الوحيد في العملية. بلا Next ولا معاينة، فيقرأ به عامل البريد أيضًا (القرار 184). */
export const readPublished = createPublishedReader(
  {
    siteClubId: () => oldestClubId(getDb()),
    latestReleaseId: async (clubId) => (await latestRelease(getDb(), clubId))?.id ?? null,
    releaseSnapshot: async (clubId, releaseId) =>
      (await findRelease(getDb(), clubId, releaseId))?.snapshot ?? null,
  },
  textRegistry,
  logger,
);
