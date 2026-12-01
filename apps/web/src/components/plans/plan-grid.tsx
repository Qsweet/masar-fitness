"use client";

import { useState } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { Price } from "@/components/ui/price";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { PurchaseButton } from "./purchase-button";
import type { PlanView } from "./plan-view";
import styles from "./plan-grid.module.css";

interface PlanGridProps {
  readonly plans: readonly PlanView[];
  readonly labels: Dictionary["plans"];
  readonly planLabels: Dictionary["plan"];
}

function PlanPerks({
  freezeText,
  labels,
}: {
  readonly freezeText: string;
  readonly labels: Dictionary["plans"];
}) {
  return (
    <ul className={styles.perks}>
      <li className={styles.perk}>
        <Icon name="check" />
        <span>{freezeText}</span>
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
      <div className={styles.head}>
        <h3 className={styles.tier}>{plan.tier ?? plan.name}</h3>
        <p className={styles.term}>
          <span>{plan.term}</span>
          {plan.bonusText === undefined ? null : (
            <>
              {" "}
              <span className={styles.bonus}>{plan.bonusText}</span>
            </>
          )}
        </p>
      </div>
      <div className={styles.priceWrap}>
        <p className={styles.price}>
          <Price parts={plan.price} unitClassName={styles.unit} />
        </p>
        <p className={styles.daily}>{plan.dailyText}</p>
        {splitHint === null ? null : <p className={styles.bnplHint}>{splitHint}</p>}
      </div>
      <PlanPerks freezeText={plan.freezeText} labels={labels} />
      <div className={styles.actions}>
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

function defaultSelectedSlug(plans: readonly PlanView[]): string {
  const best = plans.find((plan) => plan.isBestValue);
  return best?.slug ?? plans[0]?.slug ?? "";
}

/**
 * شبكة بطاقات العضويات المتجاورة مع تبويبات المدة التفاعلية فوقها (سنوية / نصف سنوية / ربع سنوية):
 * كل الأسعار والمدد والمزايا ديناميكية بالكامل من قاعدة البيانات.
 */
export function PlanGrid({ plans, labels, planLabels }: PlanGridProps) {
  const [selectedSlug, setSelectedSlug] = useState(() => defaultSelectedSlug(plans));
  return (
    <div className={styles.wrap}>
      {plans.length > 1 ? (
        <div className={styles.tabs} role="tablist" aria-label={labels.optionsLabel}>
          {plans.map((plan) => {
            const active = plan.slug === selectedSlug;
            return (
              <button
                key={plan.slug}
                type="button"
                role="tab"
                aria-selected={active}
                className={cx(styles.tab, active && styles.tabActive)}
                onClick={() => {
                  setSelectedSlug(plan.slug);
                }}
              >
                {plan.term}
              </button>
            );
          })}
        </div>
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
