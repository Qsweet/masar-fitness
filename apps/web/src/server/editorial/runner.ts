import "server-only";
import {
  articleIndex,
  failGenerationRun,
  findClubSummary,
  generationRunsSince,
  generationSpendSince,
  loadGenerationSettings,
  nextQueuedTopic,
  recordGenerationProgress,
  saveGeneratedDraft,
  startGenerationRun,
  taggedMedia,
  type Db,
  type TopicRecord,
} from "@masar/db";
import {
  clubMonthStart,
  err,
  formatZonedDateTime,
  generationDue,
  ok,
  type GenerationFailure,
  type Result,
} from "@masar/domain";
import { FALLBACK_TIMEZONE } from "@/config/admin";
import { RUN_STALE_AFTER_MS } from "@/config/editorial";
import { articlePath, STATIC_PATHS } from "@/config/routes";
import { getAdminDictionary } from "@/i18n/admin";
import { docOf, publishedArticlesOf, titleOf } from "../admin/blog/article-view";
import { docLocales, docMediaIds } from "../admin/blog/editor-form";
import type { EditorialEngine } from "./setup";
import { runPipeline, type GeneratedArticle, type PipelineOutcome } from "./pipeline";

/**
 * تشغيل دورة على نادٍ (القرارات 130 و136): المؤقت يحترم الوتيرة، و«شغّل الآن» يتجاوزها؛ كلاهما يحترم
 * المفتاح والسقف ودورة واحدة. البدء متزامن (للرد على الزر)، والتنفيذ بعده.
 */
export type RunRefusal = "disabled" | "cap_reached" | "not_due" | "no_topic" | "busy";

export interface RunRequest {
  readonly clubId: string;
  readonly trigger: "timer" | "manual";
  readonly requestedBy: string | null;
  readonly now: Date;
}

export interface StartedRun {
  readonly runId: string;
  readonly clubId: string;
  readonly topic: TopicRecord;
  readonly budgetCents: number;
  readonly includeEnglish: boolean;
  readonly timeZone: string;
  readonly now: Date;
}

const DATE_LENGTH = 10;
const CADENCE_WINDOW_MS = 8 * 24 * 60 * 60 * 1000;

async function readiness(db: Db, request: RunRequest) {
  const timeZone = (await findClubSummary(db, request.clubId))?.timezone ?? FALLBACK_TIMEZONE;
  const [settings, spent, runs] = await Promise.all([
    loadGenerationSettings(db, request.clubId),
    generationSpendSince(db, request.clubId, clubMonthStart(request.now, timeZone)),
    generationRunsSince(db, request.clubId, new Date(request.now.getTime() - CADENCE_WINDOW_MS)),
  ]);
  const due = generationDue({ cadence: settings.weeklyCadence, now: request.now, timeZone, runs });
  return { timeZone, settings, budgetCents: settings.monthlyCapCents - spent, due };
}

export async function startEditorialRun(
  db: Db,
  engine: EditorialEngine | null,
  request: RunRequest,
): Promise<Result<StartedRun, RunRefusal>> {
  if (engine === null) {
    return err("disabled");
  }
  const state = await readiness(db, request);
  if (state.budgetCents <= 0) {
    return err("cap_reached");
  }
  if (request.trigger === "timer" && !state.due) {
    return err("not_due");
  }
  const topic = await nextQueuedTopic(db, request.clubId);
  if (topic === null) {
    return err("no_topic");
  }
  const started = await startGenerationRun(db, {
    ...request,
    topicId: topic.id,
    staleBefore: new Date(request.now.getTime() - RUN_STALE_AFTER_MS),
  });
  if (!started.ok) {
    return err("busy");
  }
  const { timeZone, settings, budgetCents } = state;
  return ok({ runId: started.value, clubId: request.clubId, topic, budgetCents, timeZone, now: request.now, includeEnglish: settings.includeEnglish });
}

async function pipelineInputs(db: Db, run: StartedRun) {
  const [index, published, media] = await Promise.all([
    articleIndex(db, run.clubId),
    publishedArticlesOf(run.clubId),
    taggedMedia(db, run.clubId),
  ]);
  const existing = index.map((row) => ({ slug: row.slug, title: titleOf(docOf(row.doc)) }));
  const links = [
    ...STATIC_PATHS.map((path) => ({ path, title: path })),
    ...published.map((article) => ({
      path: articlePath(article.slug),
      title: article.translations.ar?.title ?? article.slug,
    })),
  ];
  return { existing, published, links, media };
}

async function save(db: Db, run: StartedRun, article: GeneratedArticle, outcome: PipelineOutcome) {
  const saved = await saveGeneratedDraft(db, {
    clubId: run.clubId,
    runId: run.runId,
    topicId: run.topic.id,
    slug: article.slug,
    topic: run.topic.blogTopic,
    content: {
      doc: article.doc,
      locales: docLocales(article.doc),
      coverAssetId: article.coverAssetId,
      mediaIds: docMediaIds(article.doc),
      references: article.references,
    },
    progress: outcome.ledger,
    now: new Date(),
  });
  if (!saved.ok) {
    await failGenerationRun(db, { runId: run.runId, reason: "gate_failed", progress: outcome.ledger, now: new Date() });
  }
  return saved.ok ? saved.value : null;
}

export interface RunFinish {
  readonly runId: string;
  readonly outcome: "succeeded" | GenerationFailure;
  readonly articleId: string | null;
  readonly costCents: number;
}

/** ينفذ الدورة ويحفظ نتيجتها. عطل غير متوقع يغلقها `model_error` ثم يُرمى للسجل. */
export async function executeEditorialRun(
  db: Db,
  engine: EditorialEngine,
  run: StartedRun,
): Promise<RunFinish> {
  try {
    const outcome = await runPipeline({
      client: engine.client,
      fetcher: engine.fetcher,
      topic: run.topic,
      ...(await pipelineInputs(db, run)),
      includeEnglish: run.includeEnglish,
      budgetCents: run.budgetCents,
      consultNote: getAdminDictionary().blog.generation.consultNote,
      now: run.now,
      today: formatZonedDateTime(run.now, run.timeZone).slice(0, DATE_LENGTH),
      onProgress: (snapshot) => recordGenerationProgress(db, run.runId, snapshot),
    });
    if (!outcome.ok) {
      await failGenerationRun(db, { runId: run.runId, reason: outcome.reason, progress: outcome.ledger, now: new Date() });
      return { runId: run.runId, outcome: outcome.reason, articleId: null, costCents: outcome.ledger.costCents };
    }
    const articleId = await save(db, run, outcome.article, outcome);
    return { runId: run.runId, outcome: articleId === null ? "gate_failed" : "succeeded", articleId, costCents: outcome.ledger.costCents };
  } catch (error) {
    // التكلفة كما سُجّلت بعد آخر مرحلة: لا تُمحى
    await failGenerationRun(db, { runId: run.runId, reason: "model_error", now: new Date() });
    throw error;
  }
}
