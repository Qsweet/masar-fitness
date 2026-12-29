"use client";

import { useActionState, type ReactNode } from "react";
import type { OnlineCheckoutState } from "@/server/online/checkout-state";
import { buyOnline } from "@/server/online/purchase-actions";
import { BuyerConsents } from "./checkout-consents";
import { ContractSection, type YallaContractView } from "./checkout-contract";
import type { CheckoutLabels } from "./checkout-labels";
import { CheckoutSubmitButton } from "./checkout-submit";

function CouponField({ value }: { readonly value: string }) {
  return (
    <details className="mo-terms">
      <summary>هل لديك كود خصم؟</summary>
      <label>
        أدخل كود الخصم
        <input
          name="coupon"
          autoComplete="off"
          maxLength={32}
          placeholder="مثال: VIP"
          dir="ltr"
          defaultValue={value}
        />
      </label>
    </details>
  );
}

function BuyerFields({
  state,
  contract,
  labels: t,
}: {
  readonly state: OnlineCheckoutState;
  readonly contract: YallaContractView | null;
  readonly labels: CheckoutLabels;
}) {
  const { values } = state;
  return (
    <>
      <label>
        {t.name}
        <input
          name="name"
          autoComplete="name"
          maxLength={120}
          placeholder="مثال: خالد العتيبي"
          defaultValue={values.name}
          required
        />
      </label>
      <label>
        {t.email}
        <input
          name="email"
          type="email"
          inputMode="email"
          dir="ltr"
          autoComplete="email"
          maxLength={254}
          placeholder="name@example.com"
          defaultValue={values.email}
          required
        />
      </label>
      <label>
        {t.mobile}
        <input
          name="mobile"
          type="tel"
          inputMode="tel"
          dir="ltr"
          autoComplete="tel"
          maxLength={32}
          placeholder="05xxxxxxxx"
          defaultValue={values.mobile}
          required
        />
      </label>
      <CouponField value={values.coupon} />
      {contract === null ? null : (
        <ContractSection contract={contract} state={state} labels={t.contract} />
      )}
      <BuyerConsents state={state} labels={t} />
    </>
  );
}

/**
 * نموذج شراء يلا ستارت. يعمل بلا JavaScript، ومعه يعود ما كتبه المشتري حين تُطلب الموافقة من جديد.
 * `children`: الحقول المخفية المحسوبة على الخادم.
 */
export function CheckoutForm({
  initial,
  contract,
  labels: t,
  preview,
  children,
  footer,
}: {
  readonly initial: OnlineCheckoutState;
  /** عقد يلا ستارت المنشور، أو null فلا توقيع يُطلب. */
  readonly contract: YallaContractView | null;
  /** من الخادم: القاموس لا يدخل حزمة المتصفح. */
  readonly labels: CheckoutLabels;
  readonly preview: boolean;
  readonly children: ReactNode;
  readonly footer: ReactNode;
}) {
  const [state, action] = useActionState(buyOnline, initial);
  return (
    <form className="mo-form" action={action} data-clarity-mask="True">
      {children}
      {preview ? (
        <input type="hidden" name="agreement" value="yes" />
      ) : (
        <BuyerFields state={state} contract={contract} labels={t} />
      )}
      <CheckoutSubmitButton label={preview ? t.demoBuy : t.buy} />
      {footer}
    </form>
  );
}
