import { isBlogTopic, isReviewCheck, isReviewDecision, type BlogTopic } from "@masar/domain";
import { assetOf } from "../content/media";
import type { Prisma } from "../generated/prisma/client";
import type { PersonRecord, ReferenceRecord, ReviewRecord, VersionRecord } from "./types";

/** تحويل صفوف Prisma إلى سجلات المدونة. رمز القفل = لحظة آخر تعديل بالمللي ثانية. */
export function lockTokenOf(updatedAt: Date): string {
  return String(updatedAt.getTime());
}

const ISO_DATE_LENGTH = 10;

export function isoDay(date: Date): string {
  return date.toISOString().slice(0, ISO_DATE_LENGTH);
}

export function topicOf(value: string): BlogTopic {
  if (!isBlogTopic(value)) {
    throw new Error(`blog_articles.topic غير معروف: ${value}`);
  }
  return value;
}

type ReferenceRow = Prisma.BlogReferenceGetPayload<object>;

export function referenceRecord(row: ReferenceRow): ReferenceRecord {
  return {
    id: row.id,
    position: row.position,
    url: row.url,
    title: row.title,
    publisher: { ar: row.publisherAr, en: row.publisherEn },
    year: row.year,
    lang: row.lang,
    accessedOn: isoDay(row.accessedOn),
    excerpt: row.excerpt,
    verifiedAt: row.verifiedAt,
    verifiedBy: row.verifiedBy,
    machineCheckedAt: row.machineCheckedAt,
  };
}

/** الشخص بصورته (إن وُجدت). */
export const PERSON_INCLUDE = { photo: true } as const satisfies Prisma.PersonInclude;

type PersonRow = Prisma.PersonGetPayload<{ include: typeof PERSON_INCLUDE }>;

export function personRecord(row: PersonRow): PersonRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: { ar: row.nameAr, en: row.nameEn },
    role: { ar: row.roleAr, en: row.roleEn },
    credentials: { ar: row.credentialsAr, en: row.credentialsEn },
    bio: { ar: row.bioAr, en: row.bioEn },
    photoAssetId: row.photoAssetId,
    photo: row.photo === null ? null : assetOf(row.photo),
    canAuthor: row.canAuthor,
    canReview: row.canReview,
    active: row.active,
    consent: row.consent,
    consentRecordedAt: row.consentRecordedAt,
    staffUserId: row.staffUserId,
    lockToken: lockTokenOf(row.updatedAt),
  };
}

/** النسخة بمراجعها مرتبةً. */
export const VERSION_INCLUDE = {
  references: { orderBy: { position: "asc" } },
  media: { include: { asset: true } },
  author: { include: PERSON_INCLUDE },
} as const satisfies Prisma.BlogArticleVersionInclude;

type VersionRow = Prisma.BlogArticleVersionGetPayload<{ include: typeof VERSION_INCLUDE }>;

export function versionRecord(row: VersionRow): VersionRecord {
  return {
    id: row.id,
    seq: row.seq,
    doc: row.doc,
    digest: row.digest,
    coverAssetId: row.coverAssetId,
    locales: row.locales,
    origin: row.origin,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    topic: topicOf(row.topic),
    authorId: row.authorId,
    aiAssisted: row.aiAssisted,
    author: row.author === null ? null : personRecord(row.author),
    references: row.references.map(referenceRecord),
    media: row.media.map((item) => assetOf(item.asset)),
  };
}

export const REVIEW_INCLUDE = {
  reviewer: { include: PERSON_INCLUDE },
} as const satisfies Prisma.ArticleReviewInclude;

type ReviewRow = Prisma.ArticleReviewGetPayload<{ include: typeof REVIEW_INCLUDE }>;

export function reviewRecord(row: ReviewRow): ReviewRecord {
  if (!isReviewDecision(row.decision)) {
    throw new Error(`article_reviews.decision غير معروف: ${row.decision}`);
  }
  return {
    id: row.id,
    versionId: row.versionId,
    decision: row.decision,
    checks: row.checks.filter(isReviewCheck),
    notes: row.notes,
    reviewer: personRecord(row.reviewer),
    staffUserId: row.staffUserId,
    createdAt: row.createdAt,
  };
}
