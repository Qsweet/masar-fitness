import {
  PAYMENT_MARK_IDS,
  SOCIAL_IDS,
  type PaymentMarkId,
  type SettingValues,
} from "@masar/domain";
import type { BnplAvailability } from "@masar/payments";
import {
  ApplePayLogo,
  BankTransferBadge,
  MadaLogo,
  TabbyLogo,
  TamaraLogo,
} from "@/components/checkout/payment-logos";
import { Icon } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { HoursRow, HoursView } from "./home/hours-view";
import styles from "./site-footer.module.css";

/** الحسابات الاجتماعية من إعداد `club.social`: ما أُدخل رابطه وحده، بترتيب ثابت. */
export function SocialLinks({
  social,
  dictionary,
}: {
  readonly social: SettingValues["club.social"];
  readonly dictionary: Dictionary;
}) {
  const shown = SOCIAL_IDS.filter((id) => social[id] !== "");
  if (shown.length === 0) {
    return null;
  }
  return (
    <ul className={styles.social} aria-label={dictionary.footer.social}>
      {shown.map((id) => (
        <li key={id}>
          <a
            href={social[id]}
            rel="noopener noreferrer"
            aria-label={dictionary.footer.socialNames[id]}
          >
            <Icon name={id} />
          </a>
        </li>
      ))}
    </ul>
  );
}

function HoursList({
  title,
  rows,
}: {
  readonly title: string;
  readonly rows: readonly HoursRow[];
}) {
  return (
    <div className={styles.hoursBlock}>
      <h3 className={styles.subheading}>
        <Icon name="clock" />
        {title}
      </h3>
      <dl>
        {rows.map((row) => (
          <div key={row.days}>
            <dt>{row.days}</dt>
            <dd>
              <bdi>{row.range}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * أوقات النادي والمسبح مختصرةً تحت التواصل، من إعداد `club.hours` كقسم الأوقات. الفترة الخاصة السارية
 * (رمضان، العيد) تحل محل المعتاد وفوقها سطر باسمها ومداها.
 */
export function FooterHours({
  dictionary,
  hours,
}: {
  readonly dictionary: Dictionary;
  readonly hours: HoursView;
}) {
  const { footer } = dictionary;
  return (
    <div className={styles.hours} data-testid="footer-hours">
      {hours.notice === null ? null : <p className={styles.hoursNotice}>{hours.notice}</p>}
      {hours.closed ? null : (
        <>
          <HoursList title={footer.hours} rows={hours.gym} />
          <HoursList title={footer.poolHours} rows={hours.pool} />
        </>
      )}
    </div>
  );
}

function PaymentMarkItem({ id, label }: { readonly id: PaymentMarkId; readonly label: string }) {
  if (id === "mada") {
    return (
      <>
        <span className="sr-only">{label}</span>
        <MadaLogo />
      </>
    );
  }
  if (id === "applePay") {
    return (
      <>
        <span className="sr-only">{label}</span>
        <ApplePayLogo />
      </>
    );
  }
  if (id === "tabby") {
    return (
      <>
        <span className="sr-only">{label}</span>
        <TabbyLogo />
      </>
    );
  }
  if (id === "tamara") {
    return (
      <>
        <span className="sr-only">{label}</span>
        <TamaraLogo />
      </>
    );
  }
  if (id === "bank") {
    return <BankTransferBadge label={label} />;
  }
  return <span className={styles.fallbackMark}>{label}</span>;
}

/**
 * شعارات طرق الدفع التي فعّلها المالك في `club.paymentMarks` بشعارات متجهة رسمية موحدة مع صفحة الدفع.
 * شعار مزوّد التقسيط يحتاج فوق تفعيل المالك مفاتيح المزوّد على الخادم (`bnplAvailability`).
 */
export function shownPaymentMarks(
  marks: SettingValues["club.paymentMarks"],
  bnpl: BnplAvailability,
): readonly PaymentMarkId[] {
  return PAYMENT_MARK_IDS.filter(
    (id) => marks[id] && (id === "tabby" ? bnpl.tabby : id === "tamara" ? bnpl.tamara : true),
  );
}

export function PaymentMarks({
  marks,
  dictionary,
  bnpl,
}: {
  readonly marks: SettingValues["club.paymentMarks"];
  readonly dictionary: Dictionary;
  readonly bnpl: BnplAvailability;
}) {
  const names = dictionary.footer.paymentMarks;
  const shown = shownPaymentMarks(marks, bnpl);
  if (shown.length === 0) {
    return null;
  }
  return (
    <ul className={styles.payments} aria-label={dictionary.payment.title}>
      {shown.map((id) => (
        <li key={id} className={styles.markItem}>
          <PaymentMarkItem id={id} label={names[id]} />
        </li>
      ))}
    </ul>
  );
}

/** السجل التجاري والرقم الضريبي: يظهر الرقم حين أدخله المالك وفعّل عرضه وحده (القرار 50). */
export function LegalIds({
  facts,
  dictionary,
}: {
  readonly facts: SettingValues["club.facts"];
  readonly dictionary: Dictionary;
}) {
  const { footer } = dictionary;
  const lines = [
    facts.showCommercialRegistration && facts.commercialRegistration !== ""
      ? fill(footer.commercialRegistration, { number: facts.commercialRegistration })
      : null,
    facts.showVatNumber && facts.vatNumber !== ""
      ? fill(footer.vatNumber, { number: facts.vatNumber })
      : null,
  ].filter((line) => line !== null);
  if (lines.length === 0) {
    return null;
  }
  return (
    <p className={styles.legalIds} data-testid="footer-legal-ids">
      {lines.map((line) => (
        <bdi key={line}>{line}</bdi>
      ))}
    </p>
  );
}
