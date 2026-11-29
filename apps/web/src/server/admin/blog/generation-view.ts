import "server-only";
import {
  generationSpendSince,
  listGenerationRuns,
  loadGenerationSettings,
  type GenerationRunRow,
} from "@masar/db";
import {
  clubMonthStart,
  pipelineState,
  remainingCents,
  type GenerationSettings,
  type PipelineState,
} from "@masar/domain";
import { pipelineKeyConfigured } from "../../content-pipeline/key";
import { getDb } from "../../db";
import { clubTimezone } from "../content/timezone";

/** صفحة «توليد المقالات» (القرار 125): الحالة والسقف والإنفاق منذ أول شهر النادي وسجل الدورات. */
export interface GenerationPage {
  readonly state: PipelineState;
  readonly settings: GenerationSettings;
  readonly spentCents: number;
  readonly remainingCents: number;
  readonly runs: readonly GenerationRunRow[];
  readonly timeZone: string;
}

export async function loadGenerationPage(clubId: string, now: Date): Promise<GenerationPage> {
  const timeZone = await clubTimezone(clubId);
  const db = getDb();
  const [settings, spentCents, runs] = await Promise.all([
    loadGenerationSettings(db, clubId),
    generationSpendSince(db, clubId, clubMonthStart(now, timeZone)),
    listGenerationRuns(db, clubId),
  ]);
  return {
    state: pipelineState({
      keyConfigured: pipelineKeyConfigured(),
      capCents: settings.monthlyCapCents,
      spentCents,
    }),
    settings,
    spentCents,
    remainingCents: remainingCents(settings.monthlyCapCents, spentCents),
    runs,
    timeZone,
  };
}
