"use client";

import { useFormStatus } from "react-dom";
import { buttonClass } from "@/components/ui/button-link";

/** زر تأكيد الحجز: يتعطل أثناء الإرسال. الضغطتان بلا JavaScript يحسمهما الخادم بحجز واحد. */
export function ConfirmButton({
  label,
  pendingLabel,
}: {
  readonly label: string;
  readonly pendingLabel: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={buttonClass("primary", true)}>
      {pending ? pendingLabel : label}
    </button>
  );
}
