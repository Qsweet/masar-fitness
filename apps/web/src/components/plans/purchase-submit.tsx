"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** زر الشراء أثناء فتح صفحة الدفع: معطَّل وباهت، فتُرى الضغطة ولا تتكرر. بلا JavaScript زر إرسال عادي.
 * شكله في purchase-button.module.css على `aria-busy`: ملف أنماط في مكوّن عميل يكبّر CSS الرئيسية. */
export function PurchaseSubmit({
  className,
  children,
}: {
  readonly className: string | undefined;
  readonly children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending || undefined} className={className}>
      {children}
    </button>
  );
}
