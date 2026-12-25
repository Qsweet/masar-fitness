"use client";

import type { BnplAvailability } from "@masar/payments";
import { useState, type ReactElement } from "react";
import { Icon } from "@/components/ui/icon";
import type { PickerLabels } from "./picker-labels";
import { cx } from "@/lib/cx";
import { ApplePayLogo, MadaLogo, TabbyLogo, TamaraLogo } from "./payment-logos";
import styles from "./payment-method-picker.module.css";

type PaymentMethodKey = "mada" | "applePay" | "tabby" | "tamara";

interface MethodMeta {
  readonly key: PaymentMethodKey;
  readonly labelAr: string;
  readonly labelEn: string;
  readonly hintAr: string;
  readonly hintEn: string;
  readonly noteAr: string;
  readonly noteEn: string;
  readonly logo: () => ReactElement;
}

const METHODS: readonly MethodMeta[] = [
  {
    key: "mada",
    labelAr: "مدى / البطاقة البنكية",
    labelEn: "mada / Card",
    hintAr: "مدى، فيزا، أو ماستركارد — دفع فوري عبر بوابة الدفع المعتمدة",
    hintEn: "mada, Visa, or Mastercard — instant hosted gateway payment",
    noteAr: "تُدخَل بيانات البطاقة مباشرة على صفحة بوابة الدفع المشفّرة دون حفظها لدينا.",
    noteEn:
      "Card details are entered directly on the encrypted payment gateway and never stored here.",
    logo: MadaLogo,
  },
  {
    key: "applePay",
    labelAr: "Apple Pay",
    labelEn: "Apple Pay",
    hintAr: "دفع سريع بلمسة واحدة عبر Safari أو أجهزة Apple المدعومة",
    hintEn: "Fast one-tap checkout on Safari and supported Apple devices",
    noteAr: "تأكيد فوري عبر Face ID أو Touch ID من خلال بوابة الدفع المعتمدة.",
    noteEn: "Instant confirmation with Face ID or Touch ID via the hosted payment gateway.",
    logo: ApplePayLogo,
  },
  {
    key: "tabby",
    labelAr: "تابي — 4 دفعات",
    labelEn: "Tabby — 4 payments",
    hintAr: "قسّم مبلغ الاشتراك على 4 دفعات شهرية بدون فوائد أو رسوم خفية",
    hintEn: "Split into 4 interest-free monthly payments with zero hidden fees",
    noteAr: "توافق فوري عبر تابي — تُفعَّل عضويتك مباشرة من الدفعة الأولى.",
    noteEn: "Instant approval via Tabby — membership activates immediately on payment 1.",
    logo: TabbyLogo,
  },
  {
    key: "tamara",
    labelAr: "تمارا — قسّمها على 4",
    labelEn: "Tamara — Split in 4",
    hintAr: "ادفع ربع المبلغ اليوم والباقي على 3 دفعات ميسّرة بلا فوائد",
    hintEn: "Pay 25% today and split the rest into 3 interest-free installments",
    noteAr: "متوافقة مع الضوابط الشرعية — تفعيل فوري بعد التأكيد.",
    noteEn: "Sharia-compliant split payments with instant activation.",
    logo: TamaraLogo,
  },
];

interface PaymentMethodPickerProps {
  /** العنوان وسطر الأمان وحدهما: أسماء الوسائل في القاموس لا تدخل حمولة الصفحة. */
  readonly labels: PickerLabels;
  /**
   * مزوّدو التقسيط المفعَّلون فعلًا بمفاتيحهم، يحسبها مكوّن الخادم (`bnplAvailability`) ويمرّرها قيمتين
   * منطقيتين فقط: المتصفح لا يقرأ مفتاحًا، وصف المزوّد غير المفعَّل ووعد دفعاته لا يظهران.
   */
  readonly bnpl: BnplAvailability;
}

/** الصفوف المعروضة: البطاقة وApple Pay دائمًا، وصف كل مزوّد تقسيط حين يُفعَّل هو وحده. */
export function visibleMethods(bnpl: BnplAvailability): readonly MethodMeta[] {
  return METHODS.filter((method) => {
    if (method.key === "tabby") {
      return bnpl.tabby;
    }
    return method.key === "tamara" ? bnpl.tamara : true;
  });
}

function isArabicLabel(text: string): boolean {
  return /[\u0600-\u06FF]/u.test(text);
}

/** صف وسيلة دفع واحدة داخل مجموعة الاختيار؛ فُصل ليبقى المكوّن ضمن حد طول الدالة. */
function MethodRow({
  method,
  active,
  arabic,
  onSelect,
}: {
  readonly method: MethodMeta;
  readonly active: boolean;
  readonly arabic: boolean;
  readonly onSelect: (key: PaymentMethodKey) => void;
}) {
  const { key, labelAr, labelEn, hintAr, hintEn, noteAr, noteEn, logo: BrandLogo } = method;
  const title = arabic ? labelAr : labelEn;
  const hint = arabic ? hintAr : hintEn;
  const note = arabic ? noteAr : noteEn;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      className={cx(styles.row, active && styles.selected)}
      onClick={() => {
        onSelect(key);
      }}
    >
      <div className={styles.rowMain}>
        <div className={styles.rowStart}>
          <span className={styles.radioRing} aria-hidden="true">
            {active ? <span className={styles.radioCore} /> : null}
          </span>
          <div className={styles.rowText}>
            <span className={styles.rowTitle}>{title}</span>
            <span className={styles.rowHint}>{hint}</span>
          </div>
        </div>
        <BrandLogo />
      </div>
      {active ? <p className={styles.activeNote}>{note}</p> : null}
    </button>
  );
}

/**
 * قائمة اختيار وسيلة الدفع بأسلوب Stripe / Amazon Checkout: ثنائية اللغة (عربي/إنجليزي)،
 * بشعارات متجهة رسمية وإفصاحات دقيقة متوافقة مع أنظمة التجارة الإلكترونية وساما.
 */
export function PaymentMethodPicker({ labels, bnpl }: PaymentMethodPickerProps) {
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
        {visibleMethods(bnpl).map((method) => (
          <MethodRow
            key={method.key}
            method={method}
            active={method.key === selected}
            arabic={arabic}
            onSelect={setSelected}
          />
        ))}
      </div>

      <p className={styles.secureNote}>
        <Icon name="shield" />
        <span>{labels.secureNote}</span>
      </p>
    </section>
  );
}
