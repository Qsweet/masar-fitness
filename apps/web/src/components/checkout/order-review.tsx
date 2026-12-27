// أولًا عمدًا: بعد أنماط الزر يدمجهما المُجمِّع في ملف واحد تحمّله الرئيسية (ميزانية CSS، القرار 204)
import summaryStyles from "./quote-summary.module.css";
import type { ReactNode } from "react";
import { MemberQrPass } from "@/components/account/member-qr-pass";
import { PrintReceiptButton } from "@/components/checkout/print-receipt-button";
import { buttonClass, ButtonLink } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import type { Dictionary } from "@/i18n/dictionaries";
import { cx } from "@/lib/cx";
import type { AnnualNotice } from "@/server/checkout/annual-notice";
import type { ReviewView } from "./review-view";
import { LineList, Totals } from "./totals";
import styles from "./order-review.module.css";

interface OrderReviewProps {
  readonly view: ReviewView;
  readonly labels: Dictionary["checkout"];
  /** قسم الدفع حين يُضبط مزوّد: يحل محل «الخطوة التالية». غائب ⇒ الصفحة كما كانت. */
  readonly payment?: ReactNode;
  /** معاينة الشراء: الطلب تجريبي، فلا خطوة دفع ولا رسالة برقمه إلى النادي. */
  readonly preview?: boolean;
  /** مشتري باقة أقصر من سنة: مزايا السنوي تتوقف يوم الدفع. */
  readonly annualNotice?: AnnualNotice | null;
  /** طلب خدمة (القرار 181): جلساتها بعد الدفع مكان بطاقة دخول الاشتراك، وقواعدها قبله. */
  readonly service?: OrderServiceView | null;
  /** نسخة العقد الموقّع مع الطلب (القرار 183)؛ غائبة لطلب بلا عقد. */
  readonly contract?: OrderContractPart | null;
}

interface OrderContractPart {
  readonly href: string;
  readonly label: string;
  /** عاد نموذج الطلب بتوقيع آخر: الطلب قائم بتوقيعه الأول. */
  readonly notice: { readonly text: string; readonly contact: string } | null;
}

export interface OrderServiceView {
  readonly paidText: string;
  readonly content: ReactNode;
}

function Buyer({ view, labels, contract = null }: OrderReviewProps) {
  const { review } = labels;
  return (
    <section aria-labelledby="buyer-title" className={styles.panel}>
      <h2 id="buyer-title" className={styles.panelTitle}>
        {review.buyer}
      </h2>
      <dl className={styles.facts}>
        <div>
          <dt>{review.name}</dt>
          <dd>{view.customerName}</dd>
        </div>
        <div>
          <dt>{review.mobile}</dt>
          <dd dir="ltr">{view.maskedPhone}</dd>
        </div>
        <div>
          <dt>{review.status}</dt>
          <dd>
            <span className={styles.status} data-state={view.state}>
              {view.statusText}
            </span>
          </dd>
        </div>
      </dl>
      {view.deadline === undefined ? null : <p className={styles.deadline}>{view.deadline}</p>}
      {contract === null ? null : (
        <ButtonLink href={contract.href} variant="outline">
          {contract.label}
        </ButtonLink>
      )}
    </section>
  );
}

/** أول ما في الصفحة: لا طلب ثانيًا، وباسم من وُقّع، وكيف يُصحَّح. */
function SignedNotice({ view, contract }: OrderReviewProps) {
  const notice = contract?.notice ?? null;
  return notice === null ? null : (
    <section role="status" className={styles.panel} data-testid="signed-notice">
      <p>{notice.text}</p>
      <ButtonLink href={view.whatsappHref} external>
        {notice.contact}
      </ButtonLink>
    </section>
  );
}

/** الخطوة التالية بصدق: لا زر دفع ولا محاكاة. المعلّق واتساب برقم الطلب، والمنتهي بدء جديد. */
function NextStep(props: OrderReviewProps) {
  const { view, labels } = props;
  const { review } = labels;
  if (props.preview === true) {
    return (
      <section role="status" aria-labelledby="next-title" className={styles.panel}>
        <h2 id="next-title" className={styles.panelTitle}>
          {review.nextTitle}
        </h2>
        <p>{review.previewNotice}</p>
      </section>
    );
  }
  if (view.state === "expired") {
    return (
      <section aria-labelledby="next-title" className={styles.panel}>
        <h2 id="next-title" className={styles.panelTitle}>
          {review.nextTitle}
        </h2>
        <ButtonLink href={view.restartHref}>{review.startAgain}</ButtonLink>
      </section>
    );
  }
  return (
    <section aria-labelledby="next-title" className={styles.panel}>
      <h2 id="next-title" className={styles.panelTitle}>
        {review.nextTitle}
      </h2>
      {view.state === "pending" ? <p>{review.paymentUnavailable}</p> : null}
      <ButtonLink href={view.whatsappHref} external>
        {review.whatsapp}
      </ButtonLink>
    </section>
  );
}

function Lines({ view, labels }: OrderReviewProps) {
  return (
    <section aria-labelledby="lines-title" className={summaryStyles.summary}>
      <h2 id="lines-title" className={summaryStyles.title}>
        {labels.review.lines}
      </h2>
      <LineList
        lines={view.lines}
        renderExtra={(line) => (
          <>
            {line.benefits.length === 0 ? null : (
              <span className={summaryStyles.benefits}>
                {labels.review.includes}: {line.benefits.join(" / ")}
              </span>
            )}
            {line.startRule === undefined ? null : (
              <span className={summaryStyles.note}>{line.startRule}</span>
            )}
            {line.passValidity === undefined ? null : (
              <span className={summaryStyles.note} data-testid="pass-validity">
                {line.passValidity}
              </span>
            )}
          </>
        )}
      />
      <Totals discounts={view.discounts} totals={view.totals} labels={labels.summary} />
    </section>
  );
}

function PaidCelebrationBanner({
  customerName,
  isArabic,
  paidText,
}: {
  readonly customerName: string;
  readonly isArabic: boolean;
  /** نص الخدمة بدل ذكر بطاقة الدخول التي لا تخصها. */
  readonly paidText: string | undefined;
}) {
  return (
    <section className={styles.celebration} role="status" aria-live="polite">
      <span className={styles.celebrationIcon} aria-hidden="true">
        <Icon name="check" />
      </span>
      <div className={styles.celebrationCopy}>
        <strong>
          {isArabic
            ? `أهلاً بك يا ${customerName} — تم تأكيد طلبك بنجاح!`
            : `Welcome, ${customerName} — your order is confirmed!`}
        </strong>
        <p>
          {paidText ??
            (isArabic
              ? "بطاقة الدخول بالـ QR جاهزة أدناه للاستخدام الفوري، وحُفظت نسخة الفاتورة في سجلك."
              : "Your QR entry pass is ready below for immediate use, and your receipt is saved.")}
        </p>
        <div>
          <PrintReceiptButton
            label={isArabic ? "طباعة / حفظ الفاتورة PDF" : "Print / Save Receipt PDF"}
            className={buttonClass("outline")}
          />
        </div>
      </div>
    </section>
  );
}

/** مراجعة الطلب من لقطته: احتفالية التأكيد للمدفوع، ثم رقم الطلب وبطاقة QR، ثم البيانات والخطوة التالية. */
export function OrderReview(props: OrderReviewProps) {
  const { view, labels, service = null } = props;
  const isArabic = /[\u0600-\u06FF]/u.test(labels.review.reference);
  return (
    <div className={cx("container", styles.review)}>
      <div className={styles.main}>
        <SignedNotice {...props} />
        {view.state === "paid" ? (
          <PaidCelebrationBanner
            customerName={view.customerName}
            isArabic={isArabic}
            paidText={service?.paidText}
          />
        ) : null}
        <p className={styles.reference}>
          <span className={styles.referenceLabel}>{labels.review.reference}</span>
          <span className={styles.referenceValue} dir="ltr" data-testid="order-reference">
            {view.reference}
          </span>
        </p>
        {service?.content}
        {view.state === "paid" && service === null ? (
          <MemberQrPass
            code={`MASAR:${view.reference}`}
            memberName={view.customerName}
            note={view.statusText}
            isArabic={isArabic}
          />
        ) : null}
        <Buyer {...props} />
        {props.annualNotice ? (
          <p role="note" className={styles.panel} data-testid="annual-notice">
            {labels.review.annualPerks[props.annualNotice]}
          </p>
        ) : null}
        {props.view.passNotice ? (
          <p role="note" className={styles.panel} data-testid="pass-notice">
            {labels.passNotice}
          </p>
        ) : null}
        {props.payment ?? <NextStep {...props} />}
      </div>
      <Lines {...props} />
    </div>
  );
}
