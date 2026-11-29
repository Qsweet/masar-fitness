/** قراءات لوحة المدونة (القرار 121): العدّ بالحالة، والقائمة، والمقال بنسخة عمله، والأشخاص. */
import { BLOG_STATUSES, type BlogStatus } from "@masar/domain";
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";
import {
  lockTokenOf,
  PERSON_INCLUDE,
  personRecord,
  REVIEW_INCLUDE,
  reviewRecord,
  topicOf,
  VERSION_INCLUDE,
  versionRecord,
} from "./columns";
import type { AdminArticleRecord, PersonRecord, ReviewRecord } from "./types";

export type BlogStatusCounts = Readonly<Record<BlogStatus, number>>;

export async function blogStatusCounts(db: Db, clubId: string): Promise<BlogStatusCounts> {
  const groups = await db.blogArticle.groupBy({
    by: ["status"],
    where: { clubId },
    _count: { _all: true },
  });
  const counts = Object.fromEntries(BLOG_STATUSES.map((status) => [status, 0]));
  for (const group of groups) {
    counts[group.status] = group._count._all;
  }
  return counts as BlogStatusCounts;
}

export interface AdminArticleRow {
  readonly id: string;
  readonly slug: string;
  readonly topic: AdminArticleRecord["topic"];
  readonly status: BlogStatus;
  readonly origin: string;
  /** هل للمقال نسخة ظاهرة في الموقع الآن؟ */
  readonly live: boolean;
  readonly doc: unknown;
  readonly versionSeq: number;
  readonly updatedAt: Date;
}

const LIST_LIMIT = 200;

/** مقالات النادي (بحالة واحدة أو كلها) الأحدث تعديلًا أولًا. */
export async function listAdminArticles(
  db: Db,
  clubId: string,
  status: BlogStatus | null,
): Promise<AdminArticleRow[]> {
  const rows = await db.blogArticle.findMany({
    where: { clubId, ...(status === null ? {} : { status }) },
    include: { current: { select: { doc: true, seq: true } } },
    orderBy: { updatedAt: "desc" },
    take: LIST_LIMIT,
  });
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    topic: topicOf(row.topic),
    status: row.status,
    origin: row.origin,
    live: row.publishedVersionId !== null && row.status !== "archived",
    doc: row.current?.doc ?? null,
    versionSeq: row.current?.seq ?? 0,
    updatedAt: row.updatedAt,
  }));
}

export async function latestReview(db: Db | Tx, articleId: string): Promise<ReviewRecord | null> {
  const row = await db.articleReview.findFirst({
    where: { articleId },
    include: REVIEW_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return row === null ? null : reviewRecord(row);
}

/** المقال بنسخة عمله ومراجعها وآخر مراجعة، من نادي الموظف وحده. */
export async function findAdminArticle(
  db: Db | Tx,
  clubId: string,
  id: string,
): Promise<AdminArticleRecord | null> {
  const row = await db.blogArticle.findFirst({
    where: { id, clubId },
    include: { current: { include: VERSION_INCLUDE } },
  });
  if (row?.current === null || row === null) {
    return null;
  }
  return {
    id: row.id,
    slug: row.slug,
    // الموضوع والمؤلف كما في نسخة العمل (القرار 127)
    topic: topicOf(row.current.topic),
    status: row.status,
    origin: row.origin,
    authorId: row.current.authorId,
    publishedVersionId: row.publishedVersionId,
    firstPublishedAt: row.firstPublishedAt,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
    lockToken: lockTokenOf(row.updatedAt),
    current: versionRecord(row.current),
    latestReview: await latestReview(db, row.id),
  };
}

export async function listArticleReviews(db: Db, articleId: string): Promise<ReviewRecord[]> {
  const rows = await db.articleReview.findMany({
    where: { articleId },
    include: REVIEW_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(reviewRecord);
}

/** مقالات النادي بمعرّفاتها فقط: للتحقق من الروابط الداخلية عند النشر. */
export async function listArticleSlugs(db: Db, clubId: string): Promise<string[]> {
  const rows = await db.blogArticle.findMany({ where: { clubId }, select: { slug: true } });
  return rows.map((row) => row.slug);
}

export async function listPeople(db: Db, clubId: string): Promise<PersonRecord[]> {
  const rows = await db.person.findMany({
    where: { clubId },
    include: PERSON_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  return rows.map(personRecord);
}

export async function findPerson(db: Db, clubId: string, id: string): Promise<PersonRecord | null> {
  const row = await db.person.findFirst({ where: { id, clubId }, include: PERSON_INCLUDE });
  return row === null ? null : personRecord(row);
}

/** الشخص المراجع المربوط بحساب الموظف هذا، أو null: من يوقّع المراجعة باسمه. */
export async function reviewerOfStaff(
  db: Db | Tx,
  clubId: string,
  staffUserId: string,
): Promise<PersonRecord | null> {
  const row = await db.person.findFirst({
    where: { clubId, staffUserId },
    include: PERSON_INCLUDE,
  });
  return row === null ? null : personRecord(row);
}
