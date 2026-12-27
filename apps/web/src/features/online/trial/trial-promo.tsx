import Link from "next/link";
import { YALLA_TRIAL_PATH } from "@/config/routes";
import { trialDaysText, trialText as t } from "@/i18n/dictionaries/trial-ar";
import { fill } from "@/i18n/fill";
import { shownTrialTerms, trialProgram } from "@/server/online/trial/settings";
import { Card } from "../frame";

/** دعوة التجربة في صفحة يلا ستارت الأولى. مطفأة: لا شيء. */
export async function TrialPromo() {
  const terms = await shownTrialTerms();
  if (terms === null || (await trialProgram()) === null) return null;
  return (
    <Card title={fill(t.title, { days: trialDaysText(terms.days) })}>
      <p>{t.promoBody}</p>
      <div className="mo-actions">
        <Link className="mo-primary" href={YALLA_TRIAL_PATH}>
          {t.promoAction}
        </Link>
      </div>
    </Card>
  );
}
