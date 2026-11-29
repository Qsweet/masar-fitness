/**
 * حفظ مسودة خط التوليد (القرارات 130 و133 و134): مقال بمصدر `pipeline` بانتظار المراجعة، ونسخته الأولى
 * بلا منشئ بشري وبإفصاح المساعدة الآلية، ومراجعها مفحوصة آليًا **وغير محققة بشريًا** (البوابة تطلب
 * الإنسان)، والدورة ناجحة مربوطة بالمقال، والموضوع «كُتب». معاملة واحدة: كلها أو لا شيء.
 */
import { DomainError, err, ok, type BlogTopic, type Result } from "@masar/domain";
import type { Db } from "../client";
import { isUniqueViolation } from "../commerce/sql-errors";
import { inTransaction, type Tx } from "../commerce/transaction";
import { writeBlogAudit } from "./audit";
import type { RunProgress } from "./runs";
import { insertVersion, type VersionContent } from "./version-insert";

export interface GeneratedDraft {
  readonly clubId: string;
  readonly runId: string;
  readonly topicId: string;
  readonly slug: string;
  readonly topic: BlogTopic;
  readonly content: VersionContent;
  readonly progress: RunProgress;
  readonly now: Date;
}

async function saveInTx(tx: Tx, input: GeneratedDraft): Promise<string> {
  const article = await tx.blogArticle.create({
    data: {
      clubId: input.clubId,
      slug: input.slug,
      topic: input.topic,
      status: "in_review",
      origin: "pipeline",
      createdAt: input.now,
      updatedAt: input.now,
    },
    select: { id: true },
  });
  const versionId = await insertVersion(tx, {
    clubId: input.clubId,
    articleId: article.id,
    seq: 1,
    content: input.content,
    meta: { topic: input.topic, authorId: null },
    origin: "pipeline",
    aiAssisted: true,
    createdBy: null,
    createdAt: input.now,
    previous: [],
  });
  await tx.blogArticle.update({ where: { id: article.id }, data: { currentVersionId: versionId } });
  await tx.contentGenerationRun.update({
    where: { id: input.runId },
    data: {
      status: "succeeded",
      articleId: article.id,
      finishedAt: input.now,
      costCents: input.progress.costCents,
      inputTokens: input.progress.inputTokens,
      outputTokens: input.progress.outputTokens,
      stageLog: input.progress.stageLog.map((entry) => ({ ...entry })),
    },
  });
  await tx.contentTopic.update({
    where: { id: input.topicId },
    data: { status: "drafted", articleId: article.id, updatedAt: input.now },
  });
  await writeBlogAudit(tx, {
    clubId: input.clubId,
    entityType: "blog_article",
    entityId: article.id,
    action: "generation_draft_created",
    toState: "in_review",
    actor: "system",
    data: { topic: input.topic, references: input.content.references.length, run: input.runId },
    at: input.now,
  });
  return article.id;
}

export async function saveGeneratedDraft(
  db: Db,
  input: GeneratedDraft,
): Promise<Result<string, DomainError>> {
  try {
    return await inTransaction(db, async (tx) => ok(await saveInTx(tx, input)));
  } catch (error) {
    if (isUniqueViolation(error, "blog_articles_club_id_slug_key")) {
      return err(new DomainError("conflict", "blog.slug_taken", { field: "slug" }));
    }
    throw error;
  }
}

/** معرّفات مقالات النادي وعناوينها (من نسخة العمل): ليتجنب المخطِّط التكرار ويختار معرّفًا جديدًا. */
export async function articleIndex(
  db: Db,
  clubId: string,
): Promise<{ readonly slug: string; readonly doc: unknown; readonly status: string }[]> {
  const rows = await db.blogArticle.findMany({
    where: { clubId },
    select: { slug: true, status: true, current: { select: { doc: true } } },
  });
  return rows.map((row) => ({ slug: row.slug, status: row.status, doc: row.current?.doc ?? null }));
}
