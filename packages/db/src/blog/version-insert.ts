/** إدراج نسخة مقال بمراجعها وصورها في معاملة قائمة (القرار 121). يستعملها الإنشاء والحفظ والاستيراد. */
import { DomainError, type BlogTopic } from "@masar/domain";
import { abort, type Tx } from "../commerce/transaction";
import type { Prisma } from "../generated/prisma/client";
import { versionDigest } from "./digest";
import type { ReferenceInput, ReferenceRecord } from "./types";

/** المحتوى المتحقق منه في الموقع (مخطط zod) كما يُحفظ. */
export interface VersionContent {
  readonly doc: Prisma.InputJsonObject;
  readonly locales: readonly ("ar" | "en")[];
  readonly coverAssetId: string | null;
  /** كل صور النسخة (الغلاف وكتل الصور)، من مكتبة النادي */
  readonly mediaIds: readonly string[];
  readonly references: readonly ReferenceInput[];
}

export const BLOG_SCHEMA_VERSION = 1;

/** موضوع النسخة ومؤلفها: جزء من بصمتها، فتغييرهما نسخة جديدة تُراجَع (القرار 127). */
export interface VersionMeta {
  readonly topic: BlogTopic;
  readonly authorId: string | null;
}

function referenceText(reference: ReferenceInput) {
  return {
    url: reference.url,
    title: reference.title,
    publisher: reference.publisher,
    year: reference.year,
    lang: reference.lang,
    accessedOn: reference.accessedOn,
    excerpt: reference.excerpt,
  };
}

export function contentDigest(content: VersionContent, meta: VersionMeta): string {
  return versionDigest({
    doc: content.doc,
    cover: content.coverAssetId,
    // الفحص الآلي حالة لا نص: لا يغيّر البصمة
    references: content.references.map(referenceText),
    topic: meta.topic,
    author: meta.authorId,
  });
}

interface InsertVersion {
  readonly clubId: string;
  readonly articleId: string;
  readonly seq: number;
  readonly content: VersionContent;
  readonly meta: VersionMeta;
  readonly origin: "staff" | "import" | "pipeline";
  /** إفصاح المساعدة الآلية: نسخ الخط دائمًا، والتعديل اليدوي يرثه من سابقته (القرار 134) */
  readonly aiAssisted: boolean;
  readonly createdBy: string | null;
  readonly createdAt: Date;
  /** مراجع النسخة السابقة: ما لم يتغير منها يبقى محققًا */
  readonly previous: readonly ReferenceRecord[];
}

function sameReference(a: ReferenceInput, b: ReferenceInput): boolean {
  return (
    a.url === b.url &&
    a.title === b.title &&
    a.publisher.ar === b.publisher.ar &&
    a.publisher.en === b.publisher.en &&
    a.year === b.year &&
    a.lang === b.lang &&
    a.accessedOn === b.accessedOn &&
    a.excerpt === b.excerpt
  );
}

async function assertClubMedia(tx: Tx, clubId: string, ids: readonly string[]): Promise<void> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) {
    return;
  }
  const found = await tx.mediaAsset.count({ where: { clubId, id: { in: unique } } });
  if (found !== unique.length) {
    abort(new DomainError("validation", "blog.media_not_found"));
  }
}

function referenceRows(input: InsertVersion, versionId: string) {
  return input.content.references.map((reference, index) => {
    const kept = input.previous.find(
      (old) => old.verifiedAt !== null && sameReference(old, reference),
    );
    const checked = input.previous.find(
      (old) => (old.machineCheckedAt ?? null) !== null && sameReference(old, reference),
    );
    return {
      clubId: input.clubId,
      versionId,
      position: index + 1,
      url: reference.url,
      title: reference.title,
      publisherAr: reference.publisher.ar,
      publisherEn: reference.publisher.en,
      year: reference.year,
      lang: reference.lang,
      accessedOn: new Date(`${reference.accessedOn}T00:00:00Z`),
      excerpt: reference.excerpt,
      verifiedAt: kept?.verifiedAt ?? null,
      verifiedBy: kept?.verifiedBy ?? null,
      machineCheckedAt: reference.machineCheckedAt ?? checked?.machineCheckedAt ?? null,
    };
  });
}

/** يُدرج النسخة ويرجع معرّفها. الصور من نادي المقال وحده، وإلا تُرفض المعاملة كلها. */
export async function insertVersion(tx: Tx, input: InsertVersion): Promise<string> {
  const { content } = input;
  await assertClubMedia(tx, input.clubId, [
    ...content.mediaIds,
    ...(content.coverAssetId === null ? [] : [content.coverAssetId]),
  ]);
  const version = await tx.blogArticleVersion.create({
    data: {
      clubId: input.clubId,
      articleId: input.articleId,
      seq: input.seq,
      doc: content.doc,
      schemaVersion: BLOG_SCHEMA_VERSION,
      digest: contentDigest(content, input.meta),
      topic: input.meta.topic,
      authorId: input.meta.authorId,
      locales: [...content.locales],
      coverAssetId: content.coverAssetId,
      origin: input.origin,
      aiAssisted: input.aiAssisted,
      createdBy: input.createdBy,
      createdAt: input.createdAt,
    },
    select: { id: true },
  });
  await tx.blogReference.createMany({ data: referenceRows(input, version.id) });
  const cover = content.coverAssetId === null ? [] : [content.coverAssetId];
  const media = [...new Set([...content.mediaIds, ...cover])];
  if (media.length > 0) {
    await tx.blogVersionMedia.createMany({
      data: media.map((assetId) => ({ versionId: version.id, assetId })),
    });
  }
  return version.id;
}
