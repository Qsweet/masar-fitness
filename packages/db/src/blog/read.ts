/**
 * قراءات الموقع العام للمدونة (القرار 121). «المنشور»: النسخة الظاهرة لكل مقال غير مؤرشف. «الظاهر» على
 * المعاينة: نسخة العمل لكل مقال غير مؤرشف. الأشخاص للعامة نشطون موافقون فقط.
 */
import { isPublicPerson } from "@masar/domain";
import type { Db } from "../client";
import type { Prisma } from "../generated/prisma/client";
import {
  PERSON_INCLUDE,
  personRecord,
  REVIEW_INCLUDE,
  reviewRecord,
  VERSION_INCLUDE,
  versionRecord,
} from "./columns";
import type { PersonRecord, PublicArticleRecord, ReviewRecord } from "./types";

export type BlogScope = "published" | "visible";

const ARTICLE_INCLUDE = {
  current: { include: VERSION_INCLUDE },
  published: { include: VERSION_INCLUDE },
} as const satisfies Prisma.BlogArticleInclude;

type ArticleRow = Prisma.BlogArticleGetPayload<{ include: typeof ARTICLE_INCLUDE }>;

function scopeWhere(clubId: string, scope: BlogScope): Prisma.BlogArticleWhereInput {
  return {
    clubId,
    status: { not: "archived" },
    ...(scope === "published"
      ? { publishedVersionId: { not: null } }
      : { currentVersionId: { not: null } }),
  };
}

/** موافقة المراجع الأخيرة على كل نسخة منشورة. */
async function approvals(
  db: Db,
  versionIds: readonly string[],
): Promise<Map<string, ReviewRecord>> {
  if (versionIds.length === 0) {
    return new Map();
  }
  const rows = await db.articleReview.findMany({
    where: { versionId: { in: [...versionIds] }, decision: "approved" },
    include: REVIEW_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  const latest = new Map<string, ReviewRecord>();
  for (const row of rows) {
    if (!latest.has(row.versionId)) {
      latest.set(row.versionId, reviewRecord(row));
    }
  }
  return latest;
}

function shownVersion(row: ArticleRow, scope: BlogScope) {
  return scope === "published" ? row.published : row.current;
}

function toPublic(
  row: ArticleRow,
  scope: BlogScope,
  reviews: Map<string, ReviewRecord>,
): PublicArticleRecord[] {
  const version = shownVersion(row, scope);
  if (version === null) {
    return [];
  }
  const showsPublished = version.id === row.publishedVersionId;
  const record = versionRecord(version);
  // الموضوع والمؤلف من النسخة المعروضة نفسها: تغييرهما نسخة جديدة تُراجَع (القرار 127)
  const { author } = record;
  return [
    {
      id: row.id,
      slug: row.slug,
      topic: record.topic,
      status: row.status,
      firstPublishedAt: row.firstPublishedAt,
      showsPublished,
      version: record,
      review: showsPublished ? (reviews.get(version.id) ?? null) : null,
      author: author !== null && isPublicPerson(author) ? author : null,
    },
  ];
}

/** مقالات النادي في النطاق المطلوب، بنسخها المعروضة ومراجعاتها. */
export async function listPublicArticles(
  db: Db,
  clubId: string,
  scope: BlogScope,
): Promise<PublicArticleRecord[]> {
  const rows = await db.blogArticle.findMany({
    where: scopeWhere(clubId, scope),
    include: ARTICLE_INCLUDE,
    orderBy: { slug: "asc" },
  });
  const published = rows.flatMap((row) =>
    row.publishedVersionId === null ? [] : [row.publishedVersionId],
  );
  const reviews = await approvals(db, published);
  return rows.flatMap((row) => toPublic(row, scope, reviews));
}

/** لغات المقالات في النطاق: قراءة خفيفة لرابط المدونة في الترويسة ورابط الخلاصة. */
export async function listBlogLocales(db: Db, clubId: string, scope: BlogScope): Promise<string[]> {
  const rows = await db.blogArticle.findMany({
    where: scopeWhere(clubId, scope),
    select: {
      current: { select: { locales: true } },
      published: { select: { locales: true } },
    },
  });
  const locales = rows.flatMap(
    (row) => (scope === "published" ? row.published : row.current)?.locales ?? [],
  );
  return [...new Set(locales)].sort();
}

/** شخص للصفحة العامة بمعرّف رابطه: نشطًا موافقًا فقط، وإلا null. */
export async function findPublicPerson(
  db: Db,
  clubId: string,
  slug: string,
): Promise<PersonRecord | null> {
  const row = await db.person.findUnique({
    where: { clubId_slug: { clubId, slug } },
    include: PERSON_INCLUDE,
  });
  return row !== null && isPublicPerson(row) ? personRecord(row) : null;
}

/** كل الأشخاص الظاهرين للعامة (خريطة الموقع). */
export async function listPublicPeople(db: Db, clubId: string): Promise<PersonRecord[]> {
  const rows = await db.person.findMany({
    where: { clubId, active: true, consent: true },
    include: PERSON_INCLUDE,
    orderBy: { slug: "asc" },
  });
  return rows.map(personRecord);
}

/**
 * هل الصورة لمقال أو شخص ظاهر للعامة؟ صورة في النسخة المنشورة لمقال غير مؤرشف، أو صورة شخص نشط موافق.
 * على المعاينة (`scope = visible`) ونسخ العمل أيضًا، كما تظهر مسوداتها فيها.
 */
export async function isBlogImage(
  db: Db,
  clubId: string,
  hash: string,
  scope: BlogScope,
): Promise<boolean> {
  const drafts = scope === "visible";
  const rows = await db.$queryRaw<{ found: number }[]>`
    SELECT 1 AS found FROM media_assets ma
    WHERE ma.club_id = ${clubId}::uuid AND ma.sha256 = ${hash} AND (
      EXISTS (SELECT 1 FROM blog_version_media bvm
        JOIN blog_articles a ON a.published_version_id = bvm.version_id
          OR (${drafts} AND a.current_version_id = bvm.version_id)
        WHERE bvm.asset_id = ma.id AND a.status <> 'archived')
      OR EXISTS (SELECT 1 FROM people p
        WHERE p.photo_asset_id = ma.id AND p.active AND p.consent))
    LIMIT 1`;
  return rows.length > 0;
}

/**
 * مقالات منشورة وافق عليها هذا الشخص آخرَ مرة: تختفي من الموقع إن لم يعد مراجعًا صالحًا، فيُشعَر IndexNow
 * بصفحاتها (القرار 129).
 */
export async function articlesApprovedBy(
  db: Db,
  clubId: string,
  personId: string,
): Promise<{ readonly slug: string; readonly locales: readonly string[] }[]> {
  const rows = await db.blogArticle.findMany({
    where: {
      clubId,
      status: { not: "archived" },
      published: { reviews: { some: { reviewerId: personId, decision: "approved" } } },
    },
    select: { slug: true, published: { select: { locales: true } } },
    orderBy: { slug: "asc" },
  });
  return rows.map((row) => ({ slug: row.slug, locales: row.published?.locales ?? [] }));
}
