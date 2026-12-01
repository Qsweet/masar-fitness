"use client";

import { useState, type ReactElement } from "react";
import { Icon } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { ApplePayLogo, MadaLogo, TabbyLogo, TamaraLogo } from "./payment-logos";
import styles from "./payment-method-picker.module.css";

type PaymentMethodKey = "mada" | "applePay" | "tabby" | "tamara";

const METHODS: readonly {
  readonly key: PaymentMethodKey;
  readonly hint: string;
  readonly logo: () => ReactElement;
}[] = [
  { key: "mada", hint: "مدى · Visa · Mastercard", logo: MadaLogo },
  { key: "applePay", hint: "دفع فوري بلمسة واحدة", logo: ApplePayLogo },
  { key: "tabby", hint: "4 دفعات بلا فوائد", logo: TabbyLogo },
  { key: "tamara", hint: "قسّمها على 4 دفعات", logo: TamaraLogo },
];

interface PaymentMethodPickerProps {
  readonly labels: Dictionary["paymentSelector"];
}

/**
 * محدد وسيلة الدفع الاحترافي (مدى، Apple Pay، تابي، تمارا) بشعارات متجهة رسمية متناسقة
 * في الوضعين الليلي والنهاري، مع بقاء معالجة البطاقة حصريًا في صفحة مزوّد الدفع المستضافة (PCI-DSS).
 */
export function PaymentMethodPicker({ labels }: PaymentMethodPickerProps) {
  const [selected, setSelected] = useState<PaymentMethodKey>("mada");
  return (
    <section className={styles.panel} aria-labelledby="payment-method-heading">
      <div className={styles.headRow}>
        <h2 id="payment-method-heading" className={styles.heading}>
          {labels.title}
        </h2>
        <span className={styles.pciTag}>PCI-DSS</span>
      </div>
      <div className={styles.grid} role="radiogroup" aria-label={labels.title}>
        {METHODS.map(({ key, hint, logo: BrandLogo }) => {
          const active = key === selected;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              className={cx(styles.tile, active && styles.selected)}
              onClick={() => {
                setSelected(key);
              }}
            >
              <span className={styles.radioDot} aria-hidden="true">
                {active ? <Icon name="check" /> : null}
              </span>
              <BrandLogo />
              <span className={styles.tileTitle}>{labels.methods[key]}</span>
              <span className={styles.tileHint}>{hint}</span>
            </button>
          );
        })}
      </div>
      <p className={styles.secureNote}>
        <Icon name="lock" />
        <span>{labels.secureNote}</span>
      </p>
    </section>
  );
}
