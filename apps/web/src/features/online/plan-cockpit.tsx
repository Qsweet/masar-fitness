import { buildShoppingList } from "@masar/domain";
import Link from "next/link";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { foodText } from "@/i18n/dictionaries/online-food-ar";
import type { EngagementSnapshot } from "@/server/online/engagement";
import { HydrationTracker } from "./hydration-tracker";
import { MealPlan } from "./meal-plan";
import type { Portal } from "./member";
import { chooseMeals, trainingNeedsReview } from "./model";
import { resolveAdaptiveMemberGoals } from "./online-display";
import { ShoppingAndCoachPanel } from "./shopping-and-coach";
import styles from "./plan-cockpit.module.css";

const WEEK_DAYS = ["السبت", "الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"] as const;

function PlanKpiStrip({
  calories,
  proteinGrams,
  waterCups,
  waterLiters,
  daysCount,
  trainingTime,
}: {
  readonly calories: number;
  readonly proteinGrams: number;
  readonly waterCups: number;
  readonly waterLiters: string;
  readonly daysCount: number;
  readonly trainingTime: string | undefined;
}) {
  return (
    <div className={styles.kpiGrid}>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>السعرات اليومية</span>
        <strong className={styles.kpiVal} dir="ltr">{calories.toLocaleString("en-US")} kcal</strong>
        <span className={styles.kpiSub}>معايَرة لهدفك ووزنك</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>هدف البروتين اليومي</span>
        <strong className={styles.kpiVal}>{proteinGrams} جم</strong>
        <span className={styles.kpiSub}>موزّعة على 3 وجبات</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>هدف الترطيب والماء</span>
        <strong className={styles.kpiVal}>{waterCups} أكواب</strong>
        <span className={styles.kpiSub}>≈ {waterLiters} لتر يوميًا</span>
      </div>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>إيقاعك الأسبوعي</span>
        <strong className={styles.kpiVal}>{daysCount > 0 ? `${String(daysCount)} أيام` : "مرن"}</strong>
        <span className={styles.kpiSub}>
          {trainingTime ? `الوقت المفضّل: ${trainingTime}` : "اختر وقتك من التخصيص"}
        </span>
      </div>
    </div>
  );
}

function WeeklyRhythmCard({
  portal,
  days,
  trainingTime,
  isF,
}: {
  readonly portal: Portal;
  readonly days: readonly string[];
  readonly trainingTime: string | undefined;
  readonly isF: boolean;
}) {
  const activeSet = new Set(days);
  const blocked = trainingNeedsReview(portal.answers);
  const nextSession = portal.active;

  return (
    <section className={styles.panelCard} aria-label="الجدول التدريبي الأسبوعي">
      <div className={styles.panelHead}>
        <div>
          <h2 className={styles.panelTitle}>{isF ? "إيقاع تمارينكِ الأسبوعي" : "إيقاع تمارينك الأسبوعي"}</h2>
          <p className={styles.panelSub}>
            {trainingTime ? `الوقت المفضّل للتمرين: ${trainingTime}` : "جدول مرن يتكيّف مع يومك"}
          </p>
        </div>
        {nextSession && (
          <span className={styles.sessionChip}>{nextSession.minutes} {t.minute}</span>
        )}
      </div>

      <div className={styles.weekStrip} aria-label="أيام الأسبوع">
        {WEEK_DAYS.map((day) => {
          const shortMatch = days.some((d) => day.includes(d) || d.includes(day.replace("ال", "")));
          const isActive = activeSet.has(day) || shortMatch;
          return (
            <span
              key={day}
              className={isActive ? styles.dayActive : styles.dayRest}
            >
              {day.replace("ال", "")}
            </span>
          );
        })}
      </div>

      {blocked ? (
        <p className={styles.blockedNote}>{t.blockedTraining}</p>
      ) : (
        <div className={styles.nextBox}>
          <div>
            <span className={styles.nextLabel}>{isF ? "جلستكِ القادمة" : "جلستك القادمة"}</span>
            <strong className={styles.nextTitle}>
              {nextSession ? nextSession.title : "أتممت جميع جلسات هذا الأسبوع ✓"}
            </strong>
          </div>
          <Link href="/online/workout" className="mo-primary">
            {isF ? "ابدئي التمرين ←" : "ابدأ التمرين ←"}
          </Link>
        </div>
      )}
    </section>
  );
}

function DailyMealsPanel({
  ready,
  foods,
  answers,
  alternate,
  calories,
  proteinGrams,
  isF,
}: {
  readonly ready: boolean;
  readonly foods: ReturnType<typeof chooseMeals>;
  readonly answers: Portal["answers"];
  readonly alternate: boolean;
  readonly calories: number;
  readonly proteinGrams: number;
  readonly isF: boolean;
}) {
  return (
    <section className={styles.panelCard} aria-label={foodText.mealsTitle}>
      <div className={styles.panelHead}>
        <div>
          <h2 className={styles.panelTitle}>{foodText.mealsTitle}</h2>
          <p className={styles.panelSub}>
            {isF
              ? "وجبات من مطبخكِ السعودي محسوبة السعرات والبروتين لهدفكِ"
              : "وجبات من مطبخك السعودي محسوبة السعرات والبروتين لهدفك"}
          </p>
        </div>
        {ready && foods.length > 0 && (
          <Link
            className={styles.swapPill}
            href={alternate ? "/online/plan" : "/online/plan?alternate=1"}
          >
            {alternate ? "العودة للوجبات الأساسية ↻" : "تبديل قائمة الوجبات ↻"}
          </Link>
        )}
      </div>
      {!ready ? (
        <div className={styles.emptyCallout}>
          <p>{t.profileIntro}</p>
          <Link className="mo-primary" href="/online/survey">
            {isF ? "خصّصي وجباتكِ الآن (دقيقتان) ←" : "خصّص وجباتك الآن (دقيقتان) ←"}
          </Link>
        </div>
      ) : foods.length === 0 ? (
        <p role="status" className={styles.blockedNote}>{t.blockedFood}</p>
      ) : (
        <MealPlan
          choices={foods}
          answers={answers}
          alternate={alternate}
          dailyCalories={calories}
          dailyProtein={proteinGrams}
          hideToggle
        />
      )}
    </section>
  );
}

/**
 * قمرة «خطتي والمدرب» الفاخرة (`/online/plan`):
 * تخطيط تنفيذي متوازن بلا أي فراغات بصرية: شريط الماكروز، وجبات يومك بمكونات واضحة،
 * إيقاع الأسبوع البصري، الترطيب الفوري، قائمة المقاضي الذكية، واستشارة المدرب المختص.
 */
export function PlanCockpit({ portal, alternate, engagement }: {
  readonly portal: Portal; readonly alternate: boolean; readonly engagement: EngagementSnapshot;
}) {
  const { enrollment, answers, program } = portal;
  const nutrition = resolveAdaptiveMemberGoals({
    ...portal.meta,
    surveyGoal: answers.goal,
    programWaterCups: program.goals?.waterCups,
    programProteinGrams: program.goals?.proteinGrams,
  });
  const isF = nutrition.gender === "female";
  const ready = enrollment.surveyCompletedAt !== null;
  const foods = ready ? chooseMeals(program.meals, answers, alternate) : [];
  const shoppingItems = buildShoppingList(foods.flatMap((c) => (c.meal ? [c.meal] : [])));
  const days = Array.isArray(answers.days) ? answers.days : [];
  const trainingTime = typeof answers.training === "string" ? answers.training : undefined;

  return (
    <div className={styles.wrap}>
      <header className={styles.heroHead}>
        <div>
          <span className={styles.kicker}>YALLA START · الخطة الغذائية والتدريبية المخصّصة</span>
          <h1 className={styles.heading}>{isF ? "خطتكِ اليومية والمدرب" : "خطتك اليومية والمدرب"}</h1>
        </div>
        <div className={styles.headActions}>
          <Link href="/online/survey" className="mo-secondary">
            {ready ? "تعديل التفضيلات والوجبات" : t.personalize}
          </Link>
        </div>
      </header>
      <PlanKpiStrip calories={nutrition.calories} proteinGrams={nutrition.proteinGrams} waterCups={nutrition.waterCups} waterLiters={nutrition.waterLiters} daysCount={days.length} trainingTime={trainingTime} />
      <div className={styles.mainSplit}>
        <DailyMealsPanel ready={ready} foods={foods} answers={answers} alternate={alternate} calories={nutrition.calories} proteinGrams={nutrition.proteinGrams} isF={isF} />
        <div className={styles.sideCol}>
          <WeeklyRhythmCard portal={portal} days={days} trainingTime={trainingTime} isF={isF} />
          <HydrationTracker initialWater={engagement.hydration.waterCups} initialProtein={engagement.hydration.proteinGrams} waterGoal={nutrition.waterCups} proteinGoal={nutrition.proteinGrams} />
        </div>
      </div>
      <ShoppingAndCoachPanel shoppingItems={shoppingItems} cases={engagement.cases} />
    </div>
  );
}
