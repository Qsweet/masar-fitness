import type { AdminArticleRecord } from "@masar/db";
import { ADMIN_ROUTES } from "@/config/admin";
import type { AdminDictionary } from "@/i18n/admin";
import { Notice, noticeText, PageHeader } from "../ui/kit";
import { ArticleNav, type ArticleTab } from "./article-nav";
import { BlogStatusBadge, LiveBadge } from "./blog-table";

/** رأس صفحات المقال: العنوان وحالته (وظهوره في الموقع)، والرجوع إلى القائمة، وتبويباته، وتنبيه النجاح. */
export function ArticleHeader({
  record,
  title,
  tab,
  lead,
  done,
  dictionary,
}: {
  readonly record: AdminArticleRecord;
  readonly title: string;
  readonly tab: ArticleTab;
  readonly lead: string;
  readonly done: string | string[] | undefined;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.blog;
  const live = record.publishedVersionId !== null && record.status !== "archived";
  return (
    <>
      <PageHeader
        title={title === "" ? text.untitled : title}
        description={lead}
        badge={
          <>
            <BlogStatusBadge status={record.status} labels={text} />
            <LiveBadge row={{ live, status: record.status }} labels={text} />
          </>
        }
        back={{ href: ADMIN_ROUTES.blog, label: text.title }}
      />
      <ArticleNav id={record.id} current={tab} dictionary={dictionary} />
      <Notice text={noticeText(done, dictionary)} />
    </>
  );
}
