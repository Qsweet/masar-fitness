"use client";

import { useActionState, useEffect, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { Price } from "@/components/ui/price";
import type { Dictionary } from "@/i18n/dictionaries";
import { fillNodes } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { submitCheckout } from "@/server/checkout/actions";
import type { CheckoutFormState } from "@/server/checkout/form-state";
import { Agreement } from "./agreement";
import { reloadWhenRestored } from "./restored-page";
import { useBuyerDraft, withBuyerDraft } from "./buyer-draft";
import { BuyerFields } from "./buyer-fields";
import { ContractFields, type ContractView } from "./contract-fields";
import { Summary } from "./form-summary";
import { PlanFields, type PlanFieldsView } from "./plan-fields";
import { MethodChoice } from "./method-choice";
import type { PayView } from "./pay-view";
import styles from "./fields.module.css";

export interface DetailsFormProps {
  readonly locale: Locale;
  readonly labels: Dictionary["checkout"];
  readonly initialState: CheckoutFormState;
  readonly slug: string;
  readonly addonSlugs: readonly string[];
  /** الكوبون منظَّفًا كما سُعِّر في الملخص. */
  readonly coupon: string;
  readonly whatsappHref: string;
  readonly plansHref: string;
  /**
   * صفحة الدفع الواحدة (القرار 176): مزوّد دفع مضبوط، فالزر «ادفع» بمبلغه ومعه طريقة الدفع. null بلا
   * مزوّد (ومنه معاينة الشراء): الزر «أكّد الطلب» والدفع يُكمَل من صفحة الطلب كما كان.
   */
  readonly pay: PayView | null;
  /** تنبيه مزايا الاشتراك السنوي قبل الدفع (القرار 143)، أو null حين لا ينطبق. */
  readonly annualNotice: string | null;
  /** قواعد الخدمة قبل الموافقة والدفع (القرار 181)، يرسمها الخادم؛ غائبة لغير الخدمة. */
  readonly rules?: ReactNode;
  /** عقد النادي المنشور (القرار 183)، أو null فلا توقيع يُطلب. */
  readonly contract: ContractView | null;
  /** التقسيط المختار وشروطه (القرار 220)، أو null للدفع كاملًا. */
  readonly plan: PlanFieldsView | null;
}

function HiddenFields({ props, state }: { props: DetailsFormProps; state: CheckoutFormState }) {
  return (
    <>
      <input type="hidden" name="idempotencyKey" value={state.idempotencyKey} />
      {state.correctsKey === null ? null : (
        <input type="hidden" name="correctsKey" value={state.correctsKey} />
      )}
      <input type="hidden" name="quotedTotalMinor" value={String(state.quotedTotalMinor)} />
      <input type="hidden" name="slug" value={props.slug} />
      <input type="hidden" name="locale" value={props.locale} />
      <input type="hidden" name="coupon" value={props.coupon} />
      {props.addonSlugs.map((slug) => (
        <input key={slug} type="hidden" name="addon" value={slug} />
      ))}
    </>
  );
}

interface ActionsProps {
  readonly props: DetailsFormProps;
  readonly state: CheckoutFormState;
  readonly pending: boolean;
}

/** «ادفع [المبلغ]»: المبلغ من الخادم في الحالة نفسها التي تُرسَل للمقارنة، لا يُحسب هنا. */
function PayButton({ props, state, pending }: ActionsProps) {
  const { pay } = props.labels.form;
  const amount = (
    <span key="amount" data-testid="confirm-total">
      <Price parts={state.total} />
    </span>
  );
  return (
    <button
      type="submit"
      disabled={pending}
      className={cx(buttonClass("primary", true), styles.button)}
      data-testid="pay-submit"
    >
      <Icon name="lock" />
      <span>{pending ? pay.pending : fillNodes(pay.submit, { amount })}</span>
    </button>
  );
}

function ConfirmButton({ props, state, pending }: ActionsProps) {
  const { form } = props.labels;
  return (
    <>
      <p className={styles.total} data-testid="confirm-total">
        <span>{form.total}</span>
        <Price parts={state.total} className={styles.totalPrice} />
      </p>
      <button
        type="submit"
        disabled={pending}
        className={cx(buttonClass("primary", true), styles.button)}
      >
        {pending ? form.pending : form.submit}
      </button>
    </>
  );
}

/**
 * نموذج صفحة الشراء، المكوّن العميل الوحيد فيها: البيانات الثلاثة وطريقة الدفع والموافقة وزر واحد.
 * يعمل بلا JavaScript وقبل اكتمال تحميله (Server Action بنموذج HTML عادي)، ومعه يمنع الضغطة الثانية
 * أثناء الانتظار. المفتاح نفسه في المحاولتين ⇒ طلب واحد ومحاولة دفع واحدة.
 */
export function DetailsForm(props: DetailsFormProps) {
  const [state, formAction, pending] = useActionState(
    submitCheckout,
    withBuyerDraft(props.initialState),
  );
  const draftProps = useBuyerDraft();
  useEffect(
    () =>
      reloadWhenRestored(window, () => {
        window.location.reload();
      }),
    [],
  );
  const dictionary = { checkout: props.labels };
  const { form } = dictionary.checkout;
  const actions = { props, state, pending };
  return (
    <form {...draftProps} action={formAction} className={styles.panel} noValidate>
      <div>
        <h2 className={styles.title}>{form.title}</h2>
        <p className={styles.lead}>{form.lead}</p>
      </div>
      <Summary
        state={state}
        dictionary={dictionary}
        copy={props.pay === null ? form : form.pay}
        whatsappHref={props.whatsappHref}
        plansHref={props.plansHref}
      />
      <HiddenFields props={props} state={state} />
      <BuyerFields state={state} dictionary={dictionary} account={props.plan} />
      {props.pay === null ? null : <MethodChoice view={props.pay} selected={state.values.method} />}
      {props.rules}
      {props.contract === null ? null : (
        <ContractFields contract={props.contract} state={state} labels={props.labels} />
      )}
      {props.plan === null ? null : (
        <PlanFields plan={props.plan} state={state} labels={props.labels} />
      )}
      {state.agreement === null ? null : (
        <Agreement
          terms={state.agreement}
          checked={state.values.agreed}
          reason={state.errors.agreement}
          labels={props.labels}
        />
      )}
      {props.annualNotice === null ? null : (
        <p role="note" className={styles.hint} data-testid="annual-notice">
          {props.annualNotice}
        </p>
      )}
      <div className={styles.actions}>
        {props.pay === null ? <ConfirmButton {...actions} /> : <PayButton {...actions} />}
      </div>
    </form>
  );
}
