import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import styles from "./bento-today-dashboard.module.css";

const QUICK_TILES: readonly {
  readonly href: string;
  readonly title: string;
  readonly sub: string;
  readonly icon: IconName;
  readonly featured?: boolean;
}[] = [
  { href: "/online/workout", title: "برنامج اليوم", sub: "تمرينك المحدد", icon: "flame", featured: true },
  { href: "/online/week", title: "قياساتي", sub: "الوزن والمقاسات", icon: "award" },
  { href: "/online/plan", title: "برنامجي", sub: "الخطة والوجبات", icon: "check" },
  { href: "/online/scan", title: "محلل 3D", sub: "الكاميرا والنبض", icon: "spark" },
  { href: "/online/account", title: "فواتيري", sub: "الاشتراك والفاتورة", icon: "user" },
  { href: "/online/survey", title: "إعداداتي", sub: "تخصيص الهدف", icon: "home" },
];

const PERCENT_MAX = 100;

function clampNonNeg(val: number): number {
  return Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
}

export function QuickStatsStrip({
  goalLabel,
  currentDay,
  totalDays,
  completed,
  totalSessions,
  waterCups,
  pct,
}: {
  readonly goalLabel: string;
  readonly currentDay: number;
  readonly totalDays: number;
  readonly completed: number;
  readonly totalSessions: number;
  readonly waterCups: number;
  readonly pct: number;
}) {
  const safePct = Math.min(PERCENT_MAX, clampNonNeg(pct));
  const safeTotalDays = clampNonNeg(totalDays);
  const safeDay = safeTotalDays > 0 ? Math.min(safeTotalDays, clampNonNeg(currentDay)) : 0;
  const safeTotalSessions = clampNonNeg(totalSessions);
  const safeCompleted = clampNonNeg(completed);
  const safeWater = clampNonNeg(waterCups);
  return (
    <section className={styles.statsStrip} aria-label="ملخص مؤشراتك">
      <div className={styles.statCell}>
        <span>هدفك الحالي</span>
        <strong>{goalLabel}</strong>
        <Link href="/online/survey" className={styles.statEditLink}>تعديل الهدف</Link>
      </div>
      <div className={styles.statCell}>
        <span>الأيام المنجزة</span>
        <strong dir="ltr">{safeDay} / {safeTotalDays}</strong>
      </div>
      <div className={styles.statCell}>
        <span>التمارين المكتملة</span>
        <strong dir="ltr">{safeCompleted} / {safeTotalSessions}</strong>
      </div>
      <div className={styles.statCell}>
        <span>الترطيب اليوم</span>
        <strong dir="ltr">{safeWater} كوب</strong>
      </div>
      <div className={styles.statCellProgress}>
        <div className={styles.statProgHead}>
          <span>تقدمك العام</span>
          <strong dir="ltr">{safePct}%</strong>
        </div>
        <div className={styles.statBarTrack}>
          <span className={styles.statBarFill} style={{ width: `${String(safePct)}%` }} />
        </div>
      </div>
    </section>
  );
}

export function QuickActionTileBar() {
  return (
    <nav className={styles.quickTileGrid} aria-label="اختصارات سريعة">
      {QUICK_TILES.map((tile) => (
        <Link
          key={tile.href + tile.title}
          href={tile.href}
          className={cx(styles.quickTile, tile.featured && styles.quickTileDark)}
        >
          <span className={styles.quickTileIcon} aria-hidden="true">
            <Icon name={tile.icon} />
          </span>
          <div>
            <strong>{tile.title}</strong>
            <span>{tile.sub}</span>
          </div>
        </Link>
      ))}
    </nav>
  );
}

export function JourneyAndNutritionRow({
  hasScan,
  completed,
  totalSessions,
  proteinGrams,
  proteinTarget,
  waterCups,
  waterTarget,
}: {
  readonly hasScan: boolean;
  readonly completed: number;
  readonly totalSessions: number;
  readonly proteinGrams: number;
  readonly proteinTarget: number;
  readonly waterCups: number;
  readonly waterTarget: number;
}) {
  const milestones = [
    { label: "تقييم أولي", done: hasScan || completed > 0 },
    { label: "خطة مخصصة", done: totalSessions > 0 },
    { label: "تنفيذ البرنامج", done: completed > 0 },
    { label: "تحقيق الهدف", done: totalSessions > 0 && completed >= totalSessions },
  ] as const;

  return (
    <div className={styles.metricsRow}>
      <section className={styles.whiteCard} aria-label="رحلة هدفك">
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>رحلة هدفك</h2>
          <Link href="/online/scan" className={styles.statEditLink}>فحص AI ←</Link>
        </div>
        <ol className={styles.milestoneTrack}>
          {milestones.map((m) => (
            <li key={m.label} className={cx(styles.milestoneNode, m.done && styles.milestoneDone)}>
              <span className={styles.milestoneDot} aria-hidden="true">{m.done ? "✓" : "•"}</span>
              <span>{m.label}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className={styles.whiteCard} aria-label="تغذيتك اليوم">
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>تغذيتك اليوم</h2>
          <Link href="/online/plan" className={styles.statEditLink}>جدول الوجبات ←</Link>
        </div>
        <div className={styles.macroSummary}>
          <div className={styles.macroRow}>
            <span>البروتين اليومي</span>
            <strong dir="ltr">{proteinGrams} / {proteinTarget} جم</strong>
          </div>
          <div className={styles.macroRow}>
            <span>الماء والترطيب</span>
            <strong dir="ltr">{waterCups} / {waterTarget} كوب</strong>
          </div>
        </div>
      </section>
    </div>
  );
}
