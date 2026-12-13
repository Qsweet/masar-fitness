"use client";

import { Icon } from "@/components/ui/icon";

export function PrintReceiptButton({
  label = "طباعة / حفظ الفاتورة PDF",
  className = "mo-secondary",
}: {
  readonly label?: string;
  readonly className?: string;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        window.print();
      }}
    >
      <Icon name="check" />
      <span>{label}</span>
    </button>
  );
}
