/**
 * دورات خط التوليد (القرارات 130 و136): دورة جارية واحدة لكل نادٍ (قفل استشاري حول البدء، وفهرس فريد
 * جزئي سدًّا احتياطيًا)، وتكلفة ورموز وسجل مراحل تُحدَّث بعد كل مرحلة فيحسبها سقف الشهر فورًا، ونهاية
 * بسبب مسمّى. الدورة المعلّقة (عملية ماتت) تُغلق `stale` عند البدء التالي.
 */
import {
  DomainError,
  err,
  ok,
  topicAfterFailure,
  type GenerationFailure,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import { isUniqueViolation } from "../commerce/sql-errors";
import { inTransaction, type Tx } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";
import { staffActor } from "../staff/audit";
import { writeBlogAudit } from "./audit";

/** سطر مرحلة في السجل: أرقام ورموز ثابتة فقط، بلا نص مطالبة ولا رد ولا بيانات شخصية. */
export interface StageLogEntry {
  readonly stage: string;
  readonly outcome: "ok" | "failed" | "revise";
  /** النموذج الذي خدم الطلب فعلًا (قد يختلف عند التحويل الاحتياطي)، أو null لمرحلة كود */
  readonly model: string | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costCents: number;
  /** عدد قصير لمرحلة كود (مراجع مقبولة/مرفوضة…)، بلا نص */
  readonly kept?: number;
  readonly dropped?: number;
}

export interface RunStart {
  readonly clubId: string;
  readonly topicId: string;
  readonly trigger: "timer" | "manual";
  readonly requestedBy: string | null;
  readonly now: Date;
  /** دورة «جارية» بدأت قبل هذه اللحظة تُعد ميتة */
  readonly staleBefore: Date;
}

const BUSY = "editorial.run.busy";

async function reapStale(tx: Tx, input: RunStart): Promise<void> {
  await tx.contentGenerationRun.updateMany({
    where: { clubId: input.clubId, status: "running", startedAt: { lt: input.staleBefore } },
    data: { status: "failed", failureReason: "stale", finishedAt: input.now },
  });
}

async function startInTx(tx: Tx, input: RunStart): Promise<Result<string, DomainError>> {
  const key = `editorial-run:${input.clubId}`;
  const locked = await tx.$queryRaw<{ locked: boolean }[]>`
    SELECT pg_try_advisory_xact_lock(hashtextextended(${key}::text, 0)) AS locked`;
  if (locked[0]?.locked !== true) {
    return err(new DomainError("conflict", BUSY));
  }
  await reapStale(tx, input);
  const running = await tx.contentGenerationRun.count({
    where: { clubId: input.clubId, status: "running" },
  });
  if (running > 0) {
    return err(new DomainError("conflict", BUSY));
  }
  const run = await tx.contentGenerationRun.create({
    data: {
      clubId: input.clubId,
      status: "running",
      topicId: input.topicId,
      trigger: input.trigger,
      requestedBy: input.requestedBy,
      startedAt: input.now,
    },
    select: { id: true },
  });
  await writeBlogAudit(tx, {
    clubId: input.clubId,
    entityType: "content_generation",
    entityId: run.id,
    action: "generation_run_started",
    toState: "running",
    actor: input.requestedBy === null ? "system" : staffActor(input.requestedBy),
    data: { trigger: input.trigger },
    at: input.now,
  });
  return ok(run.id);
}

/** يبدأ دورة، أو `editorial.run.busy` إن كانت أخرى جارية الآن. */
export async function startGenerationRun(
  db: Db,
  input: RunStart,
): Promise<Result<string, DomainError>> {
  try {
    return await inTransaction(db, (tx) => startInTx(tx, input));
  } catch (error) {
    if (isUniqueViolation(error, "content_generation_runs_one_running")) {
      return err(new DomainError("conflict", BUSY));
    }
    throw error;
  }
}

export interface RunProgress {
  readonly costCents: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly stageLog: readonly StageLogEntry[];
}

function logJson(log: readonly StageLogEntry[]): Prisma.InputJsonArray {
  return log.map((entry) => ({ ...entry }));
}

/** مجاميع الدورة حتى الآن (قيم مطلقة)، بعد كل مرحلة. */
export async function recordGenerationProgress(
  db: Db,
  runId: string,
  progress: RunProgress,
): Promise<void> {
  await db.contentGenerationRun.update({
    where: { id: runId },
    data: {
      costCents: progress.costCents,
      inputTokens: progress.inputTokens,
      outputTokens: progress.outputTokens,
      stageLog: logJson(progress.stageLog),
    },
  });
}

/** أسباب لا تُحسب على الموضوع: ليست عيبًا فيه. */
const NOT_TOPIC_FAULT: ReadonlySet<GenerationFailure> = new Set([
  "budget_exhausted",
  "stale",
  "model_error",
]);

async function settleTopic(tx: Tx, topicId: string, reason: GenerationFailure, now: Date) {
  if (NOT_TOPIC_FAULT.has(reason)) {
    return;
  }
  const topic = await tx.contentTopic.findUniqueOrThrow({ where: { id: topicId } });
  const next =
    reason === "duplicate_topic"
      ? { status: "duplicate", attempts: topic.attempts }
      : topicAfterFailure(topic.attempts);
  await tx.contentTopic.update({
    where: { id: topicId },
    data: { status: next.status, attempts: next.attempts, updatedAt: now },
  });
}

/** نهاية بلا مسودة: `stopped` عند السقف، و`failed` لغيره، ومعها حال الموضوع. */
export async function failGenerationRun(
  db: Db,
  input: {
    readonly runId: string;
    readonly reason: GenerationFailure;
    /** المجاميع النهائية؛ غيابها يبقي ما سُجّل بعد آخر مرحلة (عطل غير متوقع) */
    readonly progress?: RunProgress;
    readonly now: Date;
  },
): Promise<void> {
  const totals =
    input.progress === undefined
      ? {}
      : {
          costCents: input.progress.costCents,
          inputTokens: input.progress.inputTokens,
          outputTokens: input.progress.outputTokens,
          stageLog: logJson(input.progress.stageLog),
        };
  await inTransaction(db, async (tx) => {
    const run = await tx.contentGenerationRun.update({
      where: { id: input.runId },
      data: {
        status: input.reason === "budget_exhausted" ? "stopped" : "failed",
        failureReason: input.reason,
        finishedAt: input.now,
        ...totals,
      },
    });
    if (run.topicId !== null) {
      await settleTopic(tx, run.topicId, input.reason, input.now);
    }
    return ok(null);
  });
}

/** دورات منذ لحظة (للوتيرة): البداية والحالة فقط. */
export async function generationRunsSince(
  db: Db,
  clubId: string,
  since: Date,
): Promise<{ readonly startedAt: Date; readonly status: string }[]> {
  return db.contentGenerationRun.findMany({
    where: { clubId, startedAt: { gte: since } },
    select: { startedAt: true, status: true },
  });
}

/** هل في النادي دورة جارية الآن (بدأت بعد حدّ الموت)؟ */
export async function generationRunning(
  db: Db,
  clubId: string,
  staleBefore: Date,
): Promise<boolean> {
  const count = await db.contentGenerationRun.count({
    where: { clubId, status: "running", startedAt: { gte: staleBefore } },
  });
  return count > 0;
}
