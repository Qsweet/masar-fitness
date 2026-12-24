import { BLOG_STATUSES, hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { BlogTable } from "@/components/admin/blog/blog-table";
import { TableCard } from "@/components/admin/ui/data-table";
import {
  ButtonLink,
  EmptyState,
  Notice,
  noticeText,
  PageHeader,
  Tabs,
} from "@/components/admin/ui/kit";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { formatNumber } from "@/i18n/format";
import { loadArticleListing } from "@/server/admin/blog/article-view";
import { launchCandidates } from "@/server/admin/blog/launch";
import { clubTimezone } from "@/server/admin/content/timezone";
import { requireStaff } from "@/server/admin/guard";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.title };
}

/** المقالات بتبويبات الحالة وعدّاداتها (القرار 121). القراءة لمن يملك `blog.read`. */
export default async function BlogPage(props: PageProps<"/admin/content/blog">) {
  const { staff } = await requireStaff("blog.read");
  const dictionary = getAdminDictionary();
  const text = dictionary.blog;
  const query = await props.searchParams;
  const [listing, timezone] = await Promise.all([
    loadArticleListing(staff.clubId, query.status),
    clubTimezone(staff.clubId),
  ]);
  const total = BLOG_STATUSES.reduce((sum, status) => sum + listing.counts[status], 0);
  const tabs = [
    { id: "all", label: text.tabs.all, href: ADMIN_ROUTES.blog, count: formatNumber(total) },
    ...BLOG_STATUSES.map((status) => ({
      id: status,
      label: text.tabs[status],
      href: `${ADMIN_ROUTES.blog}?status=${status}`,
      count: formatNumber(listing.counts[status]),
    })),
  ];
  const launch =
    hasPermission(staff.role, "blog.publish_unreviewed") &&
    (await launchCandidates(staff.clubId)).length > 0 ? (
      <ButtonLink href={ADMIN_ROUTES.blogLaunch}>{text.launch.open}</ButtonLink>
    ) : null;
  const add = hasPermission(staff.role, "blog.write") ? (
    <ButtonLink href={ADMIN_ROUTES.blogNew} variant="primary">
      {text.add}
    </ButtonLink>
  ) : null;
  return (
    <>
      <PageHeader title={text.title} description={text.lead}>
        {launch}
        {add}
      </PageHeader>
      <Notice text={noticeText(query.done, dictionary)} />
      <Tabs label={text.tabs.label} current={listing.status ?? "all"} tabs={tabs} />
      <TableCard>
        {listing.rows.length === 0 ? (
          <EmptyState icon="article" title={text.empty.title} description={text.empty.lead}>
            {add}
          </EmptyState>
        ) : (
          <BlogTable rows={listing.rows} labels={text} timezone={timezone} />
        )}
      </TableCard>
    </>
  );
}
