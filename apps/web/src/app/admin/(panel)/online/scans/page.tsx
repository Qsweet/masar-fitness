import { getSalesSettings } from "@masar/db";
import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import styles from "@/components/admin/online/online.module.css";
import { ScanCard } from "@/components/admin/online/scan-card";
import { EmptyState, Notice, PageHeader, noticeText } from "@/components/admin/ui/kit";
import { getAdminDictionary } from "@/i18n/admin";
import { requireStaff } from "@/server/admin/guard";
import { recordHealthDataView } from "@/server/admin/online/access-log";
import { listAdminMemberScans } from "@/server/admin/online/queries";
import { getDb } from "@/server/db";

type Query = Record<string, string | string[] | undefined>;

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().online.scans.title };
}

/** قراءات القوام وتحليل التمرين لكل مشترك، وتوجيه المدرب عليها. */
export default async function OnlineScansPage(props: { readonly searchParams: Promise<Query> }) {
  const { staff } = await requireStaff("customers.read");
  const dictionary = getAdminDictionary();
  const text = dictionary.online.scans;
  const [query, scans, club] = await Promise.all([
    props.searchParams,
    listAdminMemberScans(staff.clubId),
    getSalesSettings(getDb(), staff.clubId),
  ]);
  await recordHealthDataView(staff, "online.scans.viewed", scans.length);
  const canWrite = hasPermission(staff.role, "catalog.write");
  return (
    <>
      <PageHeader title={text.title} description={text.lead} />
      <Notice text={noticeText(query.done, dictionary)} />
      {scans.length === 0 ? (
        <EmptyState icon="activity" title={text.empty.title} description={text.empty.lead} />
      ) : (
        <div className={styles.list}>
          {scans.map((item) => (
            <ScanCard
              key={item.orderId}
              item={item}
              text={text}
              errors={dictionary.errors}
              timezone={club.timezone}
              staffName={staff.displayName}
              canWrite={canWrite}
            />
          ))}
        </div>
      )}
    </>
  );
}
