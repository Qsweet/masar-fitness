import type { OnlineGender } from "@masar/domain";
import { buildOfferHref } from "./landing-options";
import type { LandingGoalId } from "./landing-v6-sections";
import Image from "next/image";
import { cx } from "@/lib/cx";
import type { YallaCmsConfig } from "@/server/online/cms";
import { daysText } from "@/i18n/dictionaries/online-days-ar";
import { landingPricing as t } from "@/i18n/dictionaries/online-landing-ar";
import { fill } from "@/i18n/fill";
import durations from "./landing-durations.module.css";
import type { LandingTierOffer, TierHighlight } from "./landing-tiers";
import styles from "./landing-v6.module.css";

interface PricingProps {
  readonly catalogTiers: readonly LandingTierOffer[];
  /** كل المدد بالمحتوى نفسه: قائمة مزايا واحدة، والبطاقات بلا مزايا. */
  readonly sharedContent: boolean;
  readonly highlight: TierHighlight | null;
  readonly preview: boolean;
  readonly gender: OnlineGender;
  readonly goal: LandingGoalId;
  readonly cmsPricing: YallaCmsConfig["pricing"];
}

const TRUST_PILLARS = [
  {
    title: "متوافق مع رؤية المملكة 2030",
    sub: "داعم لبرنامج جودة الحياة ورفع نسبة ممارسة الرياضة للرجال والنساء.",
  },
  {
    title: "خصوصية 100% على جهازك",
    sub: "تحليل الكاميرا يتم محلياً بالكامل — صفر فيديو أو صور تُرفع لأي سيرفر.",
  },
  {
    title: "مدربون ومدربات معتمدون",
    sub: "إشراف بشري حقيقي ومراجعة دورية لقياساتك وأسئلتك الخاصة.",
  },
  {
    title: "دفع سعودي آمن وموثوق",
    sub: "مدى، Apple Pay، فيزا وماستركارد — دفعة واحدة بلا تجديد تلقائي.",
  },
] as const;

function buildDbTiers(props: PricingProps) {
  const { catalogTiers, preview, gender, goal, cmsPricing, sharedContent, highlight } = props;
  const tierFeatures = [
    cmsPricing.tier1Features,
    cmsPricing.tier2Features,
    cmsPricing.tier3Features,
  ] as const;
  const listed = catalogTiers.length > 1 && !sharedContent;
  return catalogTiers.map((offer, idx) => {
    const featured = offer.slug === highlight?.slug;
    const duration = daysText(offer.accessDays);
    const cta = (featured ? t.start : t.subscribe)[gender];
    return {
      id: offer.slug,
      name: offer.name,
      sub: sharedContent ? duration : offer.summary || fill(t.fullAccess, { duration }),
      price: offer.priceLabel,
      was: offer.wasPriceLabel,
      period: offer.perDayLabel
        ? `· ${fill(t.perDay, { price: offer.perDayLabel })}`
        : `/ ${duration}`,
      featured,
      badge: featured ? highlight.badge : null,
      cta: preview ? t.tryTier : cta,
      href: buildOfferHref(offer.offerHref, gender, goal),
      items: listed ? (tierFeatures[idx] ?? []) : [],
    };
  });
}

function TierCard({ tier }: { readonly tier: ReturnType<typeof buildDbTiers>[number] }) {
  return (
    <article className={cx(styles.tierCard, tier.featured && styles.tierFeatured)}>
      {tier.badge !== null && <span className={styles.popularBadge}>{tier.badge}</span>}
      <div className={styles.tierHead}>
        <h3>{tier.name}</h3>
        <p>{tier.sub}</p>
      </div>
      <div className={styles.tierPrice}>
        {tier.was !== null && <s className={styles.tierWas}>{tier.was}</s>}
        <strong>{tier.price}</strong>
        <span>{tier.period}</span>
      </div>
      {tier.items.length > 0 && <FeatureList items={tier.items} className={styles.tierList} />}
      <a href={tier.href} className={cx(styles.tierBtn, tier.featured && styles.tierBtnFeatured)}>
        {tier.cta}
      </a>
    </article>
  );
}

function FeatureList({
  items,
  className,
}: {
  readonly items: readonly string[];
  readonly className: string | undefined;
}) {
  return (
    <ul className={className}>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function PricingTiersSection(props: PricingProps) {
  const { cmsPricing, sharedContent } = props;
  return (
    <section id="subscribe" aria-labelledby="pricing-title">
      <div className={styles.sectionHead}>
        <h2 id="pricing-title" className={styles.sectionTitle}>
          {cmsPricing.title}
        </h2>
        <span className={styles.sectionTitleBar} aria-hidden="true" />
        <p className={styles.sectionSub}>{cmsPricing.subtitle}</p>
      </div>
      {sharedContent && (
        <div className={durations.shared} data-testid="shared-features">
          <h3>{t.sharedTitle}</h3>
          <FeatureList items={cmsPricing.tier2Features} className={durations.sharedList} />
        </div>
      )}
      <div className={sharedContent ? durations.grid : styles.pricingGrid}>
        {buildDbTiers(props).map((tier) => (
          <TierCard key={tier.id} tier={tier} />
        ))}
      </div>
    </section>
  );
}

export function Vision2030TrustStrip() {
  return (
    <section aria-label="ضمانات وموثوقية يلا ستارت">
      <div className={styles.trustGrid}>
        {TRUST_PILLARS.map((item) => (
          <div key={item.title} className={styles.trustItem}>
            <strong>{item.title}</strong>
            <span>{item.sub}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function BottomDarkCtaBanner({
  offerHref,
  isF,
  bottomCta,
}: {
  readonly offerHref: string;
  readonly isF: boolean;
  readonly bottomCta: YallaCmsConfig["bottomCta"];
}) {
  return (
    <section className={styles.bottomBanner} aria-labelledby="bottom-cta-title">
      <div className={styles.bottomCopy}>
        <h2 id="bottom-cta-title">{isF ? bottomCta.titleFemale : bottomCta.titleMale}</h2>
        <p>{bottomCta.subtitle}</p>
        <a href={offerHref} className={styles.limeBtn}>
          {isF ? bottomCta.ctaFemale : bottomCta.ctaMale}
        </a>
      </div>
      <div className={styles.bottomVisual}>
        <Image
          src={isF ? "/online/twin-female-front.jpg" : "/online/yalla-start-hero-pro.jpg"}
          alt="يلا ستارت — رحلة لياقة مخصصة"
          width={560}
          height={350}
        />
      </div>
    </section>
  );
}
