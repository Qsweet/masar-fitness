import type { PublicArticleRecord } from "@masar/db";
import { legacyArticles, type LegacyArticle } from "@masar/db/blog-import";
import { articleFromRecord } from "@/content/blog/from-record";
import type { Article } from "@/content/blog/types";

/**
 * المقالات الثلاث المنقولة إلى القاعدة (القرار 124) كما يرسمها الموقع: الحمولة نفسها التي يستوردها
 * الإقلاع، بالتحويل نفسه الذي يقرأ به الموقع القاعدة. للاختبارات: الشكل والبوابة والتدقيق والإسناد.
 */
const TIME_ZONE = "Asia/Riyadh";

function record(item: LegacyArticle, index: number): PublicArticleRecord {
  return {
    id: `legacy-${String(index)}`,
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
      aiAssisted: false,
      locales: ["ar", "en"],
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

export function legacyAsArticles(): Article[] {
  return legacyArticles().map((item, index) => {
    const article = articleFromRecord(record(item, index), TIME_ZONE);
    if (article === null) {
      throw new Error(`${item.slug}: نص النسخة لا يطابق المخطط`);
    }
    return article;
  });
}
