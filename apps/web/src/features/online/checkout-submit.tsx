"use client";

import { useFormStatus } from "react-dom";

/** زر إرسال الدفع محمي ضد النقر المزدوج (useFormStatus) لمنع تعارض جلسات Moyasar. */
export function CheckoutSubmitButton({ label }: { readonly label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="mo-primary" disabled={pending} aria-busy={pending}>
      {pending ? "جاري تجهيز بوابة الدفع…" : label}
    </button>
  );
}
