import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isTrialOpen } from "@masar/domain";
import { YALLA_TRIAL_PATH } from "@/config/routes";
import { Activation } from "@/features/online/activation";
import { Card, OnlineFrame } from "@/features/online/frame";
import { SurveyScreen } from "@/features/online/survey";
import { TrialDashboard, TrialEnded } from "@/features/online/trial/trial-dashboard";
import { TrialForm } from "@/features/online/trial/trial-form";
import { TrialNoticeLine } from "@/features/online/trial/trial-notice";
import { TrialWorkout } from "@/features/online/trial/trial-workout";
import { trialText as t } from "@/i18n/dictionaries/trial-ar";
import { getSiteContent } from "@/server/content/site-content";
import { currentEnrollment } from "@/server/online/auth";
import { resolveVisitorGender } from "@/server/online/gender";
import { liveYallaLegalPages } from "@/server/online/legal";
import { applyTrialAnswers, openTrial, saveTrialSurvey } from "@/server/online/trial/actions";
import { readTrial, readTrialSets, requireTrialTraining } from "@/server/online/trial/portal";
import { currentTrial, requireOpenTrial } from "@/server/online/trial/session";
import { shownTrialTerms, trialProgram, trialServicesReady } from "@/server/online/trial/settings";
import type { TrialTerms } from "@/server/online/trial/terms";
import "../../[[...screen]]/online.css";
import "../../[[...screen]]/landing.css";
import "../../[[...screen]]/online-mobile-native.css";
import "../../[[...screen]]/member-shell.css";
import "../../[[...screen]]/yalla-pages.css";

type Params = PageProps<"/[locale]/online/trial/[[...step]]">;

const SURVEY_ROUTE = {
  base: `${YALLA_TRIAL_PATH}/survey`,
  save: saveTrialSurvey,
  apply: applyTrialAnswers,
} as const;

/** مسارات ‎/online/*‎ حساسة: بلا فهرسة ولا وسوم إعلان ولا تخزين (`sensitive-paths.ts`). */
export async function generateMetadata(): Promise<Metadata> {
  const robots = { index: false, follow: false };
  return (await shownTrialTerms()) === null ? { robots } : { title: t.heading, robots };
}

/** صفحة التجربة: النموذج لمن لا جلسة له، ثم تمارينها، ثم صفحة نهايتها. */
async function home(terms: TrialTerms) {
  const trial = await currentTrial();
  if (trial === null) {
    const offered = await trialProgram();
    const { sessions = [], meals = [] } = offered?.program ?? {};
    return (
      <TrialForm
        terms={terms}
        sessions={Math.min(sessions.length, terms.days)}
        hasMeals={meals.length > 0}
        available={offered !== null && trialServicesReady()}
      />
    );
  }
  return isTrialOpen(trial, new Date()) ? (
    <TrialDashboard portal={readTrial({ trial, terms })} />
  ) : (
    <TrialEnded email={trial.email} offers={trial.offersConsentedAt !== null} />
  );
}

function openCard() {
  return (
    <div className="mo-narrow">
      <Card level={1} title={t.openTitle}>
        <p>{t.openBody}</p>
        <Activation
          label={t.open}
          join={null}
          action={openTrial}
          retry={{ href: YALLA_TRIAL_PATH, label: t.openRetry }}
        >
          <label className="mo-tick">
            <input type="checkbox" name="offers" value="yes" />
            {t.offersConsent}
          </label>
        </Activation>
      </Card>
    </div>
  );
}

async function survey(step: string | undefined, fromReview: boolean) {
  const { id, profile, profileRevision, offer } = (await requireOpenTrial()).trial;
  const subject = { id, profile, profileRevision, content: offer.content };
  return (
    <SurveyScreen step={step} fromReview={fromReview} subject={subject} route={SURVEY_ROUTE} />
  );
}

async function workout() {
  const portal = await requireTrialTraining();
  return (
    <TrialWorkout
      portal={portal}
      loggedSets={await readTrialSets(portal.trial.id, portal.active.key)}
    />
  );
}

function view(steps: readonly string[], terms: TrialTerms, fromReview: boolean) {
  const [screen, step] = steps;
  if (screen === undefined) return home(terms);
  if (screen === "survey") return survey(step, fromReview);
  if (step !== undefined) notFound();
  if (screen === "open") return openCard();
  return screen === "workout" ? workout() : notFound();
}

const MAX_STEPS = 2;

export default async function TrialPage({ params, searchParams }: Params) {
  const [{ locale, step: steps = [] }, search] = await Promise.all([params, searchParams]);
  const terms = (await shownTrialTerms()) ?? notFound();
  if (steps.length > MAX_STEPS) notFound();
  if (locale !== "ar") redirect(`/ar${[YALLA_TRIAL_PATH, ...steps].join("/")}`);
  // من له اشتراك مفتوح في هذا المتصفح لا تعنيه التجربة
  if ((await currentEnrollment()) !== null) redirect("/online/today");
  const content = await view(steps, terms, search.from === "review");
  const { settings } = await getSiteContent("ar");
  return (
    <OnlineFrame
      preview={false}
      screen={steps[0] === "survey" ? "survey" : "trial"}
      member={false}
      gender={await resolveVisitorGender(search)}
      legalPages={liveYallaLegalPages(settings)}
    >
      <TrialNoticeLine value={search.notice} />
      {content}
    </OnlineFrame>
  );
}
