import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { freezeStaffText } from "@/features/online/freeze-format";
import { freezeText } from "@/i18n/dictionaries/online-freeze-ar";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import { listAdminDigitalEnrollments } from "@/server/admin/online/queries";
import styles from "../online-admin.module.css";

export const metadata: Metadata = { title: "مشتركو يلا ستارت" };

const ISO_DATE_LEN = 10;

export default async function AdminOnlineEnrollmentsPage() {
  const { staff } = await requireStaff("customers.read");
  const now = new Date();
  const rows = await listAdminDigitalEnrollments(staff.clubId);

  return (
    <>
      <PageHeader
        title="مشتركو يلا ستارت"
        description="متابعة حالة التفعيل، إتمام استبيان التخصيص، التقدم في الجلسات، والجولات المسجّلة."
      />
      {rows.length === 0 ? (
        <EmptyState
          icon="orders"
          title="لا يوجد مشتركون بعد"
          description="سيظهر المشتركون هنا فور تفعيل أول اشتراك."
        />
      ) : (
        <div className={styles.card}>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>البريد الإلكتروني</th>
                  <th>البرنامج</th>
                  <th>الاستبيان</th>
                  <th>الجلسات</th>
                  <th>الجولات المسجّلة</th>
                  <th>تاريخ الانتهاء</th>
                  <th>{freezeText.adminColumn}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.orderId}>
                    <td dir="ltr">{row.email}</td>
                    <td>{row.programNameAr}</td>
                    <td>{row.surveyCompleted ? "مكتمل ✓" : "لم يُكمل"}</td>
                    <td dir="ltr">
                      {formatNumber(row.completedSessions)} / {formatNumber(row.totalSessions)}
                    </td>
                    <td>{formatNumber(row.loggedSets)}</td>
                    <td dir="ltr">
                      {row.expiresAt ? row.expiresAt.toISOString().slice(0, ISO_DATE_LEN) : "—"}
                    </td>
                    <td>{freezeStaffText(row.freeze, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
