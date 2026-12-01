"use client";

import { useState, type ReactElement } from "react";
import { Icon } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import { ApplePayLogo, MadaLogo, TabbyLogo, TamaraLogo } from "./payment-logos";
import styles from "./payment-method-picker.module.css";

type PaymentMethodKey = "mada" | "applePay" | "tabby" | "tamara";

interface MethodMeta {
  readonly key: PaymentMethodKey;
  readonly hintAr: string;
  readonly hintEn: string;
  readonly noteAr: string;
  readonly noteEn: string;
  readonly logo: () => ReactElement;
}

const METHODS: readonly MethodMeta[] = [
  {
    key: "mada",
    hintAr: "مدى، فيزا، أو ماستركارد — دفع فوري عبر بوابة الدفع المعتمدة",
    hintEn: "mada, Visa, or Mastercard — instant hosted gateway payment",
    noteAr: "تُدخَل بيانات البطاقة مباشرة على صفحة بوابة الدفع المشفّرة دون حفظها لدينا.",
    noteEn:
      "Card details are entered directly on the encrypted payment gateway and never stored here.",
    logo: MadaLogo,
  },
  {
    key: "applePay",
    hintAr: "دفع سريع بلمسة واحدة عبر Safari أو أجهزة Apple المدعومة",
    hintEn: "Fast one-tap checkout on Safari and supported Apple devices",
    noteAr: "تأكيد فوري عبر Face ID أو Touch ID من خلال بوابة الدفع المعتمدة.",
    noteEn: "Instant confirmation with Face ID or Touch ID via the hosted payment gateway.",
    logo: ApplePayLogo,
  },
  {
    key: "tabby",
    hintAr: "تقسيط عبر تابي (يخضع لموافقة وشروط المزوّد عند التفعيل)",
    hintEn: "Split payments with Tabby (subject to provider eligibility & terms)",
    noteAr: "خيارات التقسيط متاحة وفق شروط الأهلية والموافقة المعتمدة من مزوّد الخدمة.",
    noteEn: "Instalment options apply subject to Tabby eligibility approval and terms.",
    logo: TabbyLogo,
  },
  {
    key: "tamara",
    hintAr: "تقسيط عبر تمارا (يخضع لموافقة وشروط المزوّد عند التفعيل)",
    hintEn: "Split payments with Tamara (subject to provider eligibility & terms)",
    noteAr: "خيارات التقسيط متاحة وفق شروط الأهلية والموافقة المعتمدة من مزوّد الخدمة.",
    noteEn: "Instalment options apply subject to Tamara eligibility approval and terms.",
    logo: TamaraLogo,
  },
];

interface PaymentMethodPickerProps {
  readonly labels: Dictionary["paymentSelector"];
}

function isArabicLabel(text: string): boolean {
  return /[\u0600-\u06FF]/u.test(text);
}

/**
 * قائمة اختيار وسيلة الدفع بأسلوب Stripe / Amazon Checkout: ثنائية اللغة (عربي/إنجليزي)،
 * بشعارات متجهة رسمية وإفصاحات دقيقة متوافقة مع أنظمة التجارة الإلكترونية وساما.
 */
export function PaymentMethodPicker({ labels }: PaymentMethodPickerProps) {
  const [selected, setSelected] = useState<PaymentMethodKey>("mada");
  const arabic = isArabicLabel(labels.title);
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
          <span dir="ltr">TLS 1.3 · Hosted Gateway</span>
        </span>
      </div>

      <div className={styles.list} role="radiogroup" aria-label={labels.title}>
        {METHODS.map(({ key, hintAr, hintEn, noteAr, noteEn, logo: BrandLogo }) => {
          const active = key === selected;
          const hint = arabic ? hintAr : hintEn;
          const note = arabic ? noteAr : noteEn;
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
