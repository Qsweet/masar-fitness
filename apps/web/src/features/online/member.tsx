import { buildDailyCoachingBrief, buildShoppingList } from "@masar/domain";
import Link from "next/link";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { foodText } from "@/i18n/dictionaries/online-food-ar";
import type { EngagementSnapshot } from "@/server/online/engagement";
import type { MemberPerkSpotlight } from "@/server/online/member-perks";
import { type readPortal } from "@/server/online/portal";
import { activityAction } from "@/server/online/portal-actions";
import type { DigitalTwinSnapshot, LoggedSetSummary } from "@/server/online/twin";
import { DigitalTwinHud } from "./digital-twin-hud";
import { Card } from "./frame";
import { GamificationBar } from "./gamification-bar";
import { HydrationTracker } from "./hydration-tracker";
import { MealPlan } from "./meal-plan";
import { MemberWelcomeBar } from "./member-welcome-bar";
import { chooseMeals, trainingNeedsReview } from "./model";
import { NextActionHero } from "./next-action-hero";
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

function buildTodayBrief(
  portal: Portal,
  twin: DigitalTwinSnapshot,
  engagement: EngagementSnapshot,
  started: boolean,
  completed: number,
) {
  return buildDailyCoachingBrief({
    metrics: twin.metrics,
    hasSurvey: portal.enrollment.surveyCompletedAt !== null,
    hasReadiness: twin.hasTodayCheckIn,
    hasLoggedWorkoutToday: twin.todaySetsCount > 0 || started,
    hasHydrationToday: engagement.hydration.waterCups > 0 || engagement.hydration.proteinGrams > 0,
    completedSessions: completed,
    totalSessions: portal.program.sessions.length,
  });
}

export function Today({ portal, preview, twin, engagement, perks = [] }: {
  portal: Portal; preview: boolean; twin: DigitalTwinSnapshot; engagement: EngagementSnapshot; perks?: readonly MemberPerkSpotlight[];
}) {
  const { active, activity, answers } = portal;
  const nutrition = resolveMemberNutrition(portal);
  const blocked = trainingNeedsReview(answers);
  const started = active !== undefined && activity.some((row) => row.activityKey === active.key);
  const completed = activity.filter((entry) => entry.completedAt !== null).length;
  const brief = buildTodayBrief(portal, twin, engagement, started, completed);
  return (
    <>
      <MemberWelcomeBar portal={portal} gender={nutrition.gender} />
      <NextActionHero portal={portal} twin={twin} engagement={engagement} brief={brief} blocked={blocked} started={started} completed={completed} />
      <GamificationBar snapshot={engagement} gender={nutrition.gender} waterGoal={nutrition.waterCups} proteinGoal={nutrition.proteinGrams} />
      <DigitalTwinHud snapshot={twin} rank={engagement.gamification.rank} gender={nutrition.gender} activeSessionKey={active?.key} activeSessionTitle={active?.title} activeSessionImageUrl={active?.imageUrl} />
      <PerkSpotlightModal gender={nutrition.gender} perks={perks} completedSessions={completed} streakDays={engagement.gamification.streakDays} />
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
      <Link className="mo-link" href="/online/today">
        → العودة إلى شاشة اليوم
      </Link>
      {isFirstSession && (
        <Card title="الجلسة الأولى (قبل التدريب): تقييم الجسم والشكل والعضلات">
          <p className="mo-meta">
            نبدأ دائماً بتقييم قوامك وتناسق عضلاتك بالكاميرا مع توجيه صوتي حي (أمامي وجانبي) لتحديد
            أولوياتك العضلية وخط الأساس قبل أول تمرين — 100% محلياً على جهازك.
          </p>
          <div className="mo-actions">
            <Link className="mo-primary" href="/online/scan">
              ابدأ تقييم الجسم والشكل الآن ←
            </Link>
          </div>
        </Card>
      )}
      <Card title={`تمرين اليوم: ${active.title} (${String(active.minutes)} ${t.minute})`}>
        <p className="mo-meta">
          اضغط «ابدأ تمرين اليوم الآن» لفتح مسجّل الجولات بيد واحدة ومؤقّت الراحة التلقائي.
        </p>
        <ol className="mo-workout-list">
          {active.blocks.map((block, index) => (
            <li key={`${String(index)}-${block.title}`}>
              <strong>{block.title}</strong>
              <p>{block.detail}</p>
            </li>
          ))}
        </ol>
        <form action={activityAction}>
          <input type="hidden" name="key" value={active.key} />
          <input type="hidden" name="mode" value="start" />
          <button className="mo-primary">ابدأ تمرين اليوم الآن</button>
        </form>
      </Card>
    </div>
  );
}

function WorkoutCompletedScreen({ completedCount, totalCount }: {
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
    return <WorkoutCompletedScreen completedCount={doneCount} totalCount={program.sessions.length} />;
  }
  if (!activity.some((row) => row.activityKey === active.key)) {
    const isFirstSession = activity.every((row) => row.completedAt === null);
    return <WorkoutPreviewStart active={active} isFirstSession={isFirstSession} />;
  }
  return (
    <div className="mo-stack">
      <Link className="mo-link" href="/online/today">
        → العودة إلى شاشة اليوم
      </Link>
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
      <Card title={`${t.todayLabel} · ${String(active.minutes)} ${t.minute}`}>
        <ol className="mo-workout-list">
          {active.blocks.map((block, index) => (
            <li key={`${String(index)}-${block.title}`}>
              <strong>{block.title}</strong>
              <p>{block.detail}</p>
            </li>
          ))}
        </ol>
        <form action={activityAction}>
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
            <p className="mo-meta">اختر أيام التمرين المفضّلة من الاستبيان لجدولة أسبوعك تلقائيًا.</p>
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
