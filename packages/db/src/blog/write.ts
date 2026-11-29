/**
 * إنشاء المقال وحفظ نسخه (القرار 121). كل حفظ يُنشئ نسخة جديدة لا تتغير (أو يُرفض إن لم يتغير شيء)،
 * ويعيد المقال مسودةً: المراجعة لنسخة بعينها. القفل المتفائل برمز `updated_at`. كل كتابة سطر تدقيق.
 */
import { DomainError, err, ok, statusAfterEdit, type BlogTopic, type Result } from "@masar/domain";
import type { Db } from "../client";
import { staffActor } from "../staff/audit";
import { isUniqueViolation } from "../commerce/sql-errors";
import { abort, inTransaction, type Tx } from "../commerce/transaction";
import { nextUpdatedAt } from "../promotions-admin/write-promotion";
import { writeBlogAudit } from "./audit";
import { lockTokenOf, versionRecord, VERSION_INCLUDE } from "./columns";
import { contentDigest, insertVersion, type VersionContent } from "./version-insert";

export interface CreateArticleInput {
  readonly clubId: string;
  readonly staffId: string;
  readonly slug: string;
  readonly topic: BlogTopic;
  readonly authorId: string | null;
  readonly content: VersionContent;
  readonly now: Date;
}

async function assertAuthor(tx: Tx, clubId: string, authorId: string | null): Promise<void> {
  if (authorId === null) {
    return;
  }
  const found = await tx.person.count({ where: { id: authorId, clubId, canAuthor: true } });
  if (found === 0) {
    abort(new DomainError("validation", "blog.author_invalid", { field: "authorId" }));
  }
}

async function createInTx(tx: Tx, input: CreateArticleInput): Promise<string> {
  await assertAuthor(tx, input.clubId, input.authorId);
  const article = await tx.blogArticle.create({
    data: {
      clubId: input.clubId,
      slug: input.slug,
      topic: input.topic,
      status: "draft",
      origin: "manual",
      authorId: input.authorId,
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
    meta: { topic: input.topic, authorId: input.authorId },
    origin: "staff",
    aiAssisted: false,
    createdBy: input.staffId,
    createdAt: input.now,
    previous: [],
  });
  await tx.blogArticle.update({ where: { id: article.id }, data: { currentVersionId: versionId } });
  await writeBlogAudit(tx, {
    clubId: input.clubId,
    entityType: "blog_article",
    entityId: article.id,
    action: "blog_article_created",
    toState: "draft",
    actor: staffActor(input.staffId),
    data: { topic: input.topic, seq: 1 },
    at: input.now,
  });
  return article.id;
}

export async function createBlogArticle(
  db: Db,
  input: CreateArticleInput,
): Promise<Result<string, DomainError>> {
  try {
    return await inTransaction(db, async (tx) => ok(await createInTx(tx, input)));
  } catch (error) {
    if (isUniqueViolation(error, "blog_articles_club_id_slug_key")) {
      return err(new DomainError("conflict", "blog.slug_taken", { field: "slug" }));
    }
    throw error;
  }
}

/** يقفل المقال لنادي الموظف، ويتحقق من رمز القفل. */
export async function lockArticle(tx: Tx, clubId: string, id: string, lockToken: string | null) {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id::text AS id FROM blog_articles
    WHERE id = ${id}::uuid AND club_id = ${clubId}::uuid FOR UPDATE`;
  if (locked.length === 0) {
    abort(new DomainError("not_found", "blog.not_found"));
  }
  const row = await tx.blogArticle.findUniqueOrThrow({
    where: { id },
    include: { current: { include: VERSION_INCLUDE } },
  });
  if (lockToken !== null && lockTokenOf(row.updatedAt) !== lockToken) {
    abort(new DomainError("conflict", "blog.stale_edit"));
  }
  if (row.current === null) {
    abort(new DomainError("invariant", "blog.no_current_version"));
  }
  return { ...row, current: versionRecord(row.current) };
}

export interface SaveVersionInput extends Omit<CreateArticleInput, "slug"> {
  readonly articleId: string;
  readonly lockToken: string;
}

/** ما تغيّر عن النسخة الحالية (للتدقيق). أي تغيير، ولو الموضوع أو المؤلف وحده، نسخة جديدة تُراجَع. */
function changes(row: Awaited<ReturnType<typeof lockArticle>>, input: SaveVersionInput) {
  const meta = { topic: input.topic, authorId: input.authorId };
  if (contentDigest(input.content, meta) === row.current.digest) {
    return [];
  }
  return [
    ...(contentDigest(input.content, row.current) === row.current.digest ? [] : ["content"]),
    ...(row.current.topic === input.topic ? [] : ["topic"]),
    ...(row.current.authorId === input.authorId ? [] : ["author"]),
  ];
}

async function saveInTx(tx: Tx, input: SaveVersionInput) {
  const row = await lockArticle(tx, input.clubId, input.articleId, input.lockToken);
  const status = statusAfterEdit(row.status) ?? abort(new DomainError("conflict", "blog.archived"));
  const changed = changes(row, input);
  if (changed.length === 0) {
    return err(new DomainError("conflict", "blog.no_changes"));
  }
  await assertAuthor(tx, input.clubId, input.authorId);
  const versionId = await insertVersion(tx, {
    clubId: input.clubId,
    articleId: row.id,
    seq: row.current.seq + 1,
    content: input.content,
    meta: { topic: input.topic, authorId: input.authorId },
    origin: "staff",
    aiAssisted: row.current.aiAssisted,
    createdBy: input.staffId,
    createdAt: input.now,
    previous: row.current.references,
  });
  await tx.blogArticle.update({
    where: { id: row.id },
    data: {
      topic: input.topic,
      authorId: input.authorId,
      status,
      currentVersionId: versionId,
      updatedAt: nextUpdatedAt(row.updatedAt, input.now),
    },
  });
  await writeBlogAudit(tx, {
    clubId: input.clubId,
    entityType: "blog_article",
    entityId: row.id,
    action: "blog_version_saved",
    fromState: row.status,
    toState: status,
    actor: staffActor(input.staffId),
    data: { changed: changed.join(","), topic: input.topic },
    at: input.now,
  });
  return ok({ versionId, status });
}

export function saveBlogVersion(db: Db, input: SaveVersionInput) {
  return inTransaction(db, (tx) => saveInTx(tx, input));
}
