import Link from "next/link";
import type {
  CoachScanReview,
  ExtendedProfileMeta,
  SavedBodyScan,
  SavedFormScan,
  SavedRppgScan,
} from "@/server/online/portal";
import styles from "./progress-cockpit.module.css";

const ISO_DATE_LEN = 10;

function formatShortDate(iso: string): string {
  return iso.slice(0, ISO_DATE_LEN);
}

function formatLatestSub(
  baseline: SavedBodyScan | undefined,
  latest: SavedBodyScan | undefined,
): string {
  if (!latest) return "أعد الفحص في اليوم 21";
  const delta = baseline ? latest.overallScore - baseline.overallScore : 0;
  if (delta === 0) return latest.postureGradeAr;
  const sign = delta > 0 ? "+" : "";
  return `التطور: ${sign}${String(delta)} نقطة`;
}

function formatScore(score: number | undefined): string {
  return score !== undefined ? `${String(score)}/100` : "—";
}

function formatRppgSub(rppg: SavedRppgScan | undefined, active: SavedBodyScan | undefined): string {
  if (rppg) {
    const hrvPart = rppg.hrvMs !== null ? `HRV ${String(rppg.hrvMs)}ms · ` : "";
    return `${hrvPart}${rppg.readinessLabelAr}`;
  }
  return active ? `أولوية: ${active.topPriorityAr}` : "قس نبضك بالكاميرا خلال 16 ثانية";
}

function buildScanCardRows(
  baseline: SavedBodyScan | undefined,
  latest: SavedBodyScan | undefined,
  form: SavedFormScan | undefined,
  rppg: SavedRppgScan | undefined,
) {
  const active = latest ?? baseline;
  return [
    {
      label: "تقييم خط الأساس (اليوم 1)",
      val: formatScore(baseline?.overallScore),
      sub: baseline ? formatShortDate(baseline.capturedAtIso) : "بانتظار التقييم الأول",
    },
    {
      label: "أحدث تقييم للقوام",
      val: formatScore(latest?.overallScore),
      sub: formatLatestSub(baseline, latest),
    },
    {
      label: "النبض والاستشفاء (rPPG)",
      val: rppg ? `${String(rppg.bpm)} BPM` : "—",
      sub: formatRppgSub(rppg, active),
    },
    {
      label: "آخر تحليل لتقنية التمرين",
      val: formatScore(form?.averageScore),
      sub: form
        ? `${form.exerciseNameAr} · ${String(form.totalReps)} تكرارات`
        : "جرّب تحليل التمرين بالكاميرا",
    },
  ] as const;
}

function ScanMetricsGrid({
  baseline,
  latest,
  form,
  rppg,
}: {
  readonly baseline: SavedBodyScan | undefined;
  readonly latest: SavedBodyScan | undefined;
  readonly form: SavedFormScan | undefined;
  readonly rppg: SavedRppgScan | undefined;
}) {
  const rows = buildScanCardRows(baseline, latest, form, rppg);
  return (
    <div className={styles.statsGrid}>
      {rows.map((row) => (
        <div key={row.label} className={styles.statCard}>
          <span className={styles.statLabel}>{row.label}</span>
          <strong className={styles.statVal} dir="ltr">
            {row.val}
          </strong>
          <span className={styles.statSub}>{row.sub}</span>
        </div>
      ))}
    </div>
  );
}

function CoachReviewBanner({ review }: { readonly review: CoachScanReview }) {
  return (
    <div className={styles.statCard} role="note" aria-label="توجيه المدرب المعتمد على تقييمك">
      <span className={styles.statLabel}>
        ✓ مراجعة المدرب المعتمد ({review.reviewedByName}) · {formatShortDate(review.reviewedAtIso)}
      </span>
      <p className={styles.sectionSub}>{review.noteAr}</p>
    </div>
  );
}

export function ProgressScanCard({ meta }: { readonly meta: ExtendedProfileMeta }) {
  const hasAny =
    meta.bodyScanBaseline !== undefined ||
    meta.lastFormScan !== undefined ||
    meta.lastRppgScan !== undefined;
  return (
    <section className={styles.roadmapCard} aria-label="تطور القوام والتناسق والأداء">
      <div className={styles.sectionHead}>
        <div>
          <h2 className={styles.sectionTitle}>تطور القوام والتناسق والنبض (33 نقطة)</h2>
          <p className={styles.sectionSub}>
            مقارنة خط الأساس (اليوم 1) مع أحدث تقييم بالكاميرا والنبض — محفوظة ومشفّرة داخل حسابك
            بإشراف مدربين معتمدين.
          </p>
        </div>
        <Link className="mo-secondary" href="/online/scan">
          {meta.bodyScanBaseline ? "إعادة الفحص وتحديث التقدم" : "ابدأ التقييم الأول الآن ←"}
        </Link>
      </div>
      {hasAny ? (
        <ScanMetricsGrid
          baseline={meta.bodyScanBaseline}
          latest={meta.bodyScanLatest}
          form={meta.lastFormScan}
          rppg={meta.lastRppgScan}
        />
      ) : (
        <p className={styles.sectionSub}>
          لم تُسجَّل لقطة خط الأساس بعد — افتح «محلل الأداء» لالتقاط تقييم القوام والتناسق بالصوت
          الذكي (دقيقتان) لبدء المقارنة بين اليوم 1 واليوم 42.
        </p>
      )}
      {meta.coachScanReview && <CoachReviewBanner review={meta.coachScanReview} />}
    </section>
  );
}
