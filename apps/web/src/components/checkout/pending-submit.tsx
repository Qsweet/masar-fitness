"use client";

import { useEffect, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { reloadWhenRestored } from "./restored-page";

interface PendingSubmitProps {
  readonly className: string;
  readonly pendingLabel: string;
  /** أكثر من زر في النموذج: كل زر يرسل طريقته، ونص الانتظار على المضغوط وحده. */
  readonly method?: string;
  readonly testId?: string;
  readonly children: ReactNode;
}

/**
 * زر يفتح صفحة الدفع: يُعطَّل بعد الضغطة ويقول إنها تُفتح. بلا JavaScript زر إرسال عادي، والخادم يحسم
 * الضغطتين. صفحة أعادها المتصفح مجمَّدة بعد التحويل تُحمَّل من جديد فلا يبقى الزر معطَّلًا.
 */
export function PendingSubmit(props: PendingSubmitProps) {
  const { className, pendingLabel, method, testId, children } = props;
  const { pending, data } = useFormStatus();
  useEffect(
    () =>
      reloadWhenRestored(window, () => {
        window.location.reload();
      }),
    [],
  );
  const pressed = pending && (method === undefined || data.get("method") === method);
  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      data-testid={testId}
      {...(method === undefined ? {} : { name: "method", value: method })}
    >
      {pressed ? <span>{pendingLabel}</span> : children}
    </button>
  );
}
