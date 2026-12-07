import { randomUUID } from "node:crypto";
import { isDigitalEnrollmentActive } from "@masar/domain";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { enterAfterPayment, sendSignIn } from "@/server/online/auth-actions";
import { readPurchase } from "@/server/online/auth";
import { onlineSalesOpen } from "@/server/online/config";
import { onlineOffer, onlineOffers } from "@/server/online/offers";
import {
  buyOnline,
  enterPreview,
  settlePreview,
  startOnlinePayment,
} from "@/server/online/purchase-actions";
import { requestIp } from "@/server/checkout/throttle";
import { allowPaymentCheck } from "@/server/payments/throttle";
import { verifyOrderPayment } from "@/server/payments/verify";
import { Card, moneyLabel } from "./frame";
import { ProgramLanding, landingPhoto } from "./landing";
import { landingPriceLabels } from "./landing-price";

export async function Store({ preview }: { preview: boolean }) {
  const offers = await onlineOffers();
  const featured = offers.find((offer) => offer.version.product.slug === "be-strong") ?? offers[0];
  if (!featured)
    return (
      <Card title={t.offer}>
        <p>{t.soldOut}</p>
      </Card>
    );
  const slug = featured.version.product.slug;
  const offer = await onlineOffer(slug);
  const firstSession = offer?.program.sessions[0];
  if (!offer || !firstSession)
    return (
      <Card title={t.offer}>
        <p>{t.soldOut}</p>
      </Card>
    );
  const remaining = offers.filter((entry) => entry.version.product.slug !== slug);
  const labels = landingPriceLabels(
    offer.quote.total.amountMinor,
    offer.quote.total.currency,
    offer.accessDays,
  );
  return (
    <>
      <ProgramLanding
        name={offer.version.product.nameAr}
        accessDays={offer.accessDays}
        {...labels}
        sessions={offer.program.sessions}
        offerHref={`/online/program/${slug}`}
        heroImage={<Image {...landingPhoto} sizes="(min-width: 54rem) 50vw, 100vw" />}
        firstSession={firstSession}
        preview={preview}
      />
      {remaining.length > 0 && (
        <section className="mo-section" aria-label={t.offer}>
          <div className="mo-grid">
            {remaining.map(({ version }) => (
              <Card key={version.product.slug} title={version.product.nameAr}>
                <Link className="mo-link" href={`/online/program/${version.product.slug}`}>
                  {t.shop}
                </Link>
              </Card>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function OfferCheckoutForm({
  slug,
  versionId,
  termsVersion,
  amountMinor,
  preview,
}: {
  readonly slug: string;
  readonly versionId: string;
  readonly termsVersion: string;
  readonly amountMinor: number;
  readonly preview: boolean;
}) {
  return (
    <form className="mo-form" action={buyOnline}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="version" value={versionId} />
      <input type="hidden" name="terms" value={termsVersion} />
      <input type="hidden" name="idem" value={randomUUID()} />
      <input type="hidden" name="amount" value={amountMinor} />
      {preview ? <input type="hidden" name="agreement" value="yes" /> : <BuyerFields />}
      <button className="mo-primary">{preview ? t.demoBuy : t.buy}</button>
    </form>
  );
}

export async function Offer({ slug, preview }: { slug: string; preview: boolean }) {
  const offer = await onlineOffer(slug);
  if (!offer) notFound();
  const { version, quote, termsVersion, accessDays, program } = offer;
  return (
    <>
      <header className="mo-heading">
        <p className="mo-kicker">{t.offer}</p>
        <h1>{version.product.nameAr}</h1>
        <p>{version.product.summaryAr}</p>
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
            <li>{t.audience}</li>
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
            />
          ) : (
            <p>{t.soldOut}</p>
          )}
        </Card>
      </div>
    </>
  );
}

function BuyerFields() {
  return (
    <>
      <label>
        {t.name}
        <input name="name" autoComplete="name" maxLength={120} required />
      </label>
      <label>
        كوبون خصم (اختياري)
        <input name="coupon" autoComplete="off" maxLength={32} placeholder="اختياري — إن وجد" dir="ltr" />
      </label>
      <label>
        {t.email}
        <input name="email" type="email" autoComplete="email" maxLength={254} required />
      </label>
      <label>
        {t.mobile}
        <input name="mobile" type="tel" autoComplete="tel" maxLength={32} required />
      </label>
      <label className="mo-tick">
        <input type="checkbox" name="adult" value="yes" required />
        {t.age}
      </label>
      <label className="mo-tick">
        <input type="checkbox" name="agreement" value="yes" required />
        {t.terms}
      </label>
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

export async function Payment({ preview, status }: { preview: boolean; status: boolean }) {
  const purchase = await purchaseStatus(status && !preview);
  const ready = isReady(purchase);
  const title = ready ? t.accepted : preview && !status ? t.payment : t.pending;
  return (
    <div className="mo-narrow">
      <Card title={title}>
        <p>{purchase.item.nameAr}</p>
        <p className="mo-reference" dir="ltr">
          {purchase.order.reference}
        </p>
        <div className="mo-price">
          <strong>{moneyLabel(purchase.order.totalMinor, purchase.order.currency)}</strong>
        </div>
        {ready ? (
          <EnterAfterPayment preview={preview} email={purchase.email} />
        ) : (
          <PayActions preview={preview} />
        )}
        {!status && (
          <Link className="mo-link" href="/online/status">
            {t.check}
          </Link>
        )}
      </Card>
    </div>
  );
}

function EnterAfterPayment({ preview, email }: { preview: boolean; email: string }) {
  if (preview)
    return (
      <form action={enterPreview}>
        <button className="mo-primary">{t.enter}</button>
      </form>
    );
  return (
    <div className="mo-actions">
      <form action={enterAfterPayment}>
        <button className="mo-primary">{t.enter}</button>
      </form>
      <form action={sendSignIn}>
        <input type="hidden" name="email" value={email} />
        <button className="mo-secondary">{t.linkRequest}</button>
      </form>
    </div>
  );
}

function PayActions({ preview }: { preview: boolean }) {
  if (preview)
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
  return (
    <form action={startOnlinePayment}>
      <button className="mo-primary">{t.goProvider}</button>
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
