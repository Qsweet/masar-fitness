"use client";

import { useEffect, useRef } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import type { CheckoutField } from "@/server/checkout/form-schema";
import type { CheckoutFormState } from "@/server/checkout/form-state";
import { errorText } from "./error-text";
import { errorId, FIELD_IDS, FIELD_ORDER } from "./field-ids";
import styles from "./fields.module.css";

/** نصوص الشراء وحدها تُمرَّر من الخادم: القاموس لا يدخل حزمة المتصفح (ADMIN_A3_CONTENT §4.2). */
type Labels = Pick<Dictionary, "checkout">;

/** نصوص إعادة المحاولة: «أكّد» بلا مزوّد دفع، و«ادفع» في صفحة الدفع الواحدة. */
export type RetryCopy = Pick<
  Dictionary["checkout"]["form"]["pay"],
  "errorSummary" | "priceChanged" | "dataChanged"
>;

export interface SummaryProps {
  readonly state: CheckoutFormState;
  readonly dictionary: Labels;
  readonly copy: RetryCopy;
  readonly whatsappHref: string;
  readonly plansHref: string;
}

type RemedyProps = Omit<SummaryProps, "state" | "copy">;

/** بديل لأخطاء لا يصلحها تعديل الحقول: باقة أخرى إن لم يعد المنتج متاحًا، وإلا واتساب. */
function FormRemedy({ reason, ...props }: RemedyProps & { reason: string }) {
  const { form } = props.dictionary.checkout;
  if (reason === "cart.product_unavailable") {
    return <a href={props.plansHref}>{form.plansInstead}</a>;
  }
  if (reason === "installments.terms_changed" || reason === "installments.closed") {
    // رابط الصفحة نفسها بخيارها: تُعرض بسعرها وشروطها الآن
    return <a href="">{form.reload}</a>;
  }
  return (
    <a href={props.whatsappHref} rel="noopener noreferrer">
      {form.whatsappInstead}
    </a>
  );
}

function ErrorItem({
  field,
  reason,
  ...props
}: RemedyProps & {
  field: CheckoutField;
  reason: string;
}) {
  const text = errorText(reason, props.dictionary);
  if (field === "form") {
    return (
      <li>
        <span id={errorId("form")}>{text}</span> <FormRemedy reason={reason} {...props} />
      </li>
    );
  }
  return (
    <li>
      <a href={`#${FIELD_IDS[field]}`}>{text}</a>
    </li>
  );
}

/** ملخص الأخطاء والتنبيه أعلى النموذج: يأخذ التركيز بعد كل محاولة، وكل خطأ رابط إلى حقله. */
export function Summary({ state, copy, ...props }: SummaryProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [state]);
  const fields = FIELD_ORDER.filter((field) => state.errors[field] !== undefined);
  const notice = { price_changed: copy.priceChanged, data_changed: copy.dataChanged };
  if (fields.length === 0 && state.notice === null) {
    return null;
  }
  return (
    <div ref={ref} tabIndex={-1} role="alert" className={styles.summary}>
      {state.notice === null ? null : <p>{notice[state.notice]}</p>}
      {fields.length === 0 ? null : <p className={styles.summaryTitle}>{copy.errorSummary}</p>}
      <ul>
        {fields.map((field) => (
          <ErrorItem key={field} field={field} reason={state.errors[field] ?? ""} {...props} />
        ))}
      </ul>
    </div>
  );
}
