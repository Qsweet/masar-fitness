/**
 * استيراد المقالات القديمة (القرار 124) وحزمة الإطلاق (القرار 150): مرة واحدة لكل مقال. ما وُجد بمعرّفه
 * في النادي لا يُمس أبدًا (حتى لو عُدّل أو أُرشف)، فالتشغيل الثاني لا يغيّر شيئًا. النسخة الأولى بتاريخ
 * المسودة الأصلي بمنطقة النادي، فيبقى «آخر تحديث» كما كان. الفاعل `system`: لا موظف استورده.
 */
import { parseZonedDateTime } from "@masar/domain";
import type { Db } from "../client";
import { ensureTransaction, type Tx } from "../commerce/transaction";
import { writeBlogAudit } from "./audit";
import type { ImportArticle } from "./article-payload";
import { launchArticles } from "./launch";
import { legacyArticles } from "./legacy";
import { insertVersion } from "./version-insert";

export interface ImportOutcome {
  readonly created: readonly string[];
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
    content: {
      doc: item.doc,
      locales: localesOf(item),
      coverAssetId: null,
      mediaIds: [],
      references: item.references,
    },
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

/** يستورد ما ليس في النادي من الحمولة، تحت قفل استشاري فلا يتسابق إقلاعان. */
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
      select: { slug: true },
    });
    const present = new Set(existing.map((row) => row.slug));
    const created: string[] = [];
    for (const item of items.filter((candidate) => !present.has(candidate.slug))) {
      await importOne(tx, clubId, club.timezone, item);
      created.push(item.slug);
    }
    return { created, skipped: [...present] };
  });
}
