import type { OrderContractView } from "@masar/db";
import type { ReactNode } from "react";
import { PrintReceiptButton } from "@/components/checkout/print-receipt-button";
import { formatDateTime } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { contractText } from "@/server/contract/text";
import { ContractText } from "./legal-text";
import styles from "./signed-copy.module.css";

interface SignedCopyProps {
  readonly contract: Pick<OrderContractView, "content" | "signerName" | "signedAt" | "version">;
  readonly labels: Dictionary["contract"]["copy"];
  readonly reference: string;
  readonly timeZone: string;
  /** لغة الصفحة: للتسميات والتاريخ. */
  readonly locale: Locale;
  /** اللغة التي وُقّع بها: نص العقد يُعرض بها ولو فُتحت الصفحة بلغة أخرى. */
  readonly signedLocale: Locale;
  readonly unpaid: boolean;
  /** صنف زر الطباعة بهوية الصفحة؛ غائب ⇒ بلا زر. */
  readonly printClass: string;
  /** روابط الصفحة (العودة). لا تُطبع. */
  readonly children?: ReactNode;
}

/**
 * النسخة الموقّعة: النص المحفوظ مع الطلب لا المنشور الآن، ومعه الاسم والوقت ورقم النسخة كاملًا. بلا أسماء بنود
 * الطلب: الورقة تُطبع وتُرسل، وخدمة التأهيل شأن صاحبها.
 */
export function SignedCopy(props: SignedCopyProps) {
  const { contract, labels, locale } = props;
  const facts: readonly (readonly [string, ReactNode])[] = [
    [labels.order, <bdi key="order">{props.reference}</bdi>],
    [labels.signer, <bdi key="signer">{contract.signerName}</bdi>],
    [labels.signedAt, formatDateTime(contract.signedAt, props.timeZone, locale)],
    [
      labels.version,
      <span key="version" dir="ltr" className={styles.version}>
        {contract.version}
      </span>,
    ],
  ];
  return (
    <article className={styles.copy} data-testid="signed-contract">
      <dl className={styles.facts}>
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {props.unpaid ? <p className={styles.unpaid}>{labels.unpaid}</p> : null}
      <div className={styles.body}>
        <ContractText text={contractText(contract)} locale={props.signedLocale} heading="h2" />
      </div>
      <div className={styles.actions}>
        <PrintReceiptButton label={labels.print} className={props.printClass} />
        {props.children}
      </div>
    </article>
  );
}
