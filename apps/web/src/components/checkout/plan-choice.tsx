import Link from "next/link";
import { PaymentTrack } from "@/components/installments/payment-track";
import type { DirectOptionView } from "@/components/installments/direct-view";
import { ContractText } from "@/components/contract/legal-text";
import { ButtonLink } from "@/components/ui/button-link";
import { INSTALLMENT_TERMS_ROUTE, memberSignInPath } from "@/config/routes";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { localizedPath, type Locale } from "@/i18n/locales";
import { contractText } from "@/server/contract/text";
import type { ChosenPlan, PlanChoice } from "@/server/checkout/installment-choice";
import fieldStyles from "./fields.module.css";
import styles from "./plan-choice.module.css";
import type { PlanFieldsView } from "./plan-fields";

interface PlanChoiceProps {
  readonly choice: PlanChoice;
  readonly slug: string;
  readonly locale: Locale;
  /** إجمالي الشراء: «999 ⃁» */
  readonly total: string;
}

interface Choice {
  readonly href: string;
  readonly label: string;
  readonly detail: string;
  readonly active: boolean;
}

function choices({ choice, slug, locale, total }: PlanChoiceProps): Choice[] {
  const { checkout } = defaultDictionary(locale).installments;
  const chosen = choice.chosen?.option.frequency;
  const plan = ({ frequency, first, rest, href }: DirectOptionView) => ({
    href,
    label: checkout.planLabel[frequency],
    detail: fill(checkout.planDetail, { first, rest }),
    active: frequency === chosen,
  });
  return [
    {
      href: localizedPath(locale, `/checkout/${slug}`),
      label: checkout.full,
      detail: fill(checkout.fullDetail, { total }),
      active: chosen === undefined,
    },
    ...choice.options.map(plan),
  ];
}

function Schedule({ option }: { readonly option: DirectOptionView }) {
  return (
    <div className={styles.schedule}>
      <PaymentTrack points={option.points} label={option.trackLabel} />
      <p className={fieldStyles.hint}>{option.late}</p>
    </div>
  );
}

/**
 * «كيف تدفع؟»: روابط لا أزرار اختيار، فالخادم يرسم النموذج بالمبلغ والشروط الصحيحة لكل خيار ويعمل بلا JavaScript.
 * لا يظهر حين لا تقسيط لهذا الشراء.
 */
export function PlanChoiceSection(props: PlanChoiceProps) {
  const { choice, locale } = props;
  const { checkout } = defaultDictionary(locale).installments;
  if (choice.options.length === 0) {
    return choice.unavailable ? (
      <p role="status" className={fieldStyles.panel}>
        {checkout.unavailable}
      </p>
    ) : null;
  }
  return (
    <section aria-labelledby="plan-choice-title" className={fieldStyles.panel}>
      <div>
        <h2 id="plan-choice-title" className={fieldStyles.title}>
          {checkout.title}
        </h2>
        <p className={fieldStyles.lead}>{checkout.note}</p>
      </div>
      <ul className={styles.choices}>
        {choices(props).map(({ href, label, detail, active }) => (
          <li key={href}>
            <Link
              href={href}
              scroll={false}
              prefetch={false}
              aria-current={active ? "true" : undefined}
              className={styles.choice}
            >
              <strong>{label}</strong>
              <span>{detail}</span>
            </Link>
          </li>
        ))}
      </ul>
      {choice.chosen === null ? null : <Schedule option={choice.chosen.option} />}
    </section>
  );
}

/** زائر اختار التقسيط: يثبت جواله أولًا ثم يعود إلى هنا بخياره. */
export function PlanSignIn({
  slug,
  frequency,
  locale,
}: {
  readonly slug: string;
  readonly frequency: string;
  readonly locale: Locale;
}) {
  const { checkout } = defaultDictionary(locale).installments;
  return (
    <section aria-labelledby="plan-sign-in-title" className={fieldStyles.panel}>
      <div>
        <h2 id="plan-sign-in-title" className={fieldStyles.title}>
          {checkout.signInTitle}
        </h2>
        <p className={fieldStyles.lead}>{checkout.signInLead}</p>
      </div>
      <ButtonLink href={localizedPath(locale, memberSignInPath(slug, frequency))} block>
        {checkout.signInAction}
      </ButtonLink>
    </section>
  );
}

/** ما يحمله النموذج من التقسيط المختار: الشروط بنصها ونسختها، والموافقة بجدولها. */
export function planFieldsView(
  { option, offerKey, terms }: ChosenPlan,
  mobile: string,
  locale: Locale,
): PlanFieldsView {
  const { checkout } = defaultDictionary(locale).installments;
  const plan = fill(checkout.planDetail, { first: option.first, rest: option.rest });
  return {
    frequency: option.frequency,
    offerKey,
    version: terms.version,
    title: checkout.termsTitle,
    read: checkout.read,
    openPage: checkout.openPage,
    href: localizedPath(locale, INSTALLMENT_TERMS_ROUTE),
    body: <ContractText text={contractText(terms)} locale={locale} heading="h4" />,
    consent: fill(checkout.consent, { plan }),
    mobile,
    mobileHint: checkout.mobileHint,
  };
}
