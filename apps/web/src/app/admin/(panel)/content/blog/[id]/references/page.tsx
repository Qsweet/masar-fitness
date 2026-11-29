import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { ArticleHeader } from "@/components/admin/blog/article-header";
import { BlogReferencesForm } from "@/components/admin/blog/references-form";
import { getAdminDictionary } from "@/i18n/admin";
import { saveBlogReferencesAction } from "@/server/admin/actions/blog";
import { requireArticle } from "@/server/admin/blog/article-view";
import { referenceValues } from "@/server/admin/blog/references-form";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.nav.references };
}

/** مراجع النسخة الحالية بترتيب الإحالة، وحالة تحقق كلٍّ (القرار 121). */
export default async function BlogReferencesPage(
  props: PageProps<"/admin/content/blog/[id]/references">,
) {
  const { staff } = await requireStaff("blog.read");
  const { id } = await props.params;
  const query = await props.searchParams;
  const article = await requireArticle(staff.clubId, id);
  const dictionary = getAdminDictionary();
  const { record } = article;
  const references = record.current.references;
  const canEdit =
    hasPermission(staff.role, "blog.write") && record.status !== "archived" && article.doc !== null;
  return (
    <>
      <ArticleHeader
        record={record}
        title={article.title}
        tab="references"
        lead={dictionary.blog.references.lead}
        done={query.done}
        dictionary={dictionary}
      />
      <BlogReferencesForm
        key={record.lockToken}
        action={saveBlogReferencesAction}
        values={referenceValues(
          { id: record.id, lockToken: record.lockToken, structure: "" },
          references,
        )}
        verified={references.map((reference) => reference.verifiedAt !== null)}
        canEdit={canEdit}
        dictionary={dictionary}
      />
    </>
  );
}
