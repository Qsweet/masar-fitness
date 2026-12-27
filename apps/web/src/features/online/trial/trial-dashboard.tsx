import Link from "next/link";
import { YALLA_TRIAL_PATH } from "@/config/routes";
import { online } from "@/i18n/dictionaries/online-ar";
import { trialText as t } from "@/i18n/dictionaries/trial-ar";
import { fill } from "@/i18n/fill";
import type { TrialPortal } from "@/server/online/trial/portal";
import { trialEndLabel } from "@/server/online/trial/mail-text";
import { Card } from "../frame";
import { HealthGateCard } from "../health-gate-card";
import { MealPlan } from "../meal-plan";
import { PlansLink } from "./plans-link";
import { TrialData } from "./trial-data";

function TrialSessions({ portal }: { readonly portal: TrialPortal }) {
  const { sessions, active, clearance } = portal;
  const cleared = clearance === "cleared";
  return (
    <Card title={t.sessions}>
      <ol className="mo-list">
        {sessions.map((session) => (
          <li key={session.key}>
            <strong>{session.title}</strong>
            <span>
              {session.minutes} {online.minute}
              {" · "}
              {session.completed ? t.done : session.key === active?.key ? t.next : t.waiting}
            </span>
          </li>
        ))}
      </ol>
      {cleared && active !== undefined && (
        <div className="mo-actions">
          <Link className="mo-primary" href={`${YALLA_TRIAL_PATH}/workout`}>
            {t.start}
          </Link>
        </div>
      )}
      {active === undefined && <p role="status">{t.allDone}</p>}
    </Card>
  );
}

function TrialMeals({ portal }: { readonly portal: TrialPortal }) {
  const { mealsIncluded, hasMeals, clearance, mealsOpen, meals, answers } = portal;
  if (!mealsIncluded || !hasMeals || clearance !== "cleared" || !mealsOpen) return null;
  return (
    <Card title={t.meals}>
      {meals.length > 0 ? (
        <MealPlan choices={meals} answers={answers} alternate={false} hideToggle />
      ) : (
        <p>{t.foodReview}</p>
      )}
    </Card>
  );
}

/** أقصى ما يُسمّى من التمارين المقفلة: برنامج من تسعين تمرينًا لا يملأ الصفحة. */
const LOCKED_NAMED = 6;

/** ما بقي من البرنامج مقفلًا، ومعه رابط الباقات. */
function LockedProgram({ portal }: { readonly portal: TrialPortal }) {
  const tools = portal.mealsIncluded || !portal.hasMeals ? [] : [t.lockedMeals];
  const named = portal.locked.slice(0, LOCKED_NAMED).map(({ title }) => title);
  const rest = portal.locked.length - named.length;
  const more = rest > 0 ? [fill(t.lockedMore, { count: String(rest) })] : [];
  const items = [...named, ...more, ...tools, t.lockedTools];
  return (
    <Card title={t.locked}>
      <ul className="mo-list">
        {items.map((title, index) => (
          <li key={`${String(index)}-${title}`}>
            <strong>{title}</strong>
            <span>{t.lockedState}</span>
          </li>
        ))}
      </ul>
      <PlansLink primary />
    </Card>
  );
}

export function TrialDashboard({ portal }: { readonly portal: TrialPortal }) {
  const { trial, clearance } = portal;
  return (
    <div className="mo-stack">
      <header className="mo-heading">
        <h1>{t.heading}</h1>
        <p>{fill(t.endsAt, { date: trialEndLabel(trial.expiresAt) })}</p>
      </header>
      {clearance !== "cleared" && (
        <HealthGateCard clearance={clearance} surveyPath={`${YALLA_TRIAL_PATH}/survey`} />
      )}
      <TrialSessions portal={portal} />
      <TrialMeals portal={portal} />
      <LockedProgram portal={portal} />
      <Card title={t.subscribe}>
        <p>{fill(t.subscribeBody, { email: trial.email })}</p>
      </Card>
      <TrialData offers={trial.offersConsentedAt !== null} />
    </div>
  );
}

/** بعد النهاية: لا تمرين ولا وجبة ولا إجابة، والحذف متاح. */
export function TrialEnded({
  email,
  offers,
}: {
  readonly email: string;
  readonly offers: boolean;
}) {
  return (
    <div className="mo-stack mo-narrow">
      <Card level={1} title={t.endedTitle}>
        <p>{t.endedBody}</p>
        <PlansLink primary />
      </Card>
      <Card title={t.subscribe}>
        <p>{fill(t.subscribeBody, { email })}</p>
      </Card>
      <TrialData offers={offers} />
    </div>
  );
}
