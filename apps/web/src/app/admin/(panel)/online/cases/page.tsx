import { getSalesSettings } from "@masar/db";
import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import { CaseCard } from "@/components/admin/online/case-card";
import styles from "@/components/admin/online/online.module.css";
import { EmptyState, Notice, PageHeader, noticeText } from "@/components/admin/ui/kit";
import { getAdminDictionary } from "@/i18n/admin";
import { requireStaff } from "@/server/admin/guard";
import { listAdminSupportCases } from "@/server/admin/online/health";
import { getDb } from "@/server/db";

type Query = Record<string, string | string[] | undefined>;

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().online.cases.title };
}

/** استفسارات مشتركي يلا ستارت للمدرب. القراءة لمن يملك `health.read` (وسطر تدقيق لكل فتح)، والرد لمن يعدّل الكتالوج. */
export default async function OnlineCasesPage(props: { readonly searchParams: Promise<Query> }) {
  const context = await requireStaff("health.read");
  const { staff } = context;
  const dictionary = getAdminDictionary();
  const text = dictionary.online.cases;
  const [query, cases, club] = await Promise.all([
    props.searchParams,
    listAdminSupportCases(context),
    getSalesSettings(getDb(), staff.clubId),
  ]);
  const canReply = hasPermission(staff.role, "catalog.write");
  return (
    <>
      <PageHeader title={text.title} description={text.lead} />
      <Notice text={noticeText(query.done, dictionary)} />
      {cases.length === 0 ? (
        <EmptyState icon="chat" title={text.empty.title} description={text.empty.lead} />
      ) : (
        <div className={styles.list}>
          {cases.map((item) => (
            <CaseCard
              key={item.id}
              item={item}
              text={text}
              errors={dictionary.errors}
              timezone={club.timezone}
              canReply={canReply}
            />
          ))}
        </div>
      )}
    </>
  );
}
