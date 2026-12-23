import type { Metadata } from "next";
import { hasPermission } from "@masar/domain";
import { EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { cx } from "@/lib/cx";
import { saveCoachScanReviewAction } from "@/server/admin/actions/online";
import { requireStaff } from "@/server/admin/guard";
import { listAdminMemberScans, type AdminMemberScanRow } from "@/server/admin/online/queries";
import styles from "../online-admin.module.css";

export const metadata: Metadata = { title: "مراجعة مسوحات القوام والأداء — يلا ستارت" };

const ISO_DATE_LEN = 10;

/** مرحلة الحمل صارت تأتي من فحص السلامة: تظهر لمن يكتب المراجعة فقط، لا لكل من يقرأ العملاء. */
function formatGenderBadge(row: AdminMemberScanRow, showStage: boolean): string {
  if (row.gender === "female") {
    if (!showStage) return "للنساء";
    if (row.femaleStage === "pregnant") return "للنساء · حامل";
    if (row.femaleStage === "postpartum_nursing") return "للنساء · بعد الولادة";
    return "للنساء";
  }
  return "للرجال";
}

function formatDelta(row: AdminMemberScanRow): string {
  if (!row.bodyScanBaseline || !row.bodyScanLatest) return "—";
  const diff = row.bodyScanLatest.overallScore - row.bodyScanBaseline.overallScore;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${String(diff)} نقطة`;
}

function ScanKpis({ item }: { readonly item: AdminMemberScanRow }) {
  const active = item.bodyScanLatest ?? item.bodyScanBaseline;
  return (
    <div className={styles.kpiGrid}>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>خط الأساس (اليوم 1)</span>
        <strong className={styles.kpiVal} dir="ltr">
          {item.bodyScanBaseline ? `${String(item.bodyScanBaseline.overallScore)}/100` : "—"}
        </strong>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>أحدث تقييم قوام</span>
        <strong className={styles.kpiVal} dir="ltr">
          {item.bodyScanLatest ? `${String(item.bodyScanLatest.overallScore)}/100` : "—"}
        </strong>
        <span className={styles.meta}>{formatDelta(item)}</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>أولوية القوام والكتف/الورك</span>
        <strong className={styles.cardTitle}>{active ? active.topPriorityAr : "—"}</strong>
        <span className={styles.meta}>
          النسبة: {active ? String(active.shoulderToHipRatio) : "—"}
        </span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>آخر تحليل تمرين 3D</span>
        <strong className={styles.kpiVal} dir="ltr">
          {item.lastFormScan ? `${String(item.lastFormScan.averageScore)}/100` : "—"}
        </strong>
        <span className={styles.meta}>
          {item.lastFormScan
            ? `${item.lastFormScan.exerciseNameAr} · ${String(item.lastFormScan.totalReps)} تكرار`
            : "لم يُسجّل بعد"}
        </span>
      </div>
    </div>
  );
}

function CoachReviewForm({ item }: { readonly item: AdminMemberScanRow }) {
  return (
    <form action={saveCoachScanReviewAction} className={styles.stack}>
      <input type="hidden" name="orderId" value={item.orderId} />
      <div className={styles.fieldsRow}>
        <label className={styles.field}>
          <span>اسم المدرب المعتمد</span>
          <input
            type="text"
            name="coachName"
            defaultValue={item.coachScanReview?.reviewedByName ?? "مدرب مسار المعتمد"}
            className={styles.input}
            required
          />
        </label>
      </div>
      <label className={styles.field}>
        <span>توجيه المدرب المعتمد (يظهر فوراً في صفحة «تقدمي» لدى المشترك)</span>
        <textarea
          name="noteAr"
          rows={3}
          defaultValue={item.coachScanReview?.noteAr ?? ""}
          className={styles.textarea}
          placeholder="مثال: استقامة الكتفين ممتازة؛ ركّز هذا الأسبوع على فتح الورك وتنزيل السكوات بتحكم 3 ثوانٍ..."
          required
        />
      </label>
      <div className={styles.actionsRow}>
        <button type="submit" className={styles.submitBtn}>
          اعتماد المراجعة وإرسال التوجيه للمشترك
        </button>
      </div>
    </form>
  );
}

function MemberScanReviewCard({
  item,
  canWrite,
}: {
  readonly item: AdminMemberScanRow;
  readonly canWrite: boolean;
}) {
  const reviewed = item.coachScanReview !== undefined;
  return (
    <article className={styles.card}>
      <div className={styles.cardHead}>
        <div>
          <h2 className={styles.cardTitle}>
            {item.programNameAr} · {formatGenderBadge(item, canWrite)}
          </h2>
          <p className={styles.meta} dir="ltr">
            {item.subscriberEmail}
            {item.coachScanReview
              ? ` · آخر مراجعة ${item.coachScanReview.reviewedAtIso.slice(0, ISO_DATE_LEN)}`
              : ""}
          </p>
        </div>
        <span className={cx(styles.badge, reviewed ? styles.badgeDone : styles.badgeOpen)}>
          {reviewed ? "تمت مراجعة المدرب ✓" : "بانتظار مراجعة المدرب"}
        </span>
      </div>

      <ScanKpis item={item} />

      {canWrite ? (
        <CoachReviewForm item={item} />
      ) : (
        <p className={styles.meta}>
          {item.coachScanReview
            ? `توجيه ${item.coachScanReview.reviewedByName}: ${item.coachScanReview.noteAr}`
            : "عرض فقط — يتطلب صلاحية التحرير لإرسال توجيه المدرب."}
        </p>
      )}
    </article>
  );
}

export default async function AdminOnlineScansPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const { staff } = await requireStaff("customers.read");
  const canWrite = hasPermission(staff.role, "catalog.write");
  const [scans, query] = await Promise.all([listAdminMemberScans(staff.clubId), searchParams]);

  return (
    <>
      <PageHeader
        title="مراجعة مسوحات القوام والأداء (33 نقطة)"
        description="إشراف المدربين المعتمدين على نتائج فحص القوام وتحليل التمارين 3D — كل توجيه يُشفّر ويصل لحساب المشترك مباشرة."
      />
      {query.saved === "1" && (
        <p className={styles.notice} role="status">
          تم حفظ مراجعة المدرب المعتمد وتحديث شاشة المشترك بنجاح.
        </p>
      )}
      {query.error !== undefined && (
        <p className={styles.error} role="alert">
          {query.error === "conflict"
            ? "تم تحديث ملف المشترك للتو — أعد تحميل الصفحة ثم أعد حفظ المراجعة."
            : "تعذّر حفظ المراجعة — تأكد من صحة البيانات."}
        </p>
      )}
      {scans.length === 0 ? (
        <EmptyState
          icon="customers"
          title="لا توجد مسوحات قوام أو أداء مسجّلة بعد"
          description="ستظهر هنا تقارير تقييم القوام 33 نقطة وتحليل التمارين 3D فور إتمام أول مشترك لفحصه."
        />
      ) : (
        <div className={styles.stack}>
          {scans.map((item) => (
            <MemberScanReviewCard key={item.orderId} item={item} canWrite={canWrite} />
          ))}
        </div>
      )}
    </>
  );
}
