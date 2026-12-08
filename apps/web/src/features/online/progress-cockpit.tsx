import { computeAdaptiveNutrition, GENDER_SPECS, type OnlineGender } from "@masar/domain";
import Link from "next/link";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { readMeasurements } from "@/server/online/portal";
import { recordWeight } from "@/server/online/portal-actions";
import type { Portal } from "./member";
import { MEASURE_RANGE } from "./model";
import { WeightTrendChart } from "./weight-chart";
import styles from "./progress-cockpit.module.css";

const MS_PER_DAY = 86_400_000;
const FULL_PCT = 100;
const DEFAULT_DAYS_PER_WEEK = 4;

interface WeightPoint {
  readonly day: string;
  readonly kg: number;
}

function ProgressStatsStrip({
  completed,
  totalSessions,
  currentDay,
  totalDays,
  recentKg,
  change,
  isF,
}: {
  readonly completed: number;
  readonly totalSessions: number;
  readonly currentDay: number;
  readonly totalDays: number;
  readonly recentKg: number | undefined;
  readonly change: number | null;
  readonly isF: boolean;
}) {
  const pct = totalSessions > 0 ? Math.round((completed / totalSessions) * FULL_PCT) : 0;
  return (
    <div className={styles.statsGrid}>
      <div className={styles.statCard}>
        <span className={styles.statLabel}>الجلسات المكتملة</span>
        <strong className={styles.statVal} dir="ltr">{completed} / {totalSessions}</strong>
        <div className={styles.miniTrack} aria-hidden="true">
          <span className={styles.miniFill} style={{ width: `${String(pct)}%` }} />
        </div>
      </div>
      <div className={styles.statCard}>
        <span className={styles.statLabel}>{isF ? "يومكِ في الرحلة" : "يومك في الرحلة"}</span>
        <strong className={styles.statVal}>اليوم {currentDay} من {totalDays}</strong>
        <span className={styles.statSub}>متبقي {Math.max(0, totalDays - currentDay)} يومًا</span>
      </div>
      <div className={styles.statCard}>
        <span className={styles.statLabel}>أحدث قياس للوزن</span>
        <strong className={styles.statVal} dir="ltr">
          {recentKg !== undefined ? `${String(recentKg)} kg` : "—"}
        </strong>
        <span className={styles.statSub}>
          {recentKg !== undefined ? "محدّث في سجلك" : isF ? "سجّلي أول قياس اليوم" : "سجّل أول قياس اليوم"}
        </span>
      </div>
      <div className={styles.statCard}>
        <span className={styles.statLabel}>صافي التغيّر</span>
        <strong className={styles.statVal} dir="ltr">
          {change !== null
            ? `${new Intl.NumberFormat("en", { maximumFractionDigits: 1, signDisplay: "always" }).format(change)} kg`
            : "0.0 kg"}
        </strong>
        <span className={styles.statSub}>
          {change !== null ? "منذ أول قياس" : "يظهر بعد قياسين"}
        </span>
      </div>
    </div>
  );
}

function SessionsRoadmap({
  portal,
  isF,
}: {
  readonly portal: Portal;
  readonly isF: boolean;
}) {
  const doneKeys = new Set(
    portal.activity.filter((a) => a.completedAt !== null).map((a) => a.activityKey),
  );
  const startedKeys = new Set(portal.activity.map((a) => a.activityKey));

  return (
    <section className={styles.roadmapCard} aria-label="خريطة جلسات البرنامج">
      <div className={styles.sectionHead}>
        <div>
          <h2 className={styles.sectionTitle}>خريطة جلساتك التدريبية</h2>
          <p className={styles.sectionSub}>
            {isF ? "تابعي إنجازكِ جلسة بجلسة للوصول إلى ذروة التحوّل" : "تابع إنجازك جلسة بجلسة للوصول إلى ذروة التحوّل"}
          </p>
        </div>
        <Link href="/online/workout" className="mo-primary">
          {isF ? "ابدئي جلسة اليوم ←" : "ابدأ جلسة اليوم ←"}
        </Link>
      </div>
      <ol className={styles.roadmapList}>
        {portal.program.sessions.map((session, idx) => {
          const isDone = doneKeys.has(session.key);
          const isStarted = !isDone && startedKeys.has(session.key);
          return (
            <li
              key={session.key}
              className={
                isDone ? styles.sessionDone : isStarted ? styles.sessionActive : styles.sessionIdle
              }
            >
              <span className={styles.sessionIndex} dir="ltr">{idx + 1}</span>
              <div className={styles.sessionCopy}>
                <strong>{session.title}</strong>
                <span>{session.minutes} {t.minute}</span>
              </div>
              <span className={styles.sessionStatus}>
                {isDone ? "مكتملة ✓" : isStarted ? "قيد التمرين" : "قادمة"}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function WeightHistoryPanel({
  rows,
  isF,
  calories,
  proteinGrams,
  waterLiters,
}: {
  readonly rows: readonly WeightPoint[];
  readonly isF: boolean;
  readonly calories: number;
  readonly proteinGrams: number;
  readonly waterLiters: string;
}) {
  if (rows.length > 0) {
    return (
      <section className={styles.panelCard}>
        <h2 className={styles.sectionTitle}>{t.history}</h2>
        <ol className={styles.historyList}>
          {[...rows].reverse().map(({ day, kg }) => (
            <li key={day} className={styles.historyItem}>
              <time dir="ltr">{day}</time>
              <strong dir="ltr">{kg} kg</strong>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  return (
    <section className={styles.panelCard}>
      <span className={styles.blueprintBadge}>خطة التحوّل المعايَرة لملفك</span>
      <h2 className={styles.sectionTitle}>
        {isF ? "ابدئي رسم منحنى تحوّلكِ اليوم" : "ابدأ رسم منحنى تحوّلك اليوم"}
      </h2>
      <p className={styles.sectionSub}>
        {isF
          ? "بمجرد تسجيل وزن البداية في النموذج المجاور، يبدأ التوأم الرقمي بتتبع نزول الدهون أو شدّ القوام أسبوعًا بأسبوع."
          : "بمجرد تسجيل وزن البداية في النموذج المجاور، يبدأ التوأم الرقمي بتتبع تطورك أسبوعًا بأسبوع."}
      </p>
      <div className={styles.targetChips}>
        <div>
          <span>السعرات المستهدفة</span>
          <strong dir="ltr">{calories.toLocaleString("en-US")} kcal</strong>
        </div>
        <div>
          <span>البروتين اليومي</span>
          <strong>{proteinGrams} جم</strong>
        </div>
        <div>
          <span>الماء اليومي</span>
          <strong>{waterLiters} لتر</strong>
        </div>
      </div>
    </section>
  );
}

function LuxuryWeightForm({
  hasHistory,
  isF,
  defaultWeight,
}: {
  readonly hasHistory: boolean;
  readonly isF: boolean;
  readonly defaultWeight: number;
}) {
  return (
    <section className={styles.panelCard}>
      <h2 className={styles.sectionTitle}>سجّل قياس اليوم</h2>
      <p className={styles.sectionSub}>
        {isF
          ? "أفضل وقت للقياس هو الصباح قبل الأكل لتتبّع أدق لتقدّمكِ."
          : "أفضل وقت للقياس هو الصباح قبل الأكل لتتبّع أدق لتقدّمك."}
      </p>
      <form className="mo-form" action={recordWeight}>
        <label className={styles.weightField}>
          <span>الوزن بالكيلوغرام</span>
          <div className={styles.inputRow}>
            <input
              name="kg"
              inputMode="decimal"
              placeholder={`مثال: ${String(defaultWeight)}`}
              aria-label="الوزن بالكيلوغرام"
              dir="ltr"
              required
            />
            <span className={styles.unitTag}>كجم</span>
          </div>
          <small className={styles.rangeHint}>
            المدى المسموح: {MEASURE_RANGE.minKg} – {MEASURE_RANGE.maxKg} كجم
          </small>
        </label>
        {!hasHistory && (
          <label className="mo-tick">
            <input type="checkbox" name="consent" value="yes" required />
            {t.weightConsent}
          </label>
        )}
        <button className="mo-primary">حفظ قياس اليوم وتحديث المنحنى ←</button>
      </form>
    </section>
  );
}

function resolveCurrentDay(grantedAt: Date | null, totalDays: number): number {
  if (!grantedAt) return 1;
  const elapsed = Math.max(1, Math.floor((Date.now() - grantedAt.getTime()) / MS_PER_DAY) + 1);
  return Math.min(totalDays, elapsed);
}

function resolveWeightChange(rows: readonly WeightPoint[]): number | null {
  const firstKg = rows[0]?.kg;
  const recentKg = rows.at(-1)?.kg;
  return firstKg !== undefined && recentKg !== undefined && rows.length >= 2 ? recentKg - firstKg : null;
}

function computeProgressSummary(portal: Portal, rows: readonly WeightPoint[]) {
  const gender: OnlineGender = portal.meta.gender ?? "male";
  const gSpec = GENDER_SPECS[gender];
  const recentKg = rows.at(-1)?.kg;
  const totalDays = Math.max(1, portal.enrollment.offer.accessDays);
  const nutrition = computeAdaptiveNutrition({
    gender,
    femaleStage: portal.meta.femaleStage ?? "standard",
    ageBracket: portal.meta.ageBracket ?? "18_30",
    dailyActivity: portal.meta.dailyActivity ?? "moderate",
    goalId: portal.answers.goal === "بناء العضل" ? "muscle" : "fat_loss",
    weightKg: recentKg ?? gSpec.defaultWeightKg,
    daysPerWeek: DEFAULT_DAYS_PER_WEEK,
  });
  return {
    isF: gender === "female",
    defaultWeight: gSpec.defaultWeightKg,
    recentKg,
    change: resolveWeightChange(rows),
    completed: portal.activity.filter((item) => item.completedAt !== null).length,
    totalDays,
    currentDay: resolveCurrentDay(portal.enrollment.grantedAt, totalDays),
    nutrition,
  };
}

/**
 * قمرة الإنجاز والتقدّم البيومتري الفاخرة (`/online/week`):
 * تجمع مؤشرات الرحلة، خريطة الجلسات، منحنى الوزن، وملخص الأهداف اليومية بلا أي فراغ بصري.
 */
export async function ProgressCockpit({ portal }: { readonly portal: Portal }) {
  const rows = await readMeasurements(portal.enrollment.orderId);
  const s = computeProgressSummary(portal, rows);

  return (
    <div className={styles.wrap}>
      <header className={styles.heroHead}>
        <span className={styles.kicker}>لوحة الإنجاز والتحوّل — YALLA START PROGRESS</span>
        <h1 className={styles.heading}>{s.isF ? "تقدّمكِ وإنجازاتكِ" : "تقدّمك وإنجازاتك"}</h1>
      </header>
      <ProgressStatsStrip
        completed={s.completed}
        totalSessions={portal.program.sessions.length}
        currentDay={s.currentDay}
        totalDays={s.totalDays}
        recentKg={s.recentKg}
        change={s.change}
        isF={s.isF}
      />
      <SessionsRoadmap portal={portal} isF={s.isF} />
      {rows.length >= 2 && <WeightTrendChart points={rows} />}
      <div className={styles.bottomGrid}>
        <WeightHistoryPanel
          rows={rows}
          isF={s.isF}
          calories={s.nutrition.calories}
          proteinGrams={s.nutrition.proteinGrams}
          waterLiters={s.nutrition.waterLiters}
        />
        <LuxuryWeightForm hasHistory={rows.length > 0} isF={s.isF} defaultWeight={s.defaultWeight} />
      </div>
    </div>
  );
}
