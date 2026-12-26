import type { OnlineGender } from "@masar/domain";
import { buildOfferHref } from "./landing-options";
import type { LandingGoalId } from "./landing-v6-sections";
import Image from "next/image";
import { cx } from "@/lib/cx";
import type { YallaCmsConfig } from "@/server/online/cms";
import styles from "./landing-v6.module.css";

export interface LandingTierOffer {
  readonly slug: string;
  readonly name: string;
  readonly summary: string;
  readonly priceLabel: string;
  readonly perDayLabel: string | null;
  /** سعر الكتالوج مشطوبًا حين يسري عرض حقيقي (القرار 167)، وإلا null. */
  readonly wasPriceLabel: string | null;
  readonly accessDays: number;
  readonly offerHref: string;
}

interface PricingProps {
  readonly catalogTiers: readonly LandingTierOffer[];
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

const THREE_TIERS = 3;

function buildDbTiers({ catalogTiers, preview, gender, goal, cmsPricing }: PricingProps) {
  const isF = gender === "female";
  const tierFeatures = [
    cmsPricing.tier1Features,
    cmsPricing.tier2Features,
    cmsPricing.tier3Features,
  ] as const;
  const featuredIdx = catalogTiers.length >= THREE_TIERS ? 1 : 0;
  return catalogTiers.map((offer, idx) => {
    const featured = catalogTiers.length > 1 && idx === featuredIdx;
    const period = offer.perDayLabel
      ? `· ${offer.perDayLabel} يومياً`
      : `/ ${String(offer.accessDays)} يوماً`;
    const cta = preview
      ? "جرّب الباقة ←"
      : featured
        ? isF
          ? "ابدئي رحلتك الآن ←"
          : "ابدأ رحلتك الآن ←"
        : "اشترك الآن ←";
    return {
      id: offer.slug,
      name: offer.name,
      sub: offer.summary || `وصول كامل لمدة ${String(offer.accessDays)} يوماً`,
      price: offer.priceLabel,
      was: offer.wasPriceLabel,
      period,
      featured,
      cta,
      href: buildOfferHref(offer.offerHref, gender, goal),
      items: catalogTiers.length === 1 ? [] : (tierFeatures[idx] ?? []),
    };
  });
}

export function PricingTiersSection(props: PricingProps) {
  const tiers = buildDbTiers(props);
  return (
    <section id="subscribe" aria-labelledby="pricing-title">
      <div className={styles.sectionHead}>
        <h2 id="pricing-title" className={styles.sectionTitle}>
          {props.cmsPricing.title}
        </h2>
        <span className={styles.sectionTitleBar} aria-hidden="true" />
        <p className={styles.sectionSub}>{props.cmsPricing.subtitle}</p>
      </div>
      <div className={styles.pricingGrid}>
        {tiers.map((tier) => (
          <article
            key={tier.id}
            className={cx(styles.tierCard, tier.featured && styles.tierFeatured)}
          >
            {tier.featured && (
              <span className={styles.popularBadge}>{props.cmsPricing.popularBadge}</span>
            )}
            <div className={styles.tierHead}>
              <h3>{tier.name}</h3>
              <p>{tier.sub}</p>
            </div>
            <div className={styles.tierPrice}>
              {tier.was !== null && <s className={styles.tierWas}>{tier.was}</s>}
              <strong>{tier.price}</strong>
              <span>{tier.period}</span>
            </div>
            {tier.items.length > 0 && (
              <ul className={styles.tierList}>
                {tier.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
            <a
              href={tier.href}
              className={cx(styles.tierBtn, tier.featured && styles.tierBtnFeatured)}
            >
              {tier.cta}
            </a>
          </article>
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
