import { buildShoppingList } from "@masar/domain";
import Link from "next/link";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { foodText } from "@/i18n/dictionaries/online-food-ar";
import type { EngagementSnapshot } from "@/server/online/engagement";
import type { MemberPerkSpotlight } from "@/server/online/member-perks";
import { type readPortal } from "@/server/online/portal";
import { activityAction } from "@/server/online/portal-actions";
import type { LoggedSetSummary } from "@/server/online/twin";
import { BentoTodayDashboard } from "./bento-today-dashboard";
import { countCompletedSessions } from "./dashboard-progress";
import { Card } from "./frame";
import { HydrationTracker } from "./hydration-tracker";
import { MealPlan } from "./meal-plan";
import { chooseMeals, trainingNeedsReview } from "./model";
import { resolveAdaptiveMemberGoals } from "./online-display";
import { PerkSpotlightModal } from "./perk-spotlight-modal";
import { ShoppingAndCoachPanel } from "./shopping-and-coach";
import { WorkoutPlayer } from "./workout-player";

export type Portal = Awaited<ReturnType<typeof readPortal>>;

function resolveMemberNutrition(portal: Portal) {
  return resolveAdaptiveMemberGoals({
    ...portal.meta,
    surveyGoal: portal.answers.goal,
    programWaterCups: portal.program.goals?.waterCups,
    programProteinGrams: portal.program.goals?.proteinGrams,
  });
}

export function Today({
  portal,
  preview,
  weights,
  engagement,
  perks = [],
}: {
  portal: Portal;
  preview: boolean;
  weights: readonly number[];
  engagement: EngagementSnapshot;
  perks?: readonly MemberPerkSpotlight[];
}) {
  const { active, activity } = portal;
  const nutrition = resolveMemberNutrition(portal);
  const started = active !== undefined && activity.some((row) => row.activityKey === active.key);
  const completed = countCompletedSessions(portal.program.sessions, activity);
  const isDayOne = completed === 0;
  return (
    <>
      <BentoTodayDashboard
        weights={weights}
        nutrition={nutrition}
        portal={portal}
        engagement={engagement}
        started={started}
        completed={completed}
      />
      {!isDayOne && (
        <PerkSpotlightModal
          gender={nutrition.gender}
          perks={perks}
          completedSessions={completed}
          streakDays={engagement.gamification.streakDays}
        />
      )}
      {preview && <p className="mo-meta">{t.demoWorkout}</p>}
    </>
  );
}

function WorkoutPreviewStart({
  active,
  isFirstSession,
}: {
  readonly active: NonNullable<Portal["active"]>;
  readonly isFirstSession: boolean;
}) {
  return (
    <div className="mo-stack">
      <header className="mo-section-banner">
        <span>{active.minutes} دقيقة · تمرين اليوم</span>
        <h1>{active.title}</h1>
      </header>
      <Card title="مراحل التمرين">
        <p className="mo-meta">عند بدء التمرين يمكنك تسجيل الجولات وضبط مؤقّت الراحة.</p>
        <ol className="mo-workout-list">
          {active.blocks.map((block, index) => (
            <li key={`${String(index)}-${block.title}`}>
              <strong>{block.title}</strong>
              <p>{block.detail}</p>
            </li>
          ))}
        </ol>
        <div className="mo-actions">
          <form action={activityAction}>
            <input type="hidden" name="key" value={active.key} />
            <input type="hidden" name="mode" value="start" />
            <button className="mo-primary">ابدأ تمرين اليوم الآن</button>
          </form>
          {isFirstSession && (
            <Link className="mo-secondary" href="/online/scan">
              تقييم القوام بالكاميرا أولاً (اختياري · دقيقتان)
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}

function WorkoutCompletedScreen({
  completedCount,
  totalCount,
}: {
  readonly completedCount: number;
  readonly totalCount: number;
}) {
  return (
    <div className="mo-narrow">
      <Card title="أحسنت! أتممت جلسات الأسبوع بنجاح">
        <p>
          أنجزت <strong>{completedCount}</strong> من <strong>{totalCount}</strong> جلسات تدريبية —
          اليوم يوم استشفاء ونمو عضلي. ركّز على شرب الماء، هدف البروتين، ونوم 7–8 ساعات.
        </p>
        <div className="mo-actions">
          <Link className="mo-primary" href="/online/plan">
            متابعة التغذية والماء
          </Link>
          <Link className="mo-secondary" href="/online/today">
            العودة لشاشة اليوم
          </Link>
        </div>
      </Card>
    </div>
  );
}

function HealthReviewScreen() {
  return (
    <div className="mo-narrow">
      <Card title="مراجعة السلامة الصحية أولاً">
        <p>
          بناءً على إجاباتك الصحية، نوصي باستشارة مختص طبي قبل البدء بالتمارين — ويمكنك متابعة خطة
          التغذية والماء والاتصال بالمدرب من شاشة اليوم.
        </p>
        <Link className="mo-primary" href="/online/today">
          العودة إلى شاشة اليوم
        </Link>
      </Card>
    </div>
  );
}

export function Workout({
  portal,
  loggedSets,
}: {
  portal: Portal;
  loggedSets: readonly LoggedSetSummary[];
}) {
  const { active, activity, answers, program } = portal;
  if (trainingNeedsReview(answers)) return <HealthReviewScreen />;
  if (!active) {
    const doneCount = activity.filter((row) => row.completedAt !== null).length;
    return (
      <WorkoutCompletedScreen completedCount={doneCount} totalCount={program.sessions.length} />
    );
  }
  if (!activity.some((row) => row.activityKey === active.key)) {
    const isFirstSession = activity.every((row) => row.completedAt === null);
    return <WorkoutPreviewStart active={active} isFirstSession={isFirstSession} />;
  }
  return (
    <div className="mo-stack">
      <WorkoutPlayer
        title={active.title}
        activityKey={active.key}
        loggedSets={loggedSets}
        blockTitles={active.blocks.map((b) => b.title)}
        imageUrl={active.imageUrl}
        customBio={active.biomechanics}
        gender={portal.meta.gender ?? "male"}
        femaleStage={portal.meta.femaleStage ?? "standard"}
        posturePriority={
          portal.meta.bodyScanLatest?.topPriorityAr ?? portal.meta.bodyScanBaseline?.topPriorityAr
        }
      />
      <Card>
        <form action={activityAction} className="mo-actions">
          <input type="hidden" name="key" value={active.key} />
          <input type="hidden" name="mode" value="finish" />
          <button className="mo-primary">{t.finish}</button>
        </form>
      </Card>
    </div>
  );
}

export function Plan({
  portal,
  alternate,
  engagement,
}: {
  portal: Portal;
  alternate: boolean;
  engagement: EngagementSnapshot;
}) {
  const { enrollment, answers, program } = portal;
  const nutrition = resolveMemberNutrition(portal);
  const ready = enrollment.surveyCompletedAt !== null;
  const foods = ready ? chooseMeals(program.meals, answers, alternate) : [];
  const selectedMeals = foods.flatMap((choice) => (choice.meal ? [choice.meal] : []));
  const shoppingItems = buildShoppingList(selectedMeals);
  const days = Array.isArray(answers.days) ? answers.days : [];
  return (
    <>
      <header className="mo-heading">
        <h1>{t.plan}</h1>
        <p>{t.planIntro}</p>
      </header>
      <HydrationTracker
        initialWater={engagement.hydration.waterCups}
        initialProtein={engagement.hydration.proteinGrams}
        waterGoal={program.goals?.waterCups ?? nutrition.waterCups}
        proteinGoal={program.goals?.proteinGrams ?? nutrition.proteinGrams}
      />
      <div className="mo-grid">
        <Card title={foodText.mealsTitle}>
          {!ready ? (
            <p>{t.profileIntro}</p>
          ) : foods.length === 0 ? (
            <p role="status">{t.blockedFood}</p>
          ) : (
            <MealPlan
              choices={foods}
              answers={answers}
              alternate={alternate}
              dailyCalories={nutrition.calories}
              dailyProtein={nutrition.proteinGrams}
            />
          )}
          <Link className="mo-link" href="/online/survey">
            {ready ? t.edit : t.personalize}
          </Link>
        </Card>
        <TrainingPlan answers={answers} days={days} />
      </div>
      <ShoppingAndCoachPanel shoppingItems={shoppingItems} cases={engagement.cases} />
    </>
  );
}

function TrainingPlan({ answers, days }: { answers: Portal["answers"]; days: string[] }) {
  return (
    <Card title={t.todayLabel}>
      {trainingNeedsReview(answers) ? (
        <p>{t.blockedTraining}</p>
      ) : (
        <>
          {days.length > 0 || typeof answers.training === "string" ? (
            <ul className="mo-pills" aria-label="جدول التمرين الأسبوعي">
              {days.map((day) => (
                <li key={day}>{day}</li>
              ))}
              {typeof answers.training === "string" && <li>الوقت المفضّل: {answers.training}</li>}
            </ul>
          ) : (
            <p className="mo-meta">
              اختر أيام التمرين المفضّلة من الاستبيان لجدولة أسبوعك تلقائيًا.
            </p>
          )}
          <div className="mo-actions">
            <Link className="mo-primary" href="/online/workout">
              فتح تمرين اليوم ←
            </Link>
            <Link className="mo-secondary" href="/online/today">
              {t.today}
            </Link>
          </div>
        </>
      )}
      <SupportLink />
    </Card>
  );
}

export function SupportLink() {
  const support = process.env.ONLINE_SUPPORT_EMAIL;
  return support && /^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(support) ? (
    <a className="mo-link" href={`mailto:${support}`}>
      {t.help}
    </a>
  ) : (
    <Link className="mo-link" href="/#contact">
      {t.help}
    </Link>
  );
}
