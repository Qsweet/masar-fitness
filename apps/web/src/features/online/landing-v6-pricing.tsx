import Image from "next/image";
import Link from "next/link";
import { cx } from "@/lib/cx";
import type { YallaCmsConfig } from "@/server/online/cms";
import styles from "./landing-v6.module.css";

export interface LandingTierOffer {
  readonly slug: string;
  readonly name: string;
  readonly summary: string;
  readonly priceLabel: string;
  readonly perDayLabel: string | null;
  readonly accessDays: number;
  readonly offerHref: string;
}

interface PricingProps {
  readonly priceLabel: string;
  readonly perDayLabel: string | null;
  readonly accessDays: number;
  readonly offerHref: string;
  readonly catalogTiers?: readonly LandingTierOffer[] | undefined;
  readonly preview: boolean;
  readonly isF: boolean;
  readonly querySuffix: string;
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

const MAX_TIERS = 3;

function buildDbTiers(
  catalogTiers: readonly LandingTierOffer[],
  preview: boolean,
  isF: boolean,
  querySuffix: string,
  cmsPricing: YallaCmsConfig["pricing"],
) {
  const tierFeatures = [
    cmsPricing.tier1Features,
    cmsPricing.tier2Features,
    cmsPricing.tier3Features,
  ] as const;
  const sliced = catalogTiers.slice(0, MAX_TIERS);
  const featuredIdx = sliced.length >= MAX_TIERS ? 1 : 0;
  return sliced.map((offer, idx) => {
    const featured = idx === featuredIdx;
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
      period,
      featured,
      cta,
      href: `${offer.offerHref}${querySuffix}`,
      items: tierFeatures[idx] ?? cmsPricing.tier2Features,
    };
  });
}

function buildFallbackTiers(props: PricingProps) {
  const sep = props.offerHref.includes("?") ? "&" : "?";
  const p = props.cmsPricing;
  return [
    {
      id: "starter",
      name: "البداية السريعة",
      sub: "دخول مرن لمكتبة التمارين والخطط",
      price: props.priceLabel,
      period: `/ ${String(props.accessDays)} يوماً`,
      featured: false,
      cta: props.preview ? "جرّب الباقة" : "اشترك الآن",
      href: `${props.offerHref}${sep}tier=starter`,
      items: p.tier1Features,
    },
    {
      id: "complete",
      name: "الباقة المتكاملة",
      sub: "الحل الأمثل لأغلب الأهداف (شاملة كل المزايا)",
      price: props.priceLabel,
      period: props.perDayLabel
        ? `· ${props.perDayLabel} يومياً`
        : `/ ${String(props.accessDays)} يوماً`,
      featured: true,
      cta: props.preview
        ? "جرّب الاشتراك التجريبي ←"
        : props.isF
          ? "ابدئي رحلتك الآن ←"
          : "ابدأ رحلتك الآن ←",
      href: `${props.offerHref}${sep}tier=complete`,
      items: p.tier2Features,
    },
    {
      id: "pro",
      name: "المتابعة المتقدمة",
      sub: "أقصى أداء ونتائج أسرع مع متابعة مكثفة",
      price: props.priceLabel,
      period: `/ ${String(props.accessDays)} يوماً`,
      featured: false,
      cta: props.preview ? "جرّب المتقدمة" : "اشترك الآن",
      href: `${props.offerHref}${sep}tier=pro`,
      items: p.tier3Features,
    },
  ];
}

export function PricingTiersSection(props: PricingProps) {
  const hasMultipleDbTiers = (props.catalogTiers?.length ?? 0) >= 2;
  const tiers = hasMultipleDbTiers
    ? buildDbTiers(
        props.catalogTiers ?? [],
        props.preview,
        props.isF,
        props.querySuffix,
        props.cmsPricing,
      )
    : buildFallbackTiers(props);

  return (
    <section id="subscribe" aria-labelledby="pricing-title">
      <div className={styles.sectionHead}>
        <h2 id="pricing-title" className={styles.sectionTitle}>
          {props.cmsPricing.title}
        </h2>
        <span className={styles.sectionTitleBar} aria-hidden="true" />
        <p className={styles.sectionSub}>{props.cmsPricing.subtitle}</p>
      </div>
      <div className={styles.pricingGrid} style={{ marginTop: "1.6rem" }}>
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
              <strong>{tier.price}</strong>
              <span>{tier.period}</span>
            </div>
            <ul className={styles.tierList}>
              {tier.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <Link
              href={tier.href}
              className={cx(styles.tierBtn, tier.featured && styles.tierBtnFeatured)}
            >
              {tier.cta}
            </Link>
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
        <Link href={offerHref} className={styles.limeBtn}>
          {isF ? bottomCta.ctaFemale : bottomCta.ctaMale}
        </Link>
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
