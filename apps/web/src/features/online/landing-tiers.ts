/**
 * بطاقات مدد يلا ستارت (القرار 186). المزايا الثلاث في نصوص الصفحة مكتوبة لباقات مختلفة المحتوى؛ فإن تطابق
 * المحتوى عُرضت قائمة واحدة لكل المدد، ولم تختلف البطاقات إلا بالمدة والسعر وتكلفة اليوم.
 */
import { landingPricing as t } from "@/i18n/dictionaries/online-landing-ar";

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

export interface TierHighlight {
  readonly slug: string;
  /** null = بطاقة بارزة بلا شارة: لا نص يثبته شيء. */
  readonly badge: string | null;
}

interface TierCost {
  readonly slug: string;
  readonly payableMinor: number;
  readonly accessDays: number;
}

interface HighlightInput {
  readonly tiers: readonly TierCost[];
  readonly sharedContent: boolean;
  readonly cmsBadge: string;
  /** النص المبدئي للشارة: ادعاء طلب لا يثبته رقم، فلا يُعرض حتى يكتب المالك غيره. */
  readonly defaultBadge: string;
}

const THREE_TIERS = 3;

/** أقل تكلفة لليوم من السعر المحصَّل، بقاعدة «الأكثر قيمة» في النادي. تساوي المدد كلها = لا أفضل. */
function bestValueSlug(tiers: readonly TierCost[]): string | null {
  const byCost = [...tiers].sort(
    (a, b) => a.payableMinor * b.accessDays - b.payableMinor * a.accessDays,
  );
  const [best, next] = byCost;
  return best !== undefined &&
    next !== undefined &&
    best.payableMinor * next.accessDays < next.payableMinor * best.accessDays
    ? best.slug
    : null;
}

/** البطاقة البارزة وشارتها: حساب من الأسعار حين يتطابق المحتوى، وإلا الوسطى بشارة كتبها المالك. */
export function tierHighlight({
  tiers,
  sharedContent,
  cmsBadge,
  defaultBadge,
}: HighlightInput): TierHighlight | null {
  if (sharedContent) {
    const slug = bestValueSlug(tiers);
    return slug === null ? null : { slug, badge: t.bestValue };
  }
  const middle = tiers.length > 1 ? tiers[tiers.length >= THREE_TIERS ? 1 : 0] : undefined;
  return middle === undefined
    ? null
    : { slug: middle.slug, badge: cmsBadge === defaultBadge ? null : cmsBadge };
}
