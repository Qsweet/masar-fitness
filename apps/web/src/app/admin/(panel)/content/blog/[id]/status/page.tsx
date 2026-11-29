import type { Metadata } from "next";
import { ArticleHeader } from "@/components/admin/blog/article-header";
import { PublishBlockers, StatusActions } from "@/components/admin/blog/status-panel";
import { SettingsStack } from "@/components/admin/ui/section";
import { getAdminDictionary } from "@/i18n/admin";
import { requireArticle } from "@/server/admin/blog/article-view";
import { publishCheck } from "@/server/admin/blog/publish-check";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.nav.status };
}

/** حالة المقال وما يمنع نشره الآن، والأفعال المتاحة لمن يملكها (القرار 122). */
export default async function BlogStatusPage(props: PageProps<"/admin/content/blog/[id]/status">) {
  const { staff } = await requireStaff("blog.read");
  const { id } = await props.params;
  const query = await props.searchParams;
  const article = await requireArticle(staff.clubId, id);
  const dictionary = getAdminDictionary();
  const check = await publishCheck(staff.clubId, article.record);
  return (
    <>
      <ArticleHeader
        record={article.record}
        title={article.title}
        tab="status"
        lead={dictionary.blog.status.lead}
        done={query.done}
        dictionary={dictionary}
      />
      <SettingsStack>
        <PublishBlockers check={check} dictionary={dictionary} />
        <StatusActions record={article.record} role={staff.role} dictionary={dictionary} />
      </SettingsStack>
    </>
  );
}
