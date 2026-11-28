import { PAYMENT_MARK_IDS, SOCIAL_IDS, type SettingValues } from "@masar/domain";
import Image from "next/image";
import { Icon } from "@/components/ui/icon";
import { PAYMENT_MARK_LOGOS } from "@/config/payment-marks";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { cx } from "@/lib/cx";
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

/**
 * شعارات طرق الدفع التي فعّلها المالك في `club.paymentMarks`، على بلاطات بيضاء متساوية. ما له ملف شعار
 * رسمي يُرسم به، وما سواه باسمه (التحويل البنكي بأيقونة).
 */
export function PaymentMarks({
  marks,
  dictionary,
}: {
  readonly marks: SettingValues["club.paymentMarks"];
  readonly dictionary: Dictionary;
}) {
  const names = dictionary.footer.paymentMarks;
  const shown = PAYMENT_MARK_IDS.filter((id) => marks[id]);
  if (shown.length === 0) {
    return null;
  }
  return (
    <ul className={styles.payments} aria-label={dictionary.payment.title}>
      {shown.map((id) => {
        const logo = PAYMENT_MARK_LOGOS[id];
        return logo === undefined ? (
          <li key={id} className={cx(styles.mark, styles.bank)}>
            {id === "bank" ? <Icon name="bank" /> : null}
            <span>{names[id]}</span>
          </li>
        ) : (
          <li key={id} className={styles.mark}>
            <Image src={logo} alt={names[id]} unoptimized className={styles.markLogo} />
          </li>
        );
      })}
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
