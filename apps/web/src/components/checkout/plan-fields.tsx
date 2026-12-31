import type { ReactNode } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import type { CheckoutFormState } from "@/server/checkout/form-state";
import contractStyles from "./contract-fields.module.css";
import { errorText } from "./error-text";
import { errorId, FIELD_IDS } from "./field-ids";
import styles from "./fields.module.css";

/** التقسيط المختار كما رسمه الخادم: عرضه ونسخة شروطه من القراءة نفسها، ولا يمر النص في حالة النموذج. */
export interface PlanFieldsView {
  readonly frequency: string;
  readonly offerKey: string;
  readonly version: string;
  readonly title: string;
  readonly read: string;
  readonly openPage: string;
  readonly href: string;
  readonly body: ReactNode;
  /** «قرأت شروط التقسيط وأوافق عليها (299 ⃁ الآن، ثم …)» */
  readonly consent: string;
  readonly mobile: string;
  readonly mobileHint: string;
}

interface PlanFieldsProps {
  readonly plan: PlanFieldsView;
  readonly state: CheckoutFormState;
  readonly labels: Dictionary["checkout"];
}

/** شروط التقسيط مطوية بعد عنوانها، ثم موافقة باسم المشتري لا تُحدَّد مسبقًا (القرار 220). */
export function PlanFields({ plan, state, labels }: PlanFieldsProps) {
  const reason = state.errors.planConsent;
  return (
    <section aria-labelledby="plan-terms-title" className={contractStyles.contract}>
      <h3 id="plan-terms-title" className={styles.title}>
        {plan.title}
      </h3>
      <input type="hidden" name="payPlan" value={plan.frequency} />
      <input type="hidden" name="planOffer" value={plan.offerKey} />
      <input type="hidden" name="planTermsVersion" value={plan.version} />
      <details open className={contractStyles.details}>
        <summary>{plan.read}</summary>
        <div tabIndex={0} role="region" aria-label={plan.read} className={contractStyles.text}>
          {plan.body}
        </div>
      </details>
      <a href={plan.href} target="_blank" rel="noopener" className={contractStyles.link}>
        {plan.openPage}
      </a>
      <div className={styles.field}>
        <label className={styles.agreement}>
          <input
            key={plan.version}
            id={FIELD_IDS.planConsent}
            type="checkbox"
            name="planConsent"
            value="yes"
            defaultChecked={state.values.planConsentedVersion === plan.version}
            required
            aria-invalid={reason !== undefined || undefined}
            aria-describedby={reason === undefined ? undefined : errorId("planConsent")}
          />
          <span>{plan.consent}</span>
        </label>
        {reason === undefined ? null : (
          <p id={errorId("planConsent")} className={styles.error}>
            {errorText(reason, { checkout: labels })}
          </p>
        )}
      </div>
    </section>
  );
}
