import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { ArticleHeader } from "@/components/admin/blog/article-header";
import { BlogEditorForm } from "@/components/admin/blog/editor-form";
import { Alert, Tabs } from "@/components/admin/ui/kit";
import { blogArticlePath } from "@/config/admin-blog";
import { DESCRIPTION_MAX, META_TITLE_MAX, TITLE_MAX } from "@/content/blog/schema";
import { getAdminDictionary } from "@/i18n/admin";
import { saveBlogArticleAction } from "@/server/admin/actions/blog";
import { authorOptions, pageLocale, requireArticle } from "@/server/admin/blog/article-view";
import { editorValues } from "@/server/admin/blog/editor-form";
import { requireStaff } from "@/server/admin/guard";
import { assetOptions } from "@/server/admin/slider/slider-view";

/** عنوان ثابت: لا يُقرأ معرّف من الرابط قبل الحارس؛ عنوان المقال في رأس الصفحة. */
export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.nav.editor };
}

const LIMITS = { title: TITLE_MAX, metaTitle: META_TITLE_MAX, description: DESCRIPTION_MAX };

/** محرر المقال بلغة (‎?lang=en‎): كل حفظ نسخة جديدة (القرار 121). القراءة لمن يملك `blog.read`. */
export default async function BlogArticlePage(props: PageProps<"/admin/content/blog/[id]">) {
  const { staff } = await requireStaff("blog.read");
  const { id } = await props.params;
  const query = await props.searchParams;
  const article = await requireArticle(staff.clubId, id);
  const dictionary = getAdminDictionary();
  const text = dictionary.blog;
  const locale = pageLocale(query.lang);
  const [authors, assets] = await Promise.all([
    authorOptions(staff.clubId),
    assetOptions(staff.clubId),
  ]);
  const { record, doc } = article;
  const canEdit =
    hasPermission(staff.role, "blog.write") && record.status !== "archived" && doc !== null;
  const tabs = (["ar", "en"] as const).map((code) => ({
    id: code,
    label: dictionary.content.locales[code],
    href: blogArticlePath(record.id, code),
    count: doc?.translations[code] === undefined ? text.editor.missingLocale : undefined,
  }));
  return (
    <>
      <ArticleHeader
        record={record}
        title={article.title}
        tab="editor"
        lead={text.editor.lead}
        done={query.done}
        dictionary={dictionary}
      />
      <Tabs label={text.editor.localesLabel} current={locale} tabs={tabs} />
      {doc === null ? (
        <Alert tone="danger">{dictionary.errors["blog.editor.block_invalid"]}</Alert>
      ) : null}
      <BlogEditorForm
        key={`${record.lockToken}-${locale}`}
        action={saveBlogArticleAction}
        values={editorValues({
          id: record.id,
          lockToken: record.lockToken,
          topic: record.topic,
          authorId: record.authorId,
          doc: doc ?? { translations: {} },
          locale,
        })}
        locale={locale}
        limits={LIMITS}
        authors={authors}
        assets={assets}
        canEdit={canEdit}
        dictionary={dictionary}
      />
    </>
  );
}
