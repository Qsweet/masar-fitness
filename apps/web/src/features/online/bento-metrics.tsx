import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import type { EngagementSnapshot } from "@/server/online/engagement";
import type { Portal } from "./member";
import { Trend } from "./dashboard-trend";
import styles from "./bento-today-dashboard.module.css";

interface MeasurementsProps {
  readonly portal: Portal;
  readonly weights: readonly number[];
}
function FirstMeasurement() {
  return (
    <section className={cx(styles.whiteCard, styles.measurements)}>
      <h2 className={styles.cardTitle}>
        <Icon name="tape" />
        قياساتي
      </h2>
      <div className={styles.firstMeasurement}>
        <Icon name="bars" />
        <strong>ابدأ بأول قياس</strong>
        <p>سجّل وزنك اليوم. بعد قياسين سيظهر هنا منحنى التغيّر.</p>
      </div>
      <Link href="/online/week#measurements" className={styles.softLinkBtn}>
        تسجيل الوزن ←
      </Link>
    </section>
  );
}

function weightChange(weights: readonly number[]) {
  const latest = weights.at(-1);
  const first = weights[0];
  if (weights.length < 2 || first === undefined || latest === undefined) return null;
  return (latest - first).toFixed(1);
}

function Measurements({ portal, weights }: MeasurementsProps) {
  const pulse = portal.meta.lastRppgScan;
  const scan = portal.meta.bodyScanLatest ?? portal.meta.bodyScanBaseline;
  const weight = weights.at(-1) ?? portal.meta.initialWeightKg;
  if (weight === undefined && !scan && !pulse) return <FirstMeasurement />;
  const change = weightChange(weights);
  return (
    <section className={cx(styles.whiteCard, styles.measurements)}>
      <h2 className={styles.cardTitle}>
        <Icon name="chart" />
        قياساتي الأخيرة
      </h2>
      <div className={styles.measureRow}>
        <span>الوزن</span>
        <b>{weight ? `${String(weight)} كجم` : "—"}</b>
        {change !== null && <small dir="ltr">{change} kg</small>}
      </div>
      <Trend values={weights} label="تغيّر الوزن حسب آخر القياسات" />
      <div className={styles.measureRow}>
        <span>تقييم القوام</span>
        <b dir="ltr">{scan ? `${String(scan.overallScore)}/100` : "—"}</b>
      </div>
      <div className={styles.measureRow}>
        <span>النبض</span>
        <b dir="ltr">{pulse ? `${String(pulse.bpm)} BPM` : "—"}</b>
      </div>
      <Link href="/online/week" className={styles.softLinkBtn}>
        عرض كل القياسات ←
      </Link>
    </section>
  );
}

function sessionHistory(portal: Portal) {
  const keys = new Set(portal.program.sessions.map((session) => session.key));
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" });
  const history = new Map<string, number>();
  let count = 0;
  const rows = portal.activity
    .filter((row) => row.completedAt && keys.has(row.activityKey))
    .sort((a, b) => Number(a.completedAt) - Number(b.completedAt));
  for (const row of rows) {
    if (row.completedAt && keys.delete(row.activityKey))
      history.set(date.format(row.completedAt), ++count);
  }
  return [...history.values()];
}

interface MetricsProps extends MeasurementsProps {
  readonly engagement: EngagementSnapshot;
  readonly completed: number;
  readonly totalSessions: number;
  readonly pct: number;
}
export function MetricsSplitRow({
  portal,
  weights,
  engagement,
  completed,
  totalSessions,
  pct,
}: MetricsProps) {
  return (
    <div className={styles.metricsRow}>
      <section className={cx(styles.whiteCard, styles.progressCard)}>
        <h2 className={styles.cardTitle}>
          <Icon name="chart" />
          تقدمك العام
        </h2>
        <div className={styles.trendBox}>
          <div>
            <strong dir="ltr">{pct}%</strong>
            <small>إنجاز الجلسات</small>
          </div>
          <Trend
            values={sessionHistory(portal)}
            label="الجلسات المكتملة تراكميًا حسب أيام التمرين"
          />
        </div>
        <progress max="100" value={pct} aria-label="إنجاز الجلسات" />
        <div className={styles.miniTriGrid}>
          <div>
            <Icon name="calendar" />
            <b>{engagement.gamification.streakDays}</b>أيام متتالية
          </div>
          <div>
            <Icon name="dumbbell" />
            <b dir="ltr">
              {completed}/{totalSessions}
            </b>
            تمرين مكتمل
          </div>
          <div>
            <Icon name="waves" />
            <b>{engagement.hydration.waterCups}</b>أكواب الماء
          </div>
        </div>
        <Link className={styles.softLinkBtn} href="/online/week">
          عرض التقرير الكامل ←
        </Link>
      </section>
      <Measurements portal={portal} weights={weights} />
    </div>
  );
}
