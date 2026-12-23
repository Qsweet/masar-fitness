import { buildShoppingList } from "@masar/domain";
import Link from "next/link";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { foodText } from "@/i18n/dictionaries/online-food-ar";
import type { EngagementSnapshot } from "@/server/online/engagement";
import { MealPlan } from "./meal-plan";
import type { Portal } from "./member";
import { HealthGateCard } from "./health-gate-card";
import { chooseMeals, foodNeedsReview } from "./model";
import { resolveAdaptiveMemberGoals } from "./online-display";
import { ShoppingAndCoachPanel } from "./shopping-and-coach";
import { cx } from "@/lib/cx";
import styles from "./plan-cockpit.module.css";

function PlanKpiStrip({
  calories,
  proteinGrams,
  waterCups,
  waterLiters,
}: {
  readonly calories: number;
  readonly proteinGrams: number;
  readonly waterCups: number;
  readonly waterLiters: string;
}) {
  return (
    <div className={styles.kpiGrid}>
      <div className={styles.kpiCard}>
        <span className={styles.kpiLabel}>السعرات اليومية</span>
        <strong className={styles.kpiVal} dir="ltr">
          {calories.toLocaleString("en-US")} kcal
        </strong>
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
    </div>
  );
}

function MealsSwapLink({ alternate }: { readonly alternate: boolean }) {
  return (
    <Link
      className={styles.swapPill}
      href={alternate ? "/online/plan" : "/online/plan?alternate=1"}
    >
      {alternate ? "العودة للوجبات الأساسية ↻" : "تبديل قائمة الوجبات ↻"}
    </Link>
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
        {ready && foods.length > 0 && <MealsSwapLink alternate={alternate} />}
      </div>
      {!ready ? (
        <div className={styles.emptyCallout}>
          <p>{t.profileIntro}</p>
          <Link className="mo-primary" href="/online/survey">
            {isF ? "خصّصي وجباتكِ الآن (دقيقتان) ←" : "خصّص وجباتك الآن (دقيقتان) ←"}
          </Link>
        </div>
      ) : foods.length === 0 ? (
        <p role="status" className={styles.blockedNote}>
          {t.blockedFood}
        </p>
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

/** السعرات والوجبات: وصفة شخصية، فلا تظهر إلا بعد اجتياز بوابة السلامة. */
function PlanPrescription({
  portal,
  alternate,
  nutrition,
  foods,
}: {
  readonly portal: Portal;
  readonly alternate: boolean;
  readonly nutrition: ReturnType<typeof resolveAdaptiveMemberGoals>;
  readonly foods: ReturnType<typeof chooseMeals>;
}) {
  return (
    <>
      <PlanKpiStrip
        calories={nutrition.calories}
        proteinGrams={nutrition.proteinGrams}
        waterCups={nutrition.waterCups}
        waterLiters={nutrition.waterLiters}
      />
      <DailyMealsPanel
        ready={portal.enrollment.surveyCompletedAt !== null}
        foods={foods}
        answers={portal.answers}
        alternate={alternate}
        calories={nutrition.calories}
        proteinGrams={nutrition.proteinGrams}
        isF={nutrition.gender === "female"}
      />
    </>
  );
}

/**
 * قمرة «خطتي والمدرب» الفاخرة (`/online/plan`):
 * تخطيط تنفيذي متوازن بلا أي فراغات بصرية: شريط الماكروز، وجبات يومك بمكونات واضحة،
 * إيقاع الأسبوع البصري، الترطيب الفوري، قائمة المقاضي الذكية، واستشارة المدرب المختص.
 */
export function PlanCockpit({
  portal,
  alternate,
  engagement,
}: {
  readonly portal: Portal;
  readonly alternate: boolean;
  readonly engagement: EngagementSnapshot;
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
  const { clearance, mealsOpen } = portal;
  // قائمة المقاضي تصل إلى مكوّن عميل: لا وجبات أصلًا لمن وجباته مغلقة
  const foods = ready && mealsOpen ? chooseMeals(program.meals, answers, alternate) : [];
  const shoppingItems = buildShoppingList(foods.flatMap((c) => (c.meal ? [c.meal] : [])));
  const isCleared = clearance === "cleared";

  return (
    <div className={styles.wrap}>
      <header className={cx("mo-section-banner", styles.heroHead)}>
        <div>
          <span className={styles.kicker}>خطتك اليومية</span>
          <h1 className={styles.heading}>{isF ? "وجباتكِ والمدرب" : "وجباتك والمدرب"}</h1>
        </div>
        <div className={styles.headActions}>
          <Link href="/online/survey" className="mo-secondary">
            {ready ? "تعديل التفضيلات" : t.personalize}
          </Link>
        </div>
      </header>
      {clearance !== "cleared" && <HealthGateCard clearance={clearance} />}
      {mealsOpen && (
        <PlanPrescription
          portal={portal}
          alternate={alternate}
          nutrition={nutrition}
          foods={foods}
        />
      )}
      <ShoppingAndCoachPanel
        shoppingItems={shoppingItems}
        cases={engagement.cases}
        initialChecked={portal.meta.shoppingChecked}
        concierge={{
          gender: portal.meta.gender,
          femaleStage: portal.meta.femaleStage,
          trainingCleared: isCleared,
          foodCleared: mealsOpen && !foodNeedsReview(answers),
        }}
        withheldText={{ training: t.blockedTraining, food: t.blockedFood }}
        showShopping={mealsOpen}
      />
    </div>
  );
}
