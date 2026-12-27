import { online } from "@/i18n/dictionaries/online-ar";
import { trialDaysText, trialSessionsText, trialText as t } from "@/i18n/dictionaries/trial-ar";
import { fill } from "@/i18n/fill";
import { requestTrial } from "@/server/online/trial/actions";
import type { TrialTerms } from "@/server/online/trial/terms";
import { Card } from "../frame";
import { EMAIL_LENGTH_MAX } from "../model";
import { PlansLink } from "./plans-link";

/** نموذج طلب الرابط. `available`: البريد ومفتاح البيانات مضبوطان والبرنامج معروض، وإلا لا نموذج ولا وعد. */
export function TrialForm({
  terms,
  sessions,
  hasMeals,
  available,
}: {
  readonly terms: TrialTerms;
  readonly sessions: number;
  readonly hasMeals: boolean;
  readonly available: boolean;
}) {
  return (
    <div className="mo-narrow">
      <Card level={1} title={fill(t.title, { days: trialDaysText(terms.days) })}>
        {available ? (
          <>
            <p>{t.intro}</p>
            <ul className="mo-list">
              <li>{fill(t.includes, { sessions: trialSessionsText(sessions) })}</li>
              {terms.mealsOpen && hasMeals && <li>{t.includesMeals}</li>}
              <li>{t.once}</li>
              <li>{t.mails}</li>
            </ul>
            <form action={requestTrial} className="mo-form">
              <label>
                {online.email}
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  maxLength={EMAIL_LENGTH_MAX}
                  required
                />
              </label>
              <label className="mo-tick">
                <input type="checkbox" name="adult" value="yes" required />
                {online.age}
              </label>
              <label className="mo-tick">
                <input type="checkbox" name="offers" value="yes" />
                {t.offersConsent}
              </label>
              <button className="mo-primary">{t.request}</button>
            </form>
          </>
        ) : (
          <p role="status">{t.unavailable}</p>
        )}
        <PlansLink />
      </Card>
    </div>
  );
}
