import type { Metadata } from "next";
import { ArticleHeader } from "@/components/admin/blog/article-header";
import { ArticlePreview } from "@/components/admin/blog/article-preview";
import { Alert, Tabs } from "@/components/admin/ui/kit";
import { blogPreviewPath } from "@/config/admin-blog";
import { getAdminDictionary } from "@/i18n/admin";
import { pageLocale, previewArticle, requireArticle } from "@/server/admin/blog/article-view";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.nav.preview };
}

/** نسخة العمل كما سيرسمها الموقع، بلغة (‎?lang=en‎)، بالمكوّنات العامة نفسها (القرار 121). */
export default async function BlogPreviewPage(
  props: PageProps<"/admin/content/blog/[id]/preview">,
) {
  const { staff } = await requireStaff("blog.read");
  const { id } = await props.params;
  const query = await props.searchParams;
  const article = await requireArticle(staff.clubId, id);
  const dictionary = getAdminDictionary();
  const locale = pageLocale(query.lang);
  const preview = await previewArticle(staff.clubId, article.record);
  const tabs = (["ar", "en"] as const).map((code) => ({
    id: code,
    label: dictionary.content.locales[code],
    href: `${blogPreviewPath(id)}?lang=${code}`,
  }));
  return (
    <>
      <ArticleHeader
        record={article.record}
        title={article.title}
        tab="preview"
        lead={dictionary.blog.preview.lead}
        done={query.done}
        dictionary={dictionary}
      />
      <Tabs label={dictionary.blog.editor.localesLabel} current={locale} tabs={tabs} />
      {preview === null ? (
        <Alert tone="danger">{dictionary.errors["blog.editor.block_invalid"]}</Alert>
      ) : (
        <ArticlePreview article={preview} locale={locale} admin={dictionary} />
      )}
    </>
  );
}
