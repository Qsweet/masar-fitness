/**
 * استيراد المقالات القديمة (القرار 124) وحزمة الإطلاق (القرار 150): مرة واحدة لكل مقال. ما وُجد بمعرّفه
 * في النادي لا يُمس أبدًا (حتى لو عُدّل أو أُرشف)، فالتشغيل الثاني لا يغيّر شيئًا. النسخة الأولى بتاريخ
 * المسودة الأصلي بمنطقة النادي، فيبقى «آخر تحديث» كما كان. الفاعل `system`: لا موظف استورده.
 */
import { canPublishUnreviewed, parseZonedDateTime } from "@masar/domain";
import type { Db } from "../client";
import { ensureTransaction, type Tx } from "../commerce/transaction";
import { writeBlogAudit } from "./audit";
import type { ImportArticle } from "./article-payload";
import { latestReview } from "./admin-read";
import { launchArticles } from "./launch";
import { legacyArticles } from "./legacy";
import { contentDigest, insertVersion, type VersionContent } from "./version-insert";
import { nextUpdatedAt } from "../promotions-admin/write-promotion";
import { lockArticle } from "./write";

export interface ImportOutcome {
  readonly created: readonly string[];
  /** مسودات مستوردة لم يمسها أحد، حُدِّثت بنسخة جديدة من الحمولة */
  readonly refreshed: readonly string[];
  readonly skipped: readonly string[];
}

function localesOf(item: ImportArticle): ("ar" | "en")[] {
  return (["ar", "en"] as const).filter((locale) => item.doc.translations[locale] !== undefined);
}

function dayStart(day: string, timeZone: string): Date {
  const start = parseZonedDateTime(`${day}T00:00`, timeZone);
  if (!start.ok) {
    throw start.error;
  }
  return start.value;
}

function contentOf(item: ImportArticle): VersionContent {
  return {
    doc: item.doc,
    locales: localesOf(item),
    coverAssetId: null,
    mediaIds: [],
    references: item.references,
  };
}

/**
 * مسودة مستوردة لم يمسها أحد (لم تُحرَّر ولم تُراجع ولم تُنشر) وتغيّر نصها في الحمولة: نسخة جديدة منها
 * (القرار 152). ما عدا ذلك لا يُمس. النص ذاته لا يكتب شيئًا.
 */
async function refreshOne(tx: Tx, clubId: string, id: string, item: ImportArticle) {
  const row = await lockArticle(tx, clubId, id, null);
  const untouched =
    row.status === "draft" &&
    canPublishUnreviewed({
      status: row.status,
      versionOrigin: row.current.origin,
      firstPublishedAt: row.firstPublishedAt,
      reviewed: (await latestReview(tx, id)) !== null,
    });
  const content = contentOf(item);
  const meta = { topic: item.topic, authorId: null };
  if (!untouched || contentDigest(content, meta) === row.current.digest) {
    return false;
  }
  const now = new Date();
  const seq = row.current.seq + 1;
  const versionId = await insertVersion(tx, {
    clubId,
    articleId: id,
    seq,
    content,
    meta,
    origin: "import",
    createdBy: null,
    createdAt: now,
    previous: row.current.references,
  });
  await tx.blogArticle.update({
    where: { id },
    data: {
      topic: item.topic,
      currentVersionId: versionId,
      updatedAt: nextUpdatedAt(row.updatedAt, now),
    },
  });
  await writeBlogAudit(tx, {
    clubId,
    entityType: "blog_article",
    entityId: id,
    action: "blog_version_saved",
    fromState: row.status,
    toState: row.status,
    actor: "system",
    data: { seq },
    at: now,
  });
  return true;
}

async function importOne(tx: Tx, clubId: string, timeZone: string, item: ImportArticle) {
  const at = dayStart(item.updatedOn, timeZone);
  const article = await tx.blogArticle.create({
    data: {
      clubId,
      slug: item.slug,
      topic: item.topic,
      status: "draft",
      origin: "import",
      createdAt: at,
      updatedAt: at,
    },
    select: { id: true },
  });
  const versionId = await insertVersion(tx, {
    clubId,
    articleId: article.id,
    seq: 1,
    content: contentOf(item),
    meta: { topic: item.topic, authorId: null },
    origin: "import",
    createdBy: null,
    createdAt: at,
    previous: [],
  });
  await tx.blogArticle.update({ where: { id: article.id }, data: { currentVersionId: versionId } });
  await writeBlogAudit(tx, {
    clubId,
    entityType: "blog_article",
    entityId: article.id,
    action: "blog_article_imported",
    toState: "draft",
    actor: "system",
    data: { topic: item.topic, references: item.references.length },
    at,
  });
}

/** كل ما يستورده الإقلاع: القديمة ثم حزمة الإطلاق بترتيب نشرها. */
export function importableArticles(): readonly ImportArticle[] {
  return [...legacyArticles(), ...launchArticles()];
}

/** يستورد ما ليس في النادي من الحمولة ويحدّث مسوداته التي لم تُمس، تحت قفل استشاري فلا يتسابق إقلاعان. */
export function importArticles(
  db: Db,
  clubId: string,
  items: readonly ImportArticle[] = importableArticles(),
): Promise<ImportOutcome> {
  return ensureTransaction(db, async (tx) => {
    const key = `blog-import:${clubId}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}::text, 0))::text AS locked`;
    const club = await tx.club.findUniqueOrThrow({ where: { id: clubId } });
    const existing = await tx.blogArticle.findMany({
      where: { clubId, slug: { in: items.map((item) => item.slug) } },
      select: { id: true, slug: true },
    });
    const present = new Map(existing.map((row) => [row.slug, row.id]));
    const created: string[] = [];
    for (const item of items.filter((candidate) => !present.has(candidate.slug))) {
      await importOne(tx, clubId, club.timezone, item);
      created.push(item.slug);
    }
    const refreshed: string[] = [];
    for (const item of items) {
      const id = present.get(item.slug);
      if (id !== undefined && (await refreshOne(tx, clubId, id, item))) {
        refreshed.push(item.slug);
      }
    }
    const skipped = [...present.keys()].filter((slug) => !refreshed.includes(slug));
    return { created, refreshed, skipped };
  });
}
