import Link from "next/link";
import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import type { MemberHint, QuoteView } from "./quote-view";
import { LineList, Totals } from "./totals";
import styles from "./quote-summary.module.css";

interface QuoteSummaryProps {
  readonly view: QuoteView;
  readonly labels: Dictionary["checkout"]["summary"];
}

/** سعر المشتركين قبل الإجمالي: يراه المشترك قبل أن يدفع السعر المعلن. */
function MemberPriceHint({ hint }: { readonly hint: MemberHint }) {
  return (
    <div className={styles.memberHint} data-testid="member-hint">
      <p>{hint.text}</p>
      {hint.link === null ? null : (
        <Link href={hint.link.href} prefetch={false} className={buttonClass("outline")}>
          {hint.link.label}
        </Link>
      )}
    </div>
  );
}

/**
 * ملخص الطلب قبل الجوال: كل رقم محسوب على الخادم بمحرك الطلب نفسه. منطقة حية: تحديث
 * الخيارات يعيد عرضها فيقرؤها قارئ الشاشة.
 */
export function QuoteSummary({ view, labels }: QuoteSummaryProps) {
  return (
    <section aria-labelledby="quote-summary-title" aria-live="polite" className={styles.summary}>
      <h2 id="quote-summary-title" className={styles.title}>
        {labels.title}
      </h2>
      <LineList lines={view.lines} />
      {view.terms === undefined || view.terms.length === 0 ? null : (
        <ul className={styles.notes} data-testid="package-terms">
          {view.terms.map((term) => (
            <li key={term}>{term}</li>
          ))}
        </ul>
      )}
      {view.passValidity === undefined ? null : (
        <p className={styles.validity} data-testid="pass-validity">
          {view.passValidity}
        </p>
      )}
      {view.member === undefined || view.member === null ? null : (
        <MemberPriceHint hint={view.member} />
      )}
      <Totals discounts={view.discounts} totals={view.totals} labels={labels} />
      {view.startRule === undefined && view.notes.length === 0 ? null : (
        <ul className={styles.notes}>
          {view.startRule === undefined ? null : <li>{view.startRule}</li>}
          {view.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <ul className={styles.trustList} aria-label={labels.trust.label}>
        <li>
          <Icon name="lock" />
          <span>{labels.trust.encryption}</span>
        </li>
        <li>
          <Icon name="shield" />
          <span>{labels.trust.cards}</span>
        </li>
      </ul>
    </section>
  );
}
