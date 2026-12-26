"use client";

import type { MouseEvent } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { Price } from "@/components/ui/price";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import type { PlanGridLabels } from "./grid-labels";
import { PurchaseButton } from "./purchase-button";
import { MonthStrip } from "./month-strip";
import { OfferTimer } from "./offer-timer";
import type { PlanView } from "./plan-view";
import { repeatedTerms } from "./repeated-terms";
import { BasePrice, derivedClass, NowLabel, offerScope, WasPrice } from "./was-price";
import styles from "./plan-grid.module.css";

interface PlanGridProps {
  readonly initialSlug: string;
  readonly plans: readonly PlanView[];
  readonly labels: PlanGridLabels;
  readonly planLabels: Dictionary["plan"];
}

function PlanPerks({
  plan,
  labels,
  single,
}: {
  readonly plan: PlanView;
  readonly labels: PlanGridLabels;
  readonly single: boolean;
}) {
  return (
    <ul className={styles.perks}>
      <li className={styles.perk}>
        <Icon name="check" />
        <span>{plan.freezeText}</span>
      </li>
      {/* «يشمل جميع المرافق» وعد: بين عدة اشتراكات لا يُكتب إلا حين تتطابق مزاياها (محسوب على الخادم)؛ والاشتراك الوحيد يكتبه كما كان */}
      {plan.benefitsShared || single ? (
        <li className={styles.perk}>
          <Icon name="check" />
          <span>{labels.includesAll}</span>
        </li>
      ) : null}
      <li className={styles.perk}>
        <Icon name="check" />
        <span>{labels.startsOnPayment}</span>
      </li>
    </ul>
  );
}

function PlanSummary({ plan }: { readonly plan: PlanView }) {
  return (
    <div className={styles.head}>
      <h3 className={styles.tier}>{plan.tier ?? plan.name}</h3>
      {plan.strip === undefined ? (
        <p className={styles.term}>{plan.durationText}</p>
      ) : (
        <MonthStrip
          strip={plan.strip}
          paidText={plan.term}
          freeText={plan.bonusText}
          label={plan.durationText}
        />
      )}
      {plan.savingsText && (
        <p className={cx(styles.daily, derivedClass(plan.offer))}>{plan.savingsText}</p>
      )}
    </div>
  );
}

/**
 * السعر وما يُشتق منه. مع عرض تلقائي (القرار 167): سعر القائمة مشطوبًا ثم المحصَّل، وعدّاد نهايته إن
 * كانت له نهاية، وسعر القائمة بديلًا مخفيًا يظهر حين ينتهي العرض والصفحة مفتوحة.
 */
function PlanPrices({ plan }: { readonly plan: PlanView }) {
  const { offer } = plan;
  const derived = derivedClass(offer);
  return (
    <div className={styles.priceWrap}>
      {offer === undefined ? null : <WasPrice offer={offer} />}
      <p className={cx(styles.price, derived)}>
        <NowLabel offer={offer} />
        <Price parts={plan.price} unitClassName={styles.unit} />
      </p>
      {offer === undefined ? null : (
        <BasePrice offer={offer} className={styles.price} unitClassName={styles.unit} />
      )}
      <p className={cx(styles.daily, derived)}>{plan.dailyText}</p>
      {plan.installmentText === undefined ? null : (
        <p className={cx(styles.bnplHint, derived)}>{plan.installmentText}</p>
      )}
      {offer?.timer === undefined ? null : <OfferTimer view={offer.timer} />}
    </div>
  );
}

/**
 * بطاقة اشتراك واحدة بزر شرائها الخاص (نموذج السلة أو واتساب باسمها). لا صنف «مختار» هنا: إبراز
 * البطاقة وزرها الأصفر من CSS على الراديو المختار (plan-grid.module.css)، فلا يختلفان عنه أبدًا.
 */
function PlanTile({
  plan,
  labels,
  planLabels,
  single,
}: {
  readonly plan: PlanView;
  readonly labels: PlanGridLabels;
  readonly planLabels: Dictionary["plan"];
  readonly single: boolean;
}) {
  const viaWhatsapp = plan.purchase.kind === "whatsapp";
  const ctaLabel = viaWhatsapp ? planLabels.buyWhatsapp : labels.choose;
  return (
    <article
      className={cx(styles.card, plan.offer !== undefined && offerScope)}
      data-plan={plan.slug}
    >
      {plan.isBestValue ? <span className={styles.badge}>{labels.bestValue}</span> : null}
      <PlanSummary plan={plan} />
      <PlanPrices plan={plan} />
      <PlanPerks plan={plan} labels={labels} single={single} />
      <div className={styles.actions}>
        <PurchaseButton
          purchase={plan.purchase}
          className={cx(buttonClass("outline", true), styles.buy)}
        >
          {ctaLabel}
          <Icon name="arrow" />
        </PurchaseButton>
        <a href={plan.href} className={styles.details}>
          {labels.details}
          <span className="sr-only">: {plan.name}</span>
        </a>
      </div>
    </article>
  );
}

/** مبدّل المدة: راديو أصلي غير متحكَّم به، فالاختيار ملك المتصفح قبل الترطيب وبعده وعند الرجوع. */
function PlanTabs({ initialSlug, plans, labels }: Omit<PlanGridProps, "planLabels">) {
  const repeated = repeatedTerms(plans);
  return (
    <fieldset className={styles.tabs}>
      <legend className="sr-only">{labels.optionsLabel}</legend>
      {plans.map((plan) => (
        <label key={plan.slug} className={styles.tab}>
          <input
            type="radio"
            name="plan"
            className="sr-only"
            value={plan.slug}
            defaultChecked={plan.slug === initialSlug}
          />
          <span>
            {plan.term}
            {plan.bonusText && <span className="sr-only"> {plan.bonusText}</span>}
          </span>
          {repeated.has(plan.term) && <span className={styles.sub}>{plan.tier ?? plan.name}</span>}
        </label>
      ))}
    </fieldset>
  );
}

/** النقر على بطاقة يختار راديوها (تحسين بـJavaScript)؛ الإبراز نفسه يتبع الراديو بـCSS. */
function selectClickedCard(event: MouseEvent<HTMLDivElement>): void {
  const slug = (event.target as Element).closest<HTMLElement>("[data-plan]")?.dataset.plan;
  if (slug === undefined) {
    return;
  }
  for (const radio of event.currentTarget.querySelectorAll<HTMLInputElement>(
    'input[name="plan"]',
  )) {
    if (radio.value === slug) {
      radio.checked = true;
    }
  }
}

/**
 * شبكة بطاقات الاشتراكات (القرار 137): مبدّل المدة فوق بطاقة لكل اشتراك. الاختيار مصدره الراديو
 * الأصلي وحده لا حالة React: البطاقة البارزة وزرها الأصفر يتبعانه بـCSS قبل الترطيب وبعده وبلا
 * JavaScript وعند استعادة المتصفح للنموذج، فلا يرى الزائر اشتراكًا مختارًا وزرًا بارزًا لغيره.
 * كل بطاقة تحتفظ بزر شرائها الخاص. اشتراك واحد: بلا مبدّل وبطاقته بارزة.
 */
export function PlanGrid({ initialSlug, plans, labels, planLabels }: PlanGridProps) {
  const single = plans.length === 1;
  return (
    <div className={styles.wrap} onClick={selectClickedCard}>
      {single ? null : <PlanTabs initialSlug={initialSlug} plans={plans} labels={labels} />}
      <div className={cx(styles.grid, single && styles.solo)}>
        {plans.map((plan) => (
          <PlanTile
            key={plan.slug}
            plan={plan}
            labels={labels}
            planLabels={planLabels}
            single={single}
          />
        ))}
      </div>
    </div>
  );
}
