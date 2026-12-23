import type { PublicArticleRecord } from "@masar/db";
import { launchArticles, legacyArticles, type ImportArticle } from "@masar/db/blog-import";
import { articleFromRecord } from "@/content/blog/from-record";
import type { Article } from "@/content/blog/types";
import { LOCALES } from "@/i18n/locales";

/**
 * المقالات المنقولة إلى القاعدة (القرار 124) وحزمة الإطلاق (القرار 150) كما يرسمها الموقع: الحمولة نفسها التي يستوردها
 * الإقلاع، بالتحويل نفسه الذي يقرأ به الموقع القاعدة. للاختبارات: الشكل والبوابة والتدقيق والإسناد.
 */
const TIME_ZONE = "Asia/Riyadh";

function record(item: ImportArticle, index: number): PublicArticleRecord {
  return {
    id: `import-${String(index)}`,
    slug: item.slug,
    topic: item.topic,
    status: "draft",
    firstPublishedAt: null,
    showsPublished: false,
    version: {
      id: `version-${String(index)}`,
      seq: 1,
      doc: item.doc,
      digest: "",
      coverAssetId: null,
      locales: LOCALES.filter((locale) => item.doc.translations[locale] !== undefined),
      origin: "import",
      createdBy: null,
      createdAt: new Date(`${item.updatedOn}T00:00:00+03:00`),
      topic: item.topic,
      authorId: null,
      author: null,
      references: item.references.map((reference, position) => ({
        ...reference,
        id: `${item.slug}-${String(position)}`,
        position: position + 1,
        verifiedAt: null,
        verifiedBy: null,
      })),
      media: [],
    },
    review: null,
    author: null,
  };
}

function asArticles(items: readonly ImportArticle[]): Article[] {
  return items.map((item, index) => {
    const article = articleFromRecord(record(item, index), TIME_ZONE);
    if (article === null) {
      throw new Error(`${item.slug}: نص النسخة لا يطابق المخطط`);
    }
    return article;
  });
}

export function legacyAsArticles(): Article[] {
  return asArticles(legacyArticles());
}

/** حزمة الإطلاق بترتيب نشرها. */
export function launchAsArticles(): Article[] {
  return asArticles(launchArticles());
}
