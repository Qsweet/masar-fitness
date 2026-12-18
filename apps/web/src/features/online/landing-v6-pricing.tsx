import Image from "next/image";
import Link from "next/link";
import { cx } from "@/lib/cx";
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

const DEFAULT_TIER_FEATURES: readonly (readonly string[])[] = [
  [
    "مكتبة التمارين المنزلية بالفيديو",
    "خطط جاهزة حسب هدفك ومستواك",
    "تحليل أساسي للتقدم والقياسات",
  ],
  [
    "تحليل القوام والتمارين بالكاميرا (33 نقطة) + صوت سعودي",
    "قياس النبض والجاهزية (rPPG) بدون ساعة ذكية",
    "خطة غذائية من مطبخك السعودي + قائمة مقاضي",
    "متابعة ومراجعة مباشرة من المدرب المختص",
  ],
  [
    "جميع مزايا الباقة المتكاملة بالكامل",
    "تحديثات دورية للخطة حسب قراءات الأداء",
    "أولوية في مراجعة مسوحات القوام والاستفسارات",
  ],
];

const MAX_TIERS = 3;

function buildDbTiers(
  catalogTiers: readonly LandingTierOffer[],
  preview: boolean,
  isF: boolean,
  querySuffix: string,
) {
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
      items: DEFAULT_TIER_FEATURES[idx] ?? DEFAULT_TIER_FEATURES[1] ?? [],
    };
  });
}

function buildFallbackTiers(props: PricingProps) {
  const sep = props.offerHref.includes("?") ? "&" : "?";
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
      items: DEFAULT_TIER_FEATURES[0] ?? [],
    },
    {
      id: "complete",
      name: "الباقة المتكاملة",
      sub: "الحل الأمثل لأغلب الأهداف (شاملة كل المزايا)",
      price: props.priceLabel,
      period: props.perDayLabel ? `· ${props.perDayLabel} يومياً` : `/ ${String(props.accessDays)} يوماً`,
      featured: true,
      cta: props.preview
        ? "جرّب الاشتراك التجريبي ←"
        : props.isF
          ? "ابدئي رحلتك الآن ←"
          : "ابدأ رحلتك الآن ←",
      href: `${props.offerHref}${sep}tier=complete`,
      items: DEFAULT_TIER_FEATURES[1] ?? [],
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
      items: DEFAULT_TIER_FEATURES[2] ?? [],
    },
  ];
}

export function PricingTiersSection(props: PricingProps) {
  const hasMultipleDbTiers = (props.catalogTiers?.length ?? 0) >= 2;
  const tiers = hasMultipleDbTiers
    ? buildDbTiers(props.catalogTiers ?? [], props.preview, props.isF, props.querySuffix)
    : buildFallbackTiers(props);

  return (
    <section id="subscribe" aria-labelledby="pricing-title">
      <div className={styles.sectionHead}>
        <h2 id="pricing-title" className={styles.sectionTitle}>اختر باقتك</h2>
        <span className={styles.sectionTitleBar} aria-hidden="true" />
        <p className={styles.sectionSub}>
          دفعة واحدة شاملة ضريبة القيمة المضافة — تفعيل فوري لحسابك بدون أي تجديد تلقائي.
        </p>
      </div>
      <div className={styles.pricingGrid} style={{ marginTop: "1.6rem" }}>
        {tiers.map((tier) => (
          <article key={tier.id} className={cx(styles.tierCard, tier.featured && styles.tierFeatured)}>
            {tier.featured && <span className={styles.popularBadge}>الأكثر طلباً</span>}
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
}: {
  readonly offerHref: string;
  readonly isF: boolean;
}) {
  return (
    <section className={styles.bottomBanner} aria-labelledby="bottom-cta-title">
      <div className={styles.bottomCopy}>
        <h2 id="bottom-cta-title">{isF ? "جاهزة تبدئين؟" : "جاهز تبدأ؟"}</h2>
        <p>
          انضم إلى يلا ستارت الآن وابدأ رحلة تغيير حقيقية نحو جسم أقوى، صحة أفضل، وأسلوب حياة أكثر نشاطاً بإشراف مختصين.
        </p>
        <Link href={offerHref} className={styles.limeBtn}>
          {isF ? "ابدئي رحلتك الآن ←" : "ابدأ رحلتك الآن ←"}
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
