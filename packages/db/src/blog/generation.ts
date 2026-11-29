/**
 * خط توليد المقالات (القرار 125) في القاعدة: السقف والوتيرة والإنفاق وسجل الدورات. خامل في هذه المرحلة:
 * لا شيء ينشئ دورة، واللوحة تقرأ فقط وتحفظ الإعداد.
 */
import {
  DEFAULT_GENERATION_SETTINGS,
  DomainError,
  err,
  isCapCents,
  isGenerationRunStatus,
  isWeeklyCadence,
  ok,
  type GenerationRunStatus,
  type GenerationSettings,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { inTransaction } from "../commerce/transaction";
import { staffActor } from "../staff/audit";
import { writeBlogAudit } from "./audit";

export async function loadGenerationSettings(db: Db, clubId: string): Promise<GenerationSettings> {
  const row = await db.contentGenerationSettings.findUnique({ where: { clubId } });
  return row === null
    ? DEFAULT_GENERATION_SETTINGS
    : { monthlyCapCents: row.monthlyCapCents, weeklyCadence: row.weeklyCadence };
}

export function saveGenerationSettings(
  db: Db,
  input: {
    readonly clubId: string;
    readonly staffId: string;
    readonly settings: GenerationSettings;
    readonly now: Date;
  },
): Promise<Result<GenerationSettings, DomainError>> {
  const { settings } = input;
  if (!isCapCents(settings.monthlyCapCents)) {
    return Promise.resolve(
      err(new DomainError("validation", "blog.generation.cap_range", { field: "cap" })),
    );
  }
  if (!isWeeklyCadence(settings.weeklyCadence)) {
    return Promise.resolve(
      err(new DomainError("validation", "blog.generation.cadence_range", { field: "cadence" })),
    );
  }
  return inTransaction(db, async (tx) => {
    const data = { ...settings, updatedBy: input.staffId, updatedAt: input.now };
    await tx.contentGenerationSettings.upsert({
      where: { clubId: input.clubId },
      create: { clubId: input.clubId, ...data },
      update: data,
    });
    await writeBlogAudit(tx, {
      clubId: input.clubId,
      entityType: "content_generation",
      entityId: input.clubId,
      action: "generation_settings_updated",
      actor: staffActor(input.staffId),
      data: { capCents: settings.monthlyCapCents, cadence: settings.weeklyCadence },
      at: input.now,
    });
    return ok(settings);
  });
}

/** إنفاق الدورات منذ لحظة (بداية شهر النادي)، بسنتات الدولار. */
export async function generationSpendSince(db: Db, clubId: string, since: Date): Promise<number> {
  const total = await db.contentGenerationRun.aggregate({
    where: { clubId, startedAt: { gte: since } },
    _sum: { costCents: true },
  });
  return total._sum.costCents ?? 0;
}

export interface GenerationRunRow {
  readonly id: string;
  readonly status: GenerationRunStatus;
  readonly costCents: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly articleId: string | null;
  readonly failureReason: string | null;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
}

const RUNS_LIMIT = 50;

function runStatus(value: string): GenerationRunStatus {
  if (!isGenerationRunStatus(value)) {
    throw new Error(`content_generation_runs.status غير معروف: ${value}`);
  }
  return value;
}

export async function listGenerationRuns(db: Db, clubId: string): Promise<GenerationRunRow[]> {
  const rows = await db.contentGenerationRun.findMany({
    where: { clubId },
    orderBy: { startedAt: "desc" },
    take: RUNS_LIMIT,
  });
  return rows.map((row) => ({
    id: row.id,
    status: runStatus(row.status),
    costCents: row.costCents,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    articleId: row.articleId,
    failureReason: row.failureReason,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  }));
}
