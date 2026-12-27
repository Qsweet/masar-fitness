import Link from "next/link";
import { notFound } from "next/navigation";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { daysText } from "@/i18n/dictionaries/online-days-ar";
import { landing, landingPricing } from "@/i18n/dictionaries/online-landing-ar";
import { fill } from "@/i18n/fill";
import { onlineLegal } from "@/i18n/dictionaries/online-legal-ar";
import { sendSignIn } from "@/server/online/auth-actions";
import { DEFAULT_YALLA_CMS, readYallaCms } from "@/server/online/cms";
import { renewalOffer } from "@/server/online/renewal-account";
import { onlineSalesOpen } from "@/server/online/config";
import { currentYallaAgreement } from "@/server/online/legal";
import {
  featuredOffer,
  onlineContentShared,
  onlineListingPrices,
  onlineOffer,
  onlineOffers,
} from "@/server/online/offers";
import { currentTrial } from "@/server/online/trial/session";
import {
  resolveCheckoutPreset,
  resolveVisitorGender,
  type OnlinePresetQuery,
} from "@/server/online/gender";
import { Card, moneyLabel } from "./frame";
import { ProgramLanding } from "./landing";
import { landingPriceLabels, landingTierPrice } from "./landing-price";
import { tierHighlight } from "./landing-tiers";
import { sanitizeProgramName } from "./online-display";
import { OfferCheckoutForm, PresetRecap } from "./store-checkout";
import { PeriodNotice } from "./period-notice";
import { OnlineCheckoutStepper, STEP_TWO } from "./store-stepper";
import { OnlineCheckoutEvent } from "./tracking-events";
import { SupportLink } from "./support-link";
import { TrialPromo } from "./trial/trial-promo";

export { Payment } from "./store-payment";

type SearchRecord = Readonly<Record<string, string | string[] | undefined>>;

function SoldOutCard() {
  return (
    <Card title={t.offer}>
      <p>{t.soldOut}</p>
    </Card>
  );
}

/** المدد بسعر قائمتها من الأقل، وما يُحصَّل من كل واحدة لحساب تكلفة اليوم. */
function catalogTiers(
  offers: Awaited<ReturnType<typeof onlineOffers>>,
  listings: Awaited<ReturnType<typeof onlineListingPrices>>,
) {
  return [...offers]
    .sort((a, b) => a.version.priceMinor - b.version.priceMinor)
    .map(({ version, accessDays }) => {
      const { slug, id, nameAr, summaryAr } = version.product;
      const listing = listings.get(id);
      return {
        cost: { slug, accessDays, payableMinor: listing?.price.amountMinor ?? version.priceMinor },
        view: {
          slug,
          name: sanitizeProgramName(nameAr),
          summary: summaryAr,
          ...landingTierPrice({ ...version, accessDays }, listing),
          accessDays,
          offerHref: `/online/program/${slug}`,
        },
      };
    });
}

export async function Store({ preview, search = {} }: { preview: boolean; search?: SearchRecord }) {
  const [offers, featured, initialGender, cms, listings] = await Promise.all([
    onlineOffers(),
    featuredOffer(),
    resolveVisitorGender(search),
    readYallaCms(),
    onlineListingPrices(),
  ]);
  if (!featured) return <SoldOutCard />;
  const slug = featured.version.product.slug;
  const offer = await onlineOffer(slug);
  const firstSession = offer?.program.sessions[0];
  if (!offer || !firstSession) return <SoldOutCard />;
  const sharedContent = await onlineContentShared(offers.map((entry) => entry.versionId));
  const tiers = catalogTiers(offers, listings);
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
      stickyPrice={fill(landingPricing.sticky, {
        duration: daysText(offer.accessDays),
        price: labels.priceLabel,
      })}
      offerHref={`/online/program/${slug}`}
      questionsTitle={landing.questions}
      preview={preview}
      initialGender={initialGender}
      catalogTiers={tiers.map((tier) => tier.view)}
      sharedContent={sharedContent}
      highlight={tierHighlight({
        tiers: tiers.map((tier) => tier.cost),
        sharedContent,
        cmsBadge: cms.pricing.popularBadge,
        defaultBadge: DEFAULT_YALLA_CMS.pricing.popularBadge,
      })}
      cms={cms}
      trial={<TrialPromo />}
    />
  );
}

type OfferData = NonNullable<Awaited<ReturnType<typeof onlineOffer>>>;

function OfferProgramCard({
  program,
  accessDays,
  gender,
}: {
  readonly program: OfferData["program"];
  readonly accessDays: OfferData["accessDays"];
  readonly gender: OnlinePresetQuery["gender"];
}) {
  return (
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
        <li>{daysText(accessDays)}</li>
        <li>{gender === "female" ? "مخصّص للنساء" : "مخصّص للرجال"}</li>
        <li>{t.gear}</li>
      </ul>
    </Card>
  );
}

/** بريد يُملأ مسبقًا: لمن يجدد بريد اشتراكه، ولمن في تجربته بريدها ليتطابقا عند الشراء. */
async function knownEmail(renewal: Awaited<ReturnType<typeof renewalOffer>>): Promise<string> {
  return renewal?.kind === "renews" ? renewal.email : ((await currentTrial())?.email ?? "");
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
  const [offer, preset, legalVersions] = await Promise.all([
    onlineOffer(slug),
    resolveCheckoutPreset(search),
    currentYallaAgreement(),
  ]);
  if (!offer) notFound();
  const { version, quote, termsVersion, accessDays, program } = offer;
  const renewal = await renewalOffer(accessDays);
  return (
    <>
      {preview ? null : (
        <OnlineCheckoutEvent slug={slug} name={version.product.nameAr} total={quote.total} />
      )}
      <OnlineCheckoutStepper activeStep={STEP_TWO} />
      <header className="mo-heading">
        <p className="mo-kicker">{t.offer}</p>
        <h1>{sanitizeProgramName(version.product.nameAr)}</h1>
        <p>خطتك جاهزة — كمّل بياناتك خلال 30 ثانية وابدأ يومك الأول فوراً.</p>
        <PresetRecap preset={preset} />
      </header>
      <div className="mo-grid mo-checkout">
        <OfferProgramCard program={program} accessDays={accessDays} gender={preset.gender} />
        <Card title={preview ? t.demoBuy : t.buy}>
          <div className="mo-price">
            <strong>{moneyLabel(quote.total.amountMinor, quote.total.currency)}</strong>
            <small>{t.priceTax}</small>
          </div>
          <PeriodNotice accessDays={accessDays} renewal={renewal} />
          <details className="mo-terms">
            <summary>{onlineLegal.programTerms}</summary>
            <p>{program.terms}</p>
          </details>
          {onlineSalesOpen() ? (
            <OfferCheckoutForm
              slug={slug}
              versionId={offer.versionId}
              termsVersion={termsVersion}
              legalVersions={legalVersions}
              amountMinor={quote.total.amountMinor}
              preview={preview}
              preset={preset}
              email={await knownEmail(renewal)}
            />
          ) : (
            <p>{t.soldOut}</p>
          )}
        </Card>
      </div>
    </>
  );
}

export function SignIn({ preview }: { preview: boolean }) {
  return (
    <div className="mo-narrow">
      <Card level={1} title={t.authHeading}>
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
            <SupportLink />
          </>
        )}
      </Card>
    </div>
  );
}
