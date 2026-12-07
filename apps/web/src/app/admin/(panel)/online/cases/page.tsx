import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { cx } from "@/lib/cx";
import { replySupportCaseAction } from "@/server/admin/actions/online";
import { requireStaff } from "@/server/admin/guard";
import { listAdminSupportCases, type AdminSupportCaseRow } from "@/server/admin/online/queries";
import styles from "../online-admin.module.css";

export const metadata: Metadata = { title: "تذاكر المدرب — يلا ستارت" };

const ISO_DATE_LEN = 10;

function CaseCard({ item }: { readonly item: AdminSupportCaseRow }) {
  const isOpen = item.status === "open";
  return (
    <article className={styles.card}>
      <div className={styles.cardHead}>
        <div>
          <h2 className={styles.cardTitle}>{item.programNameAr}</h2>
          <p className={styles.meta} dir="ltr">
            {item.subscriberEmail} · {item.createdAt.toISOString().slice(0, ISO_DATE_LEN)}
          </p>
        </div>
        <span className={cx(styles.badge, isOpen ? styles.badgeOpen : styles.badgeDone)}>
          {isOpen ? "بانتظار رد المدرب" : item.status === "answered" ? "تم الرد" : "مغلقة"}
        </span>
      </div>

      <p>{item.question}</p>

      <form action={replySupportCaseAction} className={styles.stack}>
        <input type="hidden" name="caseId" value={item.id} />
        <label className={styles.field}>
          <span>رد المدرب (يظهر فوراً في شاشة المشترك)</span>
          <textarea
            name="answer"
            rows={3}
            defaultValue={item.answer ?? ""}
            className={styles.textarea}
            placeholder="اكتب توجيهك الرياضي أو الغذائي بوضوح..."
            required
          />
        </label>
        <div className={styles.actionsRow}>
          <select
            name="status"
            defaultValue={item.status === "closed" ? "closed" : "answered"}
            className={styles.select}
            aria-label="حالة التذكرة"
          >
            <option value="answered">تم الرد (answered)</option>
            <option value="closed">إغلاق التذكرة (closed)</option>
          </select>
          <button type="submit" className={styles.submitBtn}>
            إرسال الرد للمشترك
          </button>
        </div>
      </form>
    </article>
  );
}

export default async function AdminOnlineCasesPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { staff } = await requireStaff("customers.read");
  const [cases, query] = await Promise.all([listAdminSupportCases(staff.clubId), searchParams]);

  return (
    <>
      <PageHeader
        title="تذاكر وأسئلة المدرب"
        description="الرد المباشر على أسئلة مشتركي يلا ستارت مع حفظ سجل التدقيق وتحديث شاشة المشترك فوراً."
      />
      {query.saved === "1" && (
        <p className={styles.notice} role="status">
          تم إرسال رد المدرب وتحديث حالة التذكرة بنجاح.
        </p>
      )}
      {query.error !== undefined && (
        <p className={styles.error} role="alert">
          تعذّر حفظ الرد — تأكد من كتابة رد صالح.
        </p>
      )}
      {cases.length === 0 ? (
        <EmptyState
          icon="customers"
          title="لا توجد تذاكر حالياً"
          description="ستظهر هنا أسئلة المشتركين فور إرسالها من شاشة التغذية والمدرب."
        />
      ) : (
        <div className={styles.stack}>
          {cases.map((item) => (
            <CaseCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </>
  );
}
