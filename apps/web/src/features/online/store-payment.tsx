import { bnplAvailability } from "@masar/payments";
import { installmentsFor } from "@/config/installments";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PaymentBrandLogos } from "@/components/ui/payment-brand-logos";
import type { PayMethod } from "@/config/payments";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { periodText } from "@/i18n/dictionaries/online-period-ar";
import { fill } from "@/i18n/fill";
import { enterAfterPayment } from "@/server/online/auth-actions";
import { enterPreview, settlePreview, startOnlinePayment } from "@/server/online/purchase-actions";
import { readPurchaseView, type PurchaseView } from "@/server/online/purchase-view";
import { Card, moneyLabel, Notice } from "./frame";
import { longDate, sanitizeProgramName } from "./online-display";
import { OrderPeriodNotice } from "./period-notice";
import { SIGNED_BEFORE, type InactivePurchaseState, type PurchaseState } from "./purchase-state";
import { InactiveOrder } from "./store-inactive-order";
import { SignedBeforeNotice, SignedContractLink } from "./signed-contract";
import { OnlineCheckoutStepper, STEP_THREE } from "./store-stepper";

function ThankYouLaunchpad({
  programName,
  reference,
  totalLabel,
  preview,
  renewedUntil,
}: {
  readonly programName: string;
  readonly reference: string;
  readonly totalLabel: string;
  readonly preview: boolean;
  /** نهاية الحساب الذي أُضيفت إليه المدة، أو null لاشتراك جديد. */
  readonly renewedUntil: Date | null;
}) {
  return (
    <Card>
      <div className="mo-celebrate" role="status" aria-live="polite">
        <span className="mo-celebrate-icon" aria-hidden="true">
          ✓
        </span>
        <div>
          <h1>{t.accepted}</h1>
          <p>{programName}</p>
        </div>
      </div>
      <div className="mo-receipt-row">
        <div>
          <span>رقم الطلب</span>
          <strong className="mo-reference" dir="ltr">
            {reference}
          </strong>
        </div>
        <div>
          <span>المبلغ المدفوع</span>
          <strong>{totalLabel}</strong>
        </div>
      </div>
      {renewedUntil === null ? (
        <ol className="mo-next-steps" aria-label="وش يصير الحين؟">
          <li>حسابك وخطة يومك الأول جاهزين للدخول الفوري الآن.</li>
          <li>اضغط الزر تحت عشان تفصّل جدولك وتبدأ أول خطوة خلال دقيقة.</li>
          <li>{t.afterPayMail}</li>
        </ol>
      ) : (
        <p data-testid="period-notice">
          <strong>{fill(periodText.linked, { date: longDate(renewedUntil) })}</strong>
        </p>
      )}
      <EnterAfterPayment
        preview={preview}
        label={renewedUntil === null ? t.enter : periodText.linkedEnter}
      />
    </Card>
  );
}

/** طلب يُدفع الآن: وحده يعرض أزرار الدفع. */
function PayableOrder({
  view: { purchase, state, method },
  preview,
  status,
}: {
  readonly view: PurchaseView;
  readonly preview: boolean;
  readonly status: boolean;
}) {
  return (
    <Card title={preview && !status ? t.payment : t.pending}>
      <p>{sanitizeProgramName(purchase.item.nameAr)}</p>
      <p className="mo-reference" dir="ltr">
        {purchase.order.reference}
      </p>
      <div className="mo-price">
        <strong>{moneyLabel(purchase.order.totalMinor, purchase.order.currency)}</strong>
      </div>
      <OrderPeriodNotice
        accessDays={purchase.offer.accessDays}
        endsAt={purchase.renews?.endsAt ?? null}
      />
      {/* لا يُقال «نؤكد» إلا وجلسة مفتوحة قد يكون دُفع بها */}
      {status && state === "resume" && (
        <p className="mo-meta">جاري تأكيد عملية الدفع — يستغرق التحقق ثوانٍ معدودة فقط.</p>
      )}
      <PayActions preview={preview} method={method} accessDays={purchase.offer.accessDays} />
      {!status && (
        <Link className="mo-link" href="/online/status">
          {t.check}
        </Link>
      )}
    </Card>
  );
}

function isInactive(state: PurchaseState): state is InactivePurchaseState {
  return state !== "ready" && state !== "pay" && state !== "resume";
}

/** تنبيهات الدفع تدعو إلى إعادة المحاولة، فلا تُعرض إلا مع زرها؛ و«جلسة مفتوحة» ما دامت مفتوحة. */
function payNotice(state: PurchaseState, notice: string | undefined): string | undefined {
  if (state === "ready" || (state === "pay" && notice === "session_open")) return undefined;
  return notice;
}

export async function Payment({
  preview,
  status,
  notice,
}: {
  preview: boolean;
  status: boolean;
  notice?: string | undefined;
}) {
  const view = await readPurchaseView(status, preview);
  if (!view) notFound();
  const { purchase, state } = view;
  const { reference } = purchase.order;
  const programName = sanitizeProgramName(purchase.item.nameAr);
  const signedBefore =
    notice === SIGNED_BEFORE ? <SignedBeforeNotice orderId={purchase.orderId} /> : null;
  if (isInactive(state)) {
    return (
      <div className="mo-narrow">
        {signedBefore}
        <InactiveOrder state={state} programName={programName} reference={reference} />
        <SignedContractLink orderIds={[purchase.orderId]} />
      </div>
    );
  }
  return (
    <div className="mo-narrow">
      {signedBefore}
      <Notice value={payNotice(state, notice)} />
      <OnlineCheckoutStepper activeStep={STEP_THREE} />
      {state === "ready" ? (
        <ThankYouLaunchpad
          programName={programName}
          reference={reference}
          totalLabel={moneyLabel(purchase.order.totalMinor, purchase.order.currency)}
          preview={preview}
          renewedUntil={purchase.renews?.linked ? purchase.renews.endsAt : null}
        />
      ) : (
        <PayableOrder view={view} preview={preview} status={status} />
      )}
      <SignedContractLink orderIds={[purchase.orderId]} />
    </div>
  );
}

function EnterAfterPayment({ preview, label }: { preview: boolean; label: string }) {
  if (preview)
    return (
      <form action={enterPreview}>
        <button className="mo-primary">{label}</button>
      </form>
    );
  return (
    <form action={enterAfterPayment}>
      <button className="mo-primary">{label}</button>
    </form>
  );
}

const RESUME_LABELS: Readonly<Record<PayMethod, string>> = {
  moyasar: `${t.goProvider} (مدى / Apple Pay / Visa)`,
  tabby: t.resumeTabby,
  tamara: t.resumeTamara,
};

export function PayActions({
  preview,
  method,
  accessDays,
}: {
  readonly preview: boolean;
  readonly method: PayMethod;
  readonly accessDays: number;
}) {
  if (preview) {
    return (
      <form className="mo-form" action={settlePreview}>
        <button className="mo-primary" name="outcome" value="paid">
          {t.completePayment}
        </button>
        <button className="mo-secondary" name="outcome" value="failed">
          {t.failPayment}
        </button>
      </form>
    );
  }
  const bnpl = installmentsFor(bnplAvailability(process.env), [{ accessDays }]);
  return (
    <form className="mo-form" action={startOnlinePayment}>
      <button className="mo-primary" name="method" value={method}>
        {RESUME_LABELS[method]}
      </button>
      {method !== "moyasar" && (
        <button className="mo-secondary" name="method" value="moyasar">
          {RESUME_LABELS.moyasar}
        </button>
      )}
      {bnpl.tabby && method !== "tabby" && (
        <button className="mo-secondary" name="method" value="tabby">
          قسّطها على 4 دفعات عبر تابي (Tabby)
        </button>
      )}
      {bnpl.tamara && method !== "tamara" && (
        <button className="mo-secondary" name="method" value="tamara">
          قسّطها على 4 دفعات عبر تمارا (Tamara)
        </button>
      )}
      <PaymentBrandLogos showTabby={bnpl.tabby} showTamara={bnpl.tamara} />
    </form>
  );
}
