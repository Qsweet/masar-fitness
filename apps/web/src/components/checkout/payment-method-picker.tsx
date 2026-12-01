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
  readonly note: string;
  readonly logo: () => ReactElement;
}[] = [
  {
    key: "mada",
    hint: "مدى، فيزا، أو ماستركارد — خصم فوري آمن",
    note: "تُدخَل بيانات البطاقة في صفحة بوابة الدفع المشفّرة مباشرة دون حفظها لدينا.",
    logo: MadaLogo,
  },
  {
    key: "applePay",
    hint: "دفع سريع بلمسة واحدة عبر Safari أو أجهزة Apple",
    note: "لا حاجة لإدخال أرقام البطاقة — تأكيد فوري عبر Face ID أو Touch ID.",
    logo: ApplePayLogo,
  },
  {
    key: "tabby",
    hint: "قسّم المبلغ على 4 دفعات شهرية بدون فوائد أو رسوم",
    note: "ادفع 25% فقط اليوم، والباقي على 3 دفعات شهرية ميسّرة بدون فوائد.",
    logo: TabbyLogo,
  },
  {
    key: "tamara",
    hint: "اشتر الآن وادفع لاحقاً على 4 دفعات متوافقة مع الشريعة",
    note: "موافقة فورية في ثوانٍ مع تفعيل عضويتك بالكامل من اليوم الأول.",
    logo: TamaraLogo,
  },
];

interface PaymentMethodPickerProps {
  readonly labels: Dictionary["paymentSelector"];
}

/**
 * قائمة اختيار وسيلة الدفع بأسلوب Stripe / Amazon Checkout: صفوف أفقية واضحة
 * بشعارات رسمية متناسقة (مدى + Visa/Mastercard، Apple Pay، تابي، تمارا).
 */
export function PaymentMethodPicker({ labels }: PaymentMethodPickerProps) {
  const [selected, setSelected] = useState<PaymentMethodKey>("mada");
  return (
    <section className={styles.panel} aria-labelledby="payment-method-heading">
      <div className={styles.headRow}>
        <div className={styles.stepHeading}>
          <span className={styles.stepNum} aria-hidden="true">
            1
          </span>
          <h2 id="payment-method-heading" className={styles.heading}>
            {labels.title}
          </h2>
        </div>
        <span className={styles.pciTag}>
          <Icon name="lock" />
          <span>SSL · PCI-DSS</span>
        </span>
      </div>

      <div className={styles.list} role="radiogroup" aria-label={labels.title}>
        {METHODS.map(({ key, hint, note, logo: BrandLogo }) => {
          const active = key === selected;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={active}
              className={cx(styles.row, active && styles.selected)}
              onClick={() => {
                setSelected(key);
              }}
            >
              <div className={styles.rowMain}>
                <div className={styles.rowStart}>
                  <span className={styles.radioRing} aria-hidden="true">
                    {active ? <span className={styles.radioCore} /> : null}
                  </span>
                  <div className={styles.rowText}>
                    <span className={styles.rowTitle}>{labels.methods[key]}</span>
                    <span className={styles.rowHint}>{hint}</span>
                  </div>
                </div>
                <BrandLogo />
              </div>
              {active ? <p className={styles.activeNote}>{note}</p> : null}
            </button>
          );
        })}
      </div>

      <p className={styles.secureNote}>
        <Icon name="shield" />
        <span>{labels.secureNote}</span>
      </p>
    </section>
  );
}
