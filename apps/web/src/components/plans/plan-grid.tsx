"use client";

import { useState } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { Price } from "@/components/ui/price";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { PurchaseButton } from "./purchase-button";
import { repeatedTerms } from "./duration-switch";
import { MonthStrip } from "./month-strip";
import type { PlanView } from "./plan-view";
import styles from "./plan-grid.module.css";

interface PlanGridProps {
  readonly initialSlug: string;
  readonly plans: readonly PlanView[];
  readonly labels: Dictionary["plans"];
  readonly planLabels: Dictionary["plan"];
}

function PlanPerks({
  plan,
  labels,
}: {
  readonly plan: PlanView;
  readonly labels: Dictionary["plans"];
}) {
  return (
    <ul className={styles.perks} data-plan={plan.slug}>
      <li className={styles.perk}>
        <Icon name="check" />
        <span>{plan.freezeText}</span>
      </li>
      <li className={styles.perk}>
        <Icon name="check" />
        <span>{labels.includesAll}</span>
      </li>
      <li className={styles.perk}>
        <Icon name="check" />
        <span>{labels.startsOnActivation}</span>
      </li>
    </ul>
  );
}

const BNPL_INSTALLMENTS = 4;

function installmentHint(priceNumber: string, unit: string, arabic: boolean): string | null {
  const numeric = Number(priceNumber.replaceAll(",", ""));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const part = Math.ceil(numeric / BNPL_INSTALLMENTS);
  return arabic
    ? `أو ${String(BNPL_INSTALLMENTS)} دفعات × ${String(part)} ${unit} (وفق شروط تابي/تمارا)`
    : `Or ${String(BNPL_INSTALLMENTS)} × ${String(part)} ${unit} (subject to Tabby/Tamara terms)`;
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
      {plan.savingsText && <p className={styles.daily}>{plan.savingsText}</p>}
    </div>
  );
}

function PlanTile({
  plan,
  selected,
  labels,
  planLabels,
  onSelect,
}: {
  readonly plan: PlanView;
  readonly selected: boolean;
  readonly labels: Dictionary["plans"];
  readonly planLabels: Dictionary["plan"];
  readonly onSelect: () => void;
}) {
  const viaWhatsapp = plan.purchase.kind === "whatsapp";
  const ctaLabel = viaWhatsapp ? planLabels.buyWhatsapp : labels.choose;
  const arabic = /[\u0600-\u06FF]/u.test(labels.choose);
  const splitHint = installmentHint(plan.price.amount, plan.price.unit, arabic);
  return (
    <article
      className={cx(styles.card, selected && styles.featured)}
      onClick={onSelect}
      data-selected={selected ? "" : undefined}
    >
      {plan.isBestValue ? <span className={styles.badge}>{labels.bestValue}</span> : null}
      <PlanSummary plan={plan} />
      <div className={styles.priceWrap} data-plan={plan.slug}>
        <p className={styles.price}>
          <Price parts={plan.price} unitClassName={styles.unit} />
        </p>
        <p className={styles.daily}>{plan.dailyText}</p>
        {splitHint === null ? null : <p className={styles.bnplHint}>{splitHint}</p>}
      </div>
      <PlanPerks plan={plan} labels={labels} />
      <div className={styles.actions} data-plan={plan.slug}>
        <PurchaseButton
          purchase={plan.purchase}
          className={buttonClass(selected ? "primary" : "outline", true)}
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

/** كل بطاقة تحتفظ برابط الشراء الخاص بها حتى قبل تحميل JavaScript. */
export function PlanGrid({ initialSlug, plans, labels, planLabels }: PlanGridProps) {
  const [selectedSlug, setSelectedSlug] = useState(initialSlug);
  const repeated = repeatedTerms(plans);
  return (
    <div className={styles.wrap}>
      {plans.length > 1 ? (
        <fieldset className={styles.tabs}>
          <legend className="sr-only">{labels.optionsLabel}</legend>
          {plans.map((plan) => (
            <label key={plan.slug} className={styles.tab}>
              <input
                type="radio"
                name="plan"
                className="sr-only"
                value={plan.slug}
                checked={plan.slug === selectedSlug}
                onChange={() => {
                  setSelectedSlug(plan.slug);
                }}
              />
              <span>
                {plan.term}
                {plan.bonusText && <span className="sr-only"> {plan.bonusText}</span>}
              </span>
              {repeated.has(plan.term) && (
                <span className={styles.sub}>{plan.tier ?? plan.name}</span>
              )}
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className={styles.grid}>
        {plans.map((plan) => (
          <PlanTile
            key={plan.slug}
            plan={plan}
            selected={plan.slug === selectedSlug}
            labels={labels}
            planLabels={planLabels}
            onSelect={() => {
              setSelectedSlug(plan.slug);
            }}
          />
        ))}
      </div>
    </div>
  );
}
