import type { NutritionTargets } from "@masar/domain";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { nutritionText as t } from "@/i18n/dictionaries/nutrition-ar";
import { cx } from "@/lib/cx";
import { weightNote, type MemberNutrition } from "./member-nutrition";
import { NutritionNotice } from "./nutrition-notice";
import styles from "./bento-today-dashboard.module.css";

const QUICK_TILES: readonly {
  readonly href: string;
  readonly title: string;
  readonly sub: string;
  readonly icon: IconName;
  readonly featured?: boolean;
}[] = [
  {
    href: "/online/workout",
    title: "برنامج اليوم",
    sub: "تمرينك المحدد",
    icon: "dumbbell",
    featured: true,
  },
  { href: "/online/week#measurements", title: "قياساتي", sub: "الوزن والمقاسات", icon: "tape" },
  { href: "/online/plan", title: "برنامجي", sub: "الخطة والوجبات", icon: "calendar" },
  { href: "/online/week", title: "تقاريري", sub: "تحليل الأداء", icon: "bars" },
  { href: "/online/account#invoice", title: "فواتيري", sub: "مدفوعات واشتراكات", icon: "receipt" },
  { href: "/online/account", title: "الإعدادات", sub: "حسابك وتفضيلاتك", icon: "cog" },
];

const PERCENT_MAX = 100;

function clampNonNeg(val: number): number {
  return Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
}

interface QuickStatsStripProps {
  readonly goalLabel: string;
  readonly currentDay: number;
  readonly totalDays: number;
  readonly completed: number;
  readonly totalSessions: number;
  readonly waterCups: number;
  readonly pct: number;
}

export function QuickStatsStrip({
  goalLabel,
  currentDay,
  totalDays,
  completed,
  totalSessions,
  waterCups,
  pct,
}: QuickStatsStripProps) {
  const safePct = Math.min(PERCENT_MAX, clampNonNeg(pct));
  const safeTotalDays = clampNonNeg(totalDays);
  const safeDay = safeTotalDays > 0 ? Math.min(safeTotalDays, clampNonNeg(currentDay)) : 0;
  const safeTotalSessions = clampNonNeg(totalSessions);
  const safeCompleted = clampNonNeg(completed);
  const safeWater = clampNonNeg(waterCups);
  return (
    <section className={styles.statsStrip} aria-label="ملخص مؤشراتك">
      <div className={styles.statCell}>
        <Icon name="award" />
        <span>هدفك الحالي</span>
        <strong>{goalLabel}</strong>
        <Link href="/online/survey" className={styles.statEditLink}>
          تعديل الهدف
        </Link>
      </div>
      <div className={styles.statCell}>
        <Icon name="calendar" />
        <span>يوم البرنامج</span>
        <strong dir="ltr">
          {safeDay} / {safeTotalDays}
        </strong>
      </div>
      <div className={styles.statCell}>
        <Icon name="dumbbell" />
        <span>التمارين المكتملة</span>
        <strong dir="ltr">
          {safeCompleted} / {safeTotalSessions}
        </strong>
      </div>
      <div className={styles.statCell}>
        <Icon name="waves" />
        <span>الترطيب اليوم</span>
        <strong dir="ltr">{safeWater} كوب</strong>
      </div>
      <div className={styles.statCellProgress}>
        <Icon name="bars" />
        <div className={styles.statProgHead}>
          <span>تقدمك العام</span>
          <strong dir="ltr">{safePct}%</strong>
        </div>
        <progress value={safePct} max={PERCENT_MAX} aria-label="إنجاز الجلسات" />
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

function ProteinRing({ grams, target }: { readonly grams: number; readonly target: number }) {
  if (target <= 0) return null;
  const percent = Math.min(PERCENT_MAX, Math.round((grams / target) * PERCENT_MAX));
  return (
    <div className={styles.proteinRing}>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle
          cx="20"
          cy="20"
          r="17"
          pathLength="100"
          strokeDasharray={String(percent) + " 100"}
        />
      </svg>
      <div>
        <b dir="ltr">{percent}%</b>
        <small>البروتين</small>
      </div>
    </div>
  );
}

/** إن ضبط الفريق الهدفين معًا فلا رقم هنا محسوب من الوزن. */
function usesFormula({ proteinSource, waterSource }: NutritionTargets): boolean {
  return proteinSource === "formula" || waterSource === "formula";
}

function DailyTargets({
  targets,
  proteinGrams,
  waterCups,
}: {
  readonly targets: NutritionTargets;
  readonly proteinGrams: number;
  readonly waterCups: number;
}) {
  return (
    <div className={styles.macroSummary}>
      <ProteinRing grams={proteinGrams} target={targets.proteinGrams} />
      <div className={styles.macroRow}>
        <span>{t.protein}</span>
        <strong dir="ltr">
          {proteinGrams} / {targets.proteinGrams} جم
        </strong>
        {targets.proteinSource === "staff" && <small>{t.staffNote}</small>}
      </div>
      <div className={styles.macroRow}>
        <span>{t.water}</span>
        <strong dir="ltr">
          {waterCups} / {targets.waterCups} كوب
        </strong>
        {targets.waterSource === "staff" && <small>{t.staffNote}</small>}
      </div>
    </div>
  );
}

interface JourneyAndNutritionRowProps {
  readonly hasScan: boolean;
  readonly completed: number;
  readonly totalSessions: number;
  readonly proteinGrams: number;
  readonly waterCups: number;
  readonly nutrition: MemberNutrition;
}

export function JourneyAndNutritionRow({
  hasScan,
  completed,
  totalSessions,
  proteinGrams,
  waterCups,
  nutrition,
}: JourneyAndNutritionRowProps) {
  return (
    <div className={styles.journeyRow}>
      <Journey hasScan={hasScan} completed={completed} totalSessions={totalSessions} />
      <section className={styles.whiteCard} aria-label="تغذيتك اليوم">
        <div className={styles.cardHead}>
          <h2 className={styles.cardTitle}>
            <Icon name="bowl" />
            تغذيتك اليوم
          </h2>
          <Link href="/online/plan" className={styles.statEditLink}>
            جدول الوجبات ←
          </Link>
        </div>
        {nutrition.status === "ready" ? (
          <>
            <DailyTargets
              targets={nutrition.targets}
              proteinGrams={proteinGrams}
              waterCups={waterCups}
            />
            {usesFormula(nutrition.targets) && <small>{weightNote(nutrition.weighedOn)}</small>}
          </>
        ) : (
          <NutritionNotice blocker={nutrition} />
        )}
      </section>
    </div>
  );
}

function Journey({
  hasScan,
  completed,
  totalSessions,
}: Pick<JourneyAndNutritionRowProps, "hasScan" | "completed" | "totalSessions">) {
  const milestones = [
    { label: "تقييم أولي", icon: "person", done: hasScan },
    { label: "خطة مخصصة", icon: "calendar", done: totalSessions > 0 },
    { label: "تنفيذ البرنامج", icon: "dumbbell", done: completed > 0 },
    {
      label: "إكمال الجلسات",
      icon: "award",
      done: totalSessions > 0 && completed >= totalSessions,
    },
  ] as const;

  return (
    <section className={styles.whiteCard} aria-label="رحلة هدفك">
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>
          <Icon name="award" />
          رحلة هدفك
        </h2>
        <Link href="/online/scan" className={styles.statEditLink}>
          فحص AI ←
        </Link>
      </div>
      <ol className={styles.milestoneTrack}>
        {milestones.map((m) => (
          <li key={m.label} className={cx(styles.milestoneNode, m.done && styles.milestoneDone)}>
            <span className={styles.milestoneDot}>
              <Icon name={m.done ? "check" : m.icon} />
            </span>
            <span>
              {m.label}
              <span className={styles.a11y}>{m.done ? " مكتمل" : " لم يكتمل"}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
