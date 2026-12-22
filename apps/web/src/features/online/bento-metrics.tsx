import Link from "next/link";
import { cx } from "@/lib/cx";
import type { EngagementSnapshot } from "@/server/online/engagement";
import type { Portal } from "./member";
import styles from "./bento-today-dashboard.module.css";
const PERCENT_MAX = 100;
function Measurements({ portal }: { readonly portal: Portal }) {
  const rppg = portal.meta.lastRppgScan;
  const bodyScan = portal.meta.bodyScanLatest ?? portal.meta.bodyScanBaseline;
  return (
    <section className={styles.whiteCard} aria-label="قياساتي">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>قياساتي</h2>
      </div>
      <div className={styles.measureList}>
        <div className={styles.measureRow}>
          <div className={styles.measureRight}>
            <span>الوزن</span>
            <strong dir="ltr">
              {portal.meta.initialWeightKg ? `${String(portal.meta.initialWeightKg)} كجم` : "—"}
            </strong>
          </div>
          <span className={styles.deltaPill}>
            {portal.meta.initialWeightKg ? "مسجّل ✓" : "أضف وزنك"}
          </span>
        </div>
        <div className={styles.measureRow}>
          <div className={styles.measureRight}>
            <span>تقييم القوام 3D</span>
            <strong dir="ltr">{bodyScan ? `${String(bodyScan.overallScore)}/100` : "—"}</strong>
          </div>
          <span className={styles.deltaPill}>
            {bodyScan ? bodyScan.postureGradeAr : "ابدأ الفحص"}
          </span>
        </div>
        <div className={styles.measureRow}>
          <div className={styles.measureRight}>
            <span>النبض والاستشفاء</span>
            <strong dir="ltr">{rppg ? `${String(rppg.bpm)} BPM` : "—"}</strong>
          </div>
          <span className={styles.deltaPill}>{rppg ? rppg.readinessLabelAr : "16 ثانية"}</span>
        </div>
      </div>
      <Link href="/online/week" className={styles.softLinkBtn}>
        عرض جميع القياسات ←
      </Link>
    </section>
  );
}
export function MetricsSplitRow({
  portal,
  engagement,
  completed,
  totalSessions,
  pct,
}: {
  readonly portal: Portal;
  readonly engagement: EngagementSnapshot;
  readonly completed: number;
  readonly totalSessions: number;
  readonly pct: number;
}) {
  return (
    <div className={styles.metricsRow}>
      <section className={cx(styles.whiteCard, styles.progressCard)} aria-label="مؤشر التقدم">
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>مؤشر التقدم</h2>
        </div>
        <div className={styles.trendBox}>
          <div className={styles.trendHead}>
            <strong className={styles.trendBig} dir="ltr">
              {pct}%
            </strong>
            <span className={styles.trendSub}>إنجاز الجلسات</span>
          </div>
          <progress
            className={styles.sessionMeter}
            max={PERCENT_MAX}
            value={pct}
            aria-label="نسبة إنجاز الجلسات"
          />
        </div>
        <div className={styles.miniTriGrid}>
          <div className={styles.miniStatCell}>
            <span>الجلسات</span>
            <strong dir="ltr">
              {completed}/{totalSessions}
            </strong>
          </div>
          <div className={styles.miniStatCell}>
            <span>الالتزام</span>
            <strong>{engagement.gamification.streakDays} يوم</strong>
          </div>
          <div className={styles.miniStatCell}>
            <span>الترطيب</span>
            <strong dir="ltr">{engagement.hydration.waterCups} كوب</strong>
          </div>
        </div>
        <Link href="/online/week" className={styles.softLinkBtn}>
          عرض التقرير الكامل ←
        </Link>
      </section>

      <Measurements portal={portal} />
    </div>
  );
}
