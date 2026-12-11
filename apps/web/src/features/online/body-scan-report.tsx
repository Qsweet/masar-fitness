"use client";

import type { BodyAssessmentReport } from "@masar/domain";
import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import styles from "./form-scan-cockpit.module.css";

function BodyReportKpiStrip({ report }: { readonly report: BodyAssessmentReport }) {
  return (
    <div className={styles.kpiStrip}>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>درجة التناسق والقوام</span>
        <strong className={styles.kpiValue} dir="ltr">
          {report.overallScore}
          <small>/100</small>
        </strong>
        <span className={styles.kpiMeta}>خط الأساس — اليوم 1</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>تناسق الكتفين إلى الورك</span>
        <strong className={styles.kpiValue} dir="ltr">
          {report.shoulderToHipRatio}
        </strong>
        <span className={styles.kpiMeta}>مؤشر شكل الإطار العضلي</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>المقاييس المفحوصة</span>
        <strong className={styles.kpiValue}>{report.metrics.length}</strong>
        <span className={styles.kpiMeta}>أمامي + جانبي (33 نقطة)</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>الأولويات العضلية</span>
        <strong className={styles.kpiValue}>{report.musclePriorities.length}</strong>
        <span className={styles.kpiMeta}>جاهزة لتوجيه برنامجك</span>
      </div>
    </div>
  );
}

function BodyReportDetailsGrid({ report }: { readonly report: BodyAssessmentReport }) {
  return (
    <div className={styles.twoColReport}>
      <div className={styles.tableCard}>
        <h3 className={styles.blockTitle}>نتائج فحص القوام والتوازن</h3>
        <ul className={styles.strengthList}>
          {report.metrics.map((m) => (
            <li key={m.key} className={styles.strengthItem}>
              <div>
                <strong className={styles.strengthName}>{m.labelAr}</strong>
                <span className={styles.strengthStd}>المعيار: {m.standardAr}</span>
              </div>
              <span className={styles.statusCell} data-status={m.status}>
                <i className={styles.statusDot} aria-hidden="true" />
                <span dir="ltr">{m.valueAr}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.tableCard}>
        <h3 className={styles.blockTitle}>الأولويات العضلية المقترحة لخطتك</h3>
        <ol className={styles.tipsList}>
          {report.musclePriorities.map((item, idx) => (
            <li key={item.areaAr} className={styles.tipItem}>
              <span className={styles.tipIndex}>{idx + 1}</span>
              <div>
                <strong className={styles.strengthName}>{item.areaAr}</strong>
                <p className={styles.tipText}>{item.actionAr}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export function BodyScanReportView({
  report,
  onRetake,
  onGoToWorkoutScan,
}: {
  readonly report: BodyAssessmentReport;
  readonly onRetake: () => void;
  readonly onGoToWorkoutScan: () => void;
}) {
  return (
    <section className={styles.reportShell} aria-label="تقرير تقييم الجسم والتناسق العضلي">
      <div className={styles.reportHead}>
        <div>
          <span className={styles.eyebrow}>
            <Icon name="spark" />
            <span>تقرير الجلسة الأولى · تقييم القوام والشكل والعضلات</span>
          </span>
          <h2 className={styles.reportTitle}>{report.postureGradeAr}</h2>
        </div>
        <button type="button" className="mo-secondary" onClick={onRetake}>
          إعادة التقييم
        </button>
      </div>
      <BodyReportKpiStrip report={report} />
      <div className={styles.summaryBanner}>
        <Icon name="spark" />
        <p className={styles.summaryText}>
          {report.summaryAr} {report.bodyShapeNoteAr}
        </p>
      </div>
      <BodyReportDetailsGrid report={report} />
      <div className={styles.toolbar}>
        <Link className="mo-primary" href="/online/workout">
          ابدأ تمرينك الأول الآن بناءً على التقييم ←
        </Link>
        <button type="button" className="mo-secondary" onClick={onGoToWorkoutScan}>
          انتقل لتحليل التمرين بالتكرارات
        </button>
      </div>
      <p className={styles.disclaimer}>
        التقييم يتم محلياً بالكامل على جهازك دون حفظ أو رفع أي صورة أو فيديو، ويُستخدم لتوجيه
        أولويات التمرين والتناسق ولا يُعد تشخيصاً طبياً.
      </p>
    </section>
  );
}
