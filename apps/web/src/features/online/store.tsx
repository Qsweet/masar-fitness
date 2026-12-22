import { isDigitalEnrollmentActive } from "@masar/domain";
import { bnplAvailability } from "@masar/payments";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PaymentBrandLogos } from "@/components/ui/payment-brand-logos";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { enterAfterPayment, sendSignIn } from "@/server/online/auth-actions";
import { readPurchase } from "@/server/online/auth";
import { readYallaCms } from "@/server/online/cms";
import { onlineSalesOpen } from "@/server/online/config";
import { onlineOffer, onlineOffers } from "@/server/online/offers";
import { resolveCheckoutPreset, resolveVisitorGender } from "@/server/online/gender";
import { enterPreview, settlePreview, startOnlinePayment } from "@/server/online/purchase-actions";
import { requestIp } from "@/server/checkout/throttle";
import { allowPaymentCheck } from "@/server/payments/throttle";
import { verifyOrderPayment } from "@/server/payments/verify";
import { Card, moneyLabel } from "./frame";
import { ProgramLanding, landingPhoto } from "./landing";
import { landingPriceLabels } from "./landing-price";
import { sanitizeProgramName } from "./online-display";
import { OfferCheckoutForm, PresetRecap } from "./store-checkout";

type SearchRecord = Readonly<Record<string, string | string[] | undefined>>;

function SoldOutCard() {
  return (
    <Card title={t.offer}>
      <p>{t.soldOut}</p>
    </Card>
  );
}

export async function Store({ preview, search = {} }: { preview: boolean; search?: SearchRecord }) {
  const [offers, initialGender, cms] = await Promise.all([
    onlineOffers(),
    resolveVisitorGender(search),
    readYallaCms(),
  ]);
  const featured = offers.find((offer) => offer.version.product.slug === "be-strong") ?? offers[0];
  if (!featured) return <SoldOutCard />;
  const slug = featured.version.product.slug;
  const offer = await onlineOffer(slug);
  const firstSession = offer?.program.sessions[0];
  if (!offer || !firstSession) return <SoldOutCard />;
  const catalogTiers = [...offers]
    .sort((a, b) => a.version.priceMinor - b.version.priceMinor)
    .map((entry) => {
      const tierLabels = landingPriceLabels(
        entry.version.priceMinor,
        entry.version.currency,
        entry.accessDays,
      );
      return {
        slug: entry.version.product.slug,
        name: sanitizeProgramName(entry.version.product.nameAr),
        summary: entry.version.product.summaryAr,
        priceLabel: tierLabels.priceLabel,
        perDayLabel: tierLabels.perDayLabel,
        accessDays: entry.accessDays,
        offerHref: `/online/program/${entry.version.product.slug}`,
      };
    });
  const labels = landingPriceLabels(
    offer.quote.total.amountMinor,
    offer.quote.total.currency,
    offer.accessDays,
  );
  return (
    <ProgramLanding
      name={sanitizeProgramName(offer.version.product.nameAr)}
      accessDays={offer.accessDays}
      {...labels}
      sessions={offer.program.sessions}
      offerHref={`/online/program/${slug}`}
      heroImage={<Image {...landingPhoto} sizes="(min-width: 54rem) 50vw, 100vw" />}
      firstSession={firstSession}
      preview={preview}
      initialGender={initialGender}
      catalogTiers={catalogTiers}
      cms={cms}
    />
  );
}

const STEP_ONE = 1;
const STEP_TWO = 2;
const STEP_THREE = 3;

function OnlineCheckoutStepper({
  activeStep,
}: {
  readonly activeStep: typeof STEP_TWO | typeof STEP_THREE;
}) {
  const steps = [
    { num: STEP_ONE, label: "اختيار الباقة" },
    { num: STEP_TWO, label: "بياناتك والدفع" },
    { num: STEP_THREE, label: "التفعيل الفوري" },
  ] as const;
  return (
    <ol className="mo-stepper" aria-label="خطوات الاشتراك">
      {steps.map((s) => {
        const state = s.num < activeStep ? "done" : s.num === activeStep ? "active" : "idle";
        return (
          <li key={s.num} data-state={state}>
            <span className="mo-stepper-dot" aria-hidden="true">
              {state === "done" ? "✓" : s.num}
            </span>
            <span>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export async function Offer({
  slug,
  preview,
  search = {},
}: {
  slug: string;
  preview: boolean;
  search?: SearchRecord;
}) {
  const [offer, preset] = await Promise.all([onlineOffer(slug), resolveCheckoutPreset(search)]);
  if (!offer) notFound();
  const { version, quote, termsVersion, accessDays, program } = offer;
  return (
    <>
      <OnlineCheckoutStepper activeStep={STEP_TWO} />
      <header className="mo-heading">
        <p className="mo-kicker">{t.offer}</p>
        <h1>{sanitizeProgramName(version.product.nameAr)}</h1>
        <p>خطتك جاهزة — كمّل بياناتك خلال 30 ثانية وابدأ يومك الأول فوراً.</p>
        <PresetRecap preset={preset} />
      </header>
      <div className="mo-grid mo-checkout">
        <Card title={t.ready}>
          <ul className="mo-list">
            {program.sessions.map((session) => (
              <li key={session.key}>
                <strong>{session.title}</strong>
                <span>
                  {session.minutes} {t.minute}
                </span>
              </li>
            ))}
          </ul>
          <ul className="mo-pills">
            <li>
              {accessDays} {t.days}
            </li>
            <li>{preset.gender === "female" ? "مخصّص للنساء" : "مخصّص للرجال"}</li>
            <li>{t.gear}</li>
          </ul>
        </Card>
        <Card title={preview ? t.demoBuy : t.buy}>
          <div className="mo-price">
            <strong>{moneyLabel(quote.total.amountMinor, quote.total.currency)}</strong>
            <small>{t.priceTax}</small>
          </div>
          <details className="mo-terms">
            <summary>{t.terms}</summary>
            <p>{program.terms}</p>
          </details>
          {onlineSalesOpen() ? (
            <OfferCheckoutForm
              slug={slug}
              versionId={offer.versionId}
              termsVersion={termsVersion}
              amountMinor={quote.total.amountMinor}
              preview={preview}
              preset={preset}
            />
          ) : (
            <p>{t.soldOut}</p>
          )}
        </Card>
      </div>
    </>
  );
}

async function purchaseStatus(verify: boolean) {
  const purchase = await readPurchase();
  if (!purchase) notFound();
  if (!verify || purchase.order.status !== "pending_payment") return purchase;
  if (allowPaymentCheck(await requestIp())) {
    await verifyOrderPayment(purchase.orderId);
  }
  return (await readPurchase()) ?? purchase;
}

function isReady(purchase: NonNullable<Awaited<ReturnType<typeof readPurchase>>>) {
  return isDigitalEnrollmentActive({
    grantedAt: purchase.grantedAt,
    expiresAt: purchase.expiresAt,
    orderStatus: purchase.order.status,
  });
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
        <li>أرسلنا نسخة رابط الدخول على بريدك الإلكتروني كاحتياط متى احتجتها.</li>
      </ol>
      <EnterAfterPayment preview={preview} />
    </Card>
  );
}

export async function Payment({ preview, status }: { preview: boolean; status: boolean }) {
  const purchase = await purchaseStatus(status && !preview);
  const ready = isReady(purchase);
  const title = preview && !status ? t.payment : t.pending;
  const programName = sanitizeProgramName(purchase.item.nameAr);
  const totalLabel = moneyLabel(purchase.order.totalMinor, purchase.order.currency);
  return (
    <div className="mo-narrow">
      <OnlineCheckoutStepper activeStep={STEP_THREE} />
      {ready ? (
        <ThankYouLaunchpad
          programName={programName}
          reference={purchase.order.reference}
          totalLabel={totalLabel}
          preview={preview}
        />
      ) : (
        <Card title={title}>
          <p>{programName}</p>
          <p className="mo-reference" dir="ltr">
            {purchase.order.reference}
          </p>
          <div className="mo-price">
            <strong>{totalLabel}</strong>
          </div>
          <p className="mo-meta">جاري تأكيد عملية الدفع — يستغرق التحقق ثوانٍ معدودة فقط.</p>
          <PayActions preview={preview} />
          {!status && (
            <Link className="mo-link" href="/online/status">
              {t.check}
            </Link>
          )}
        </Card>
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

function PayActions({ preview }: { preview: boolean }) {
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
      <button className="mo-primary" name="method" value="moyasar">
        {t.goProvider} (مدى / Apple Pay / Visa)
      </button>
      {bnpl.tabby && (
        <button className="mo-secondary" name="method" value="tabby">
          قسّطها على 4 دفعات عبر تابي (Tabby)
        </button>
      )}
      {bnpl.tamara && (
        <button className="mo-secondary" name="method" value="tamara">
          قسّطها على 4 دفعات عبر تمارا (Tamara)
        </button>
      )}
      <PaymentBrandLogos showTabby={bnpl.tabby} showTamara={bnpl.tamara} />
    </form>
  );
}

export function SignIn({ preview }: { preview: boolean }) {
  return (
    <div className="mo-narrow">
      <Card title={t.authHeading}>
        {preview ? (
          <Link className="mo-primary" href="/online">
            {t.demoBuy}
          </Link>
        ) : (
          <>
            <p>{t.authBody}</p>
            <form action={sendSignIn} className="mo-form">
              <label>
                {t.email}
                <input type="email" name="email" autoComplete="email" maxLength={254} required />
              </label>
              <button className="mo-primary">{t.linkRequest}</button>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}
