"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import styles from "./payment-method-picker.module.css";

type PaymentMethodKey = "tamara" | "tabby" | "applePay" | "mada";

const METHODS: readonly PaymentMethodKey[] = ["tamara", "tabby", "applePay", "mada"];

interface PaymentMethodPickerProps {
  readonly labels: Dictionary["paymentSelector"];
}

/**
 * محدد وسيلة الدفع البصري (تمارا، تابي، Apple Pay، مدى/بطاقة)؛ يختار الوسيلة ويُبقي معالجة البطاقة
 * حصريًا في صفحة مزوّد الدفع المستضافة (PCI-DSS).
 */
export function PaymentMethodPicker({ labels }: PaymentMethodPickerProps) {
  const [selected, setSelected] = useState<PaymentMethodKey>("mada");
  return (
    <div className={styles.wrap}>
      <p className={styles.heading}>{labels.title}</p>
      <div className={styles.grid} role="radiogroup" aria-label={labels.title}>
        {METHODS.map((key) => {
          const active = key === selected;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              className={cx(styles.tile, styles[key], active && styles.selected)}
              onClick={() => {
                setSelected(key);
              }}
            >
              <span>{labels.methods[key]}</span>
            </button>
          );
        })}
      </div>
      <p className={styles.secureNote}>
        <Icon name="lock" />
        <span>{labels.secureNote}</span>
      </p>
    </div>
  );
}
