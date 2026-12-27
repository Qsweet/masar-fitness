import type { ServiceOfferTerms } from "@masar/domain";
import { countText } from "@/i18n/count";
import { defaultDictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import { serviceUnit } from "./package-view";
import styles from "./services.module.css";

type RuleTerms = Pick<ServiceOfferTerms, "category" | "validityDays">;

/** قواعد الباقة قبل الدفع، من نص المالك (docs/POLICIES_2027.md). التأهيل يبدأ بأنه ليس علاجًا. */
export function serviceRules(terms: RuleTerms, locale: Locale): readonly string[] {
  const { serviceSales: services, days } = defaultDictionary(locale);
  const { rules } = services.checkout;
  return [
    ...(terms.category === "rehab" ? [rules.rehab] : []),
    fill(serviceUnit(terms.category, locale).validityRule, {
      days: countText(terms.validityDays, days),
    }),
    rules.capacity,
    rules.noCancel,
    rules.missed,
    rules.clubCancels,
    rules.substitute,
  ];
}

export function ServiceRules({
  terms,
  locale,
}: {
  readonly terms: RuleTerms;
  readonly locale: Locale;
}) {
  const { rulesTitle } = defaultDictionary(locale).serviceSales.checkout;
  return (
    <section
      aria-labelledby="service-rules-title"
      className={styles.rules}
      data-testid="service-rules"
    >
      <h3 id="service-rules-title">{rulesTitle}</h3>
      <ul>
        {serviceRules(terms, locale).map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
    </section>
  );
}
