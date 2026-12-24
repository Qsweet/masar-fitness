import { findLiveAttemptProvider } from "@masar/db";
import { bnplAvailability } from "@masar/payments";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PaymentBrandLogos } from "@/components/ui/payment-brand-logos";
import { payMethodOf, type PayMethod } from "@/config/payments";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { enterAfterPayment } from "@/server/online/auth-actions";
import { readPurchase } from "@/server/online/auth";
import { onlineSalesOpen } from "@/server/online/config";
import { enterPreview, settlePreview, startOnlinePayment } from "@/server/online/purchase-actions";
import { requestIp } from "@/server/checkout/throttle";
import { getDb } from "@/server/db";
import { allowPaymentCheck } from "@/server/payments/throttle";
import { verifyOrderPayment } from "@/server/payments/verify";
import { Card, moneyLabel, Notice } from "./frame";
import { sanitizeProgramName } from "./online-display";
import { purchaseState } from "./purchase-state";
import { InactiveOrder } from "./store-inactive-order";
import { OnlineCheckoutStepper, STEP_THREE } from "./store-stepper";
import { SupportLink } from "./support-link";

type Purchase = NonNullable<Awaited<ReturnType<typeof readPurchase>>>;

async function purchaseStatus(verify: boolean) {
  const purchase = await readPurchase();
  if (!purchase) notFound();
  if (!verify || purchase.order.status !== "pending_payment") return purchase;
  if (allowPaymentCheck(await requestIp())) {
    await verifyOrderPayment(purchase.orderId);
  }
  return (await readPurchase()) ?? purchase;
}

/** طريقة الجلسة المفتوحة: الزر الأساسي يكملها هي، فغيرها مرفوض ما دامت حيّة. */
async function openMethod(orderId: string): Promise<PayMethod> {
  const provider = await findLiveAttemptProvider(getDb(), orderId);
  return provider === null ? "moyasar" : payMethodOf(provider);
}

function ThankYouLaunchpad({
  programName,
  reference,
  totalLabel,
  preview,
}: {
  readonly programName: string;
  readonly reference: string;
  readonly totalLabel: string;
  readonly preview: boolean;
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
      <ol className="mo-next-steps" aria-label="وش يصير الحين؟">
        <li>حسابك وخطة يومك الأول جاهزين للدخول الفوري الآن.</li>
        <li>اضغط الزر تحت عشان تفصّل جدولك وتبدأ أول خطوة خلال دقيقة.</li>
        <li>{t.afterPayMail}</li>
      </ol>
      <EnterAfterPayment preview={preview} />
    </Card>
  );
}

/** طلب معلّق قابل للدفع وحده يعرض أزرار الدفع. البيع المغلق يرفض البدء، فلا يُعرض زر ينتهي بصفحة 404. */
async function PendingOrder({
  purchase,
  preview,
  status,
}: {
  readonly purchase: Purchase;
  readonly preview: boolean;
  readonly status: boolean;
}) {
  const method = preview ? "moyasar" : await openMethod(purchase.orderId);
  const canPay = preview || onlineSalesOpen();
  return (
    <Card title={preview && !status ? t.payment : t.pending}>
      <p>{sanitizeProgramName(purchase.item.nameAr)}</p>
      <p className="mo-reference" dir="ltr">
        {purchase.order.reference}
      </p>
      <div className="mo-price">
        <strong>{moneyLabel(purchase.order.totalMinor, purchase.order.currency)}</strong>
      </div>
      {status && (
        <p className="mo-meta">جاري تأكيد عملية الدفع — يستغرق التحقق ثوانٍ معدودة فقط.</p>
      )}
      {canPay ? (
        <PayActions preview={preview} method={method} />
      ) : (
        <>
          <p>{t.serviceOff}</p>
          <SupportLink />
        </>
      )}
      {!status && (
        <Link className="mo-link" href="/online/status">
          {t.check}
        </Link>
      )}
    </Card>
  );
}

export async function Payment({
  preview,
  status,
  notice,
}: {
  preview: boolean;
  status: boolean;
  /** تنبيهات الدفع تدعو إلى إعادة المحاولة، فلا تُعرض إلا على طلب يُدفع. */
  notice?: string | undefined;
}) {
  const purchase = await purchaseStatus(status && !preview);
  const state = purchaseState(purchase, new Date());
  const { reference } = purchase.order;
  const programName = sanitizeProgramName(purchase.item.nameAr);
  if (state !== "ready" && state !== "pending") {
    return (
      <div className="mo-narrow">
        <InactiveOrder state={state} programName={programName} reference={reference} />
      </div>
    );
  }
  return (
    <div className="mo-narrow">
      {state === "pending" && <Notice value={notice} />}
      <OnlineCheckoutStepper activeStep={STEP_THREE} />
      {state === "ready" ? (
        <ThankYouLaunchpad
          programName={programName}
          reference={reference}
          totalLabel={moneyLabel(purchase.order.totalMinor, purchase.order.currency)}
          preview={preview}
        />
      ) : (
        <PendingOrder purchase={purchase} preview={preview} status={status} />
      )}
    </div>
  );
}

function EnterAfterPayment({ preview }: { preview: boolean }) {
  if (preview)
    return (
      <form action={enterPreview}>
        <button className="mo-primary">{t.enter}</button>
      </form>
    );
  return (
    <form action={enterAfterPayment}>
      <button className="mo-primary">{t.enter}</button>
    </form>
  );
}

const RESUME_LABELS: Readonly<Record<PayMethod, string>> = {
  moyasar: `${t.goProvider} (مدى / Apple Pay / Visa)`,
  tabby: t.resumeTabby,
  tamara: t.resumeTamara,
};

export function PayActions({ preview, method }: { preview: boolean; method: PayMethod }) {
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
  const bnpl = bnplAvailability(process.env);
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
